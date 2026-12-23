"""把 AIST++ (CC BY 4.0) 的 SMPL 动捕重定向到 VRM 人形骨骼，去抖、锁脚、按拍重采样，打包成 public/motion/。
用法: python -I tools/build_motions.py <aist/motions 目录> <参考 .vrm>
输出: motions.bin(gzip)  +  motions.json(索引)
数据空间: VRM1 约定（面朝 +Z，左手 +X），每拍 16 个采样，与 BPM 无关。"""
import sys, os, glob, json, struct, pickle, gzip
import numpy as np
from scipy.spatial.transform import Rotation as R
from scipy.ndimage import gaussian_filter1d

SRC, REF = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3:] 
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'motion')
SPB = 16  # 每拍采样数
BONES = ['hips','leftUpperLeg','rightUpperLeg','spine','leftLowerLeg','rightLowerLeg','chest','leftFoot','rightFoot',
         'upperChest','leftToes','rightToes','neck','leftShoulder','rightShoulder','head','leftUpperArm','rightUpperArm',
         'leftLowerArm','rightLowerArm','leftHand','rightHand']
PAR = [-1,0,0,0,1,2,3,4,5,6,7,8,9,9,9,12,13,14,16,17,18,19]

class SafeUnpickler(pickle.Unpickler):
    def find_class(self, m, n):
        if m.split('.')[0] == 'numpy' and n in ('_reconstruct','ndarray','dtype','scalar'):
            return getattr(__import__(m.replace('numpy.core','numpy._core'), fromlist=[n]), n)
        raise pickle.UnpicklingError(m + '.' + n)

def rest_offsets(path):
    b = open(path,'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+n])
    parent = {c:i for i,nd in enumerate(j['nodes']) for c in nd.get('children',[])}
    def world(i):
        p = np.zeros(3)
        while i is not None:
            p += np.array(j['nodes'][i].get('translation',[0,0,0])); i = parent.get(i)
        return p
    hb = {h['bone']:h['node'] for h in j['extensions']['VRM']['humanoid']['humanBones']}
    W = np.array([world(hb[x])*[-1,1,-1] for x in BONES])
    O = W.copy()
    for i,p in enumerate(PAR):
        if p >= 0: O[i] = W[i]-W[p]
    return W, O
W0, OFF = rest_offsets(REF)
HIP_H = W0[0][1]
LEG = np.linalg.norm(OFF[4])+np.linalg.norm(OFF[7])

# 两套骨架静止姿势下的骨方向差（SMPL 腿略外撇、肩略下垂）
def align(a, b):  # 把 a 方向转到 b 方向
    a = np.array(a,float)/np.linalg.norm(a); b = np.array(b,float)/np.linalg.norm(b)
    v = np.cross(a,b); s = np.linalg.norm(v)
    return R.identity() if s < 1e-6 else R.from_rotvec(v/s*np.arctan2(s, a@b))
A = [R.identity() for _ in BONES]
A[1] = align(OFF[4],[.06,-.386,.008]);  A[2] = align(OFF[5],[-.06,-.386,.002])
A[4] = align(OFF[7],[-.015,-.427,-.037]); A[5] = align(OFF[8],[.015,-.427,-.036])
A[16] = align(OFF[18],[.255,-.015,-.023]); A[17] = align(OFF[19],[-.255,-.015,-.025])
A[18] = align(OFF[20],[.265,.010,-.007]); A[19] = align(OFF[21],[-.265,.008,-.007])

def smooth_q(q, s):
    q = q.copy()
    for i in range(1,len(q)):
        if q[i]@q[i-1] < 0: q[i] = -q[i]
    q = gaussian_filter1d(q, s, axis=0, mode='nearest')
    return q/np.linalg.norm(q,axis=1,keepdims=True)

def fk(G, hip):
    P = np.zeros((len(hip),22,3)); P[:,0] = hip
    for i in range(1,22): P[:,i] = P[:,PAR[i]] + G[PAR[i]].apply(OFF[i])
    return P

def runs(m, minlen):
    out=[]; i=0
    while i < len(m):
        if m[i]:
            k=i
            while k < len(m) and m[k]: k+=1
            if k-i >= minlen: out.append((i,k))
            i=k
        else: i+=1
    return out

def convert(path):
    name = os.path.basename(path)[:-4]
    d = SafeUnpickler(open(path,'rb')).load()
    aa = d['smpl_poses'].reshape(-1,24,3)[:, :22]; tr = d['smpl_trans']/d['smpl_scaling']
    F = len(aa)
    mus = name.split('_')[4]; bpm = 110+5*int(mus[-1]) if mus.startswith('mHO') else 80+10*int(mus[-1])
    beats = 64 if 'sFM' in name else 16
    sig = np.full(22, 1.6); sig[[20,21]] = 4; sig[[10,11]] = 5; sig[[7,8]] = 2.2; sig[[15,12]] = 2.4
    L = [R.from_quat(smooth_q(R.from_rotvec(aa[:,i]).as_quat(), sig[i])) for i in range(22)]
    for i in (20,21):  # 手腕噪声大，收敛幅度
        L[i] = R.from_rotvec(np.clip(L[i].as_rotvec()*.6,-.7,.7))
    for i in (10,11): L[i] = R.from_rotvec(np.clip(L[i].as_rotvec(),-.35,.35))
    GS = []
    for i in range(22): GS.append(L[i] if PAR[i] < 0 else GS[PAR[i]]*L[i])
    G = [GS[i]*A[i] for i in range(22)]
    # 位移：按腿长缩放，朝向归一到 +Z
    hip = gaussian_filter1d(tr, 2, axis=0, mode='nearest')*(LEG/.815)
    fwd = G[0].apply([0,0,1]); w = np.linalg.norm(fwd[:,[0,2]],axis=1)
    f = (fwd*w[:,None]).mean(0); yaw = np.arctan2(f[0], f[2])
    # 只在 90° 档位附近微调，避免改动舞者有意的侧身
    Y = R.from_rotvec([0,-yaw,0])
    G = [Y*g for g in G]; hip = Y.apply(hip)
    hip[:,[0,2]] -= np.median(hip[:,[0,2]],axis=0)
    # 地面：脚踝与脚尖最低点
    P = fk(G, hip)
    ank0, toe0 = W0[7][1], W0[10][1]
    def low(P): return np.minimum(np.minimum(P[:,7,1],P[:,8,1])-ank0, np.minimum(P[:,10,1],P[:,11,1])-toe0)
    hip[:,1] -= np.percentile(low(P), 12); P = fk(G, hip)
    # 接触检测与锁脚
    tgt = {}; skate = []
    for s,(u,k,a,t) in {'L':(1,4,7,10),'R':(2,5,8,11)}.items():
        ball = P[:,t]*.5+P[:,a]*.5
        sp = np.linalg.norm(np.gradient(gaussian_filter1d(ball,2,axis=0),axis=0)[:,[0,2]],axis=1)*60
        h = np.minimum(P[:,a,1]-ank0, P[:,t,1]-toe0)
        c = (sp < .38) & (h < .055)
        off = np.zeros((F,3)); wt = np.zeros(F)
        for i,e in runs(c, 8):
            pin = np.median(P[i:e,a],axis=0); 
            off[i:e,[0,2]] = (pin-P[i:e,a])[:,[0,2]]
            off[i:e,1] = -np.clip(h[i:e],-.2,.055); wt[i:e] = 1
            skate.append(sp[i:e].mean())
        # 接触段之间线性过渡偏移
        idx = np.where(wt>0)[0]
        if len(idx):
            for ax in range(3): off[:,ax] = np.interp(np.arange(F), idx, off[idx,ax])
        off = gaussian_filter1d(off, 2.5, axis=0, mode='nearest')
        T = P[:,a]+off
        T[:,1] = np.maximum(T[:,1], ank0*.97)
        tgt[s] = T
    # 骨盆：若够不着则下沉
    for s,(u,k,a,t) in {'L':(1,4,7,10),'R':(2,5,8,11)}.items():
        root = hip+G[0].apply(OFF[u]); dist = np.linalg.norm(tgt[s]-root,axis=1)
        over = np.maximum(0, dist-LEG*.995)
        hip[:,1] -= gaussian_filter1d(over, 2)*1.0
    # 两段 IK
    for s,(u,k,a,t) in {'L':(1,4,7,10),'R':(2,5,8,11)}.items():
        a1, b1 = np.linalg.norm(OFF[k]), np.linalg.norm(OFF[a])
        root = hip+G[0].apply(OFF[u]); D = tgt[s]-root
        ln = np.clip(np.linalg.norm(D,axis=1), abs(a1-b1)+.02, (a1+b1)*.9985); dn = D/np.linalg.norm(D,axis=1,keepdims=True)
        # 膝盖平面沿用动捕
        kn = G[u].apply(OFF[k]); pole = kn-(kn*dn).sum(1,keepdims=True)*dn
        fz = G[u].apply([0,0,1]); fz = fz-(fz*dn).sum(1,keepdims=True)*dn
        pole = pole+fz*.05; pole = gaussian_filter1d(pole,2,axis=0); pole = pole-(pole*dn).sum(1,keepdims=True)*dn
        pole /= np.linalg.norm(pole,axis=1,keepdims=True)
        ca = np.clip((a1*a1+ln*ln-b1*b1)/(2*a1*ln),-1,1); sa = np.sqrt(1-ca*ca)
        kd = dn*ca[:,None]+pole*sa[:,None]; knee = root+kd*a1; sd = (root+dn*ln[:,None]-knee)/b1
        def retarget(g, rest, dirn):
            cur = g.apply(rest/np.linalg.norm(rest)); v = np.cross(cur,dirn); sn = np.linalg.norm(v,axis=1); an = np.arctan2(sn,(cur*dirn).sum(1))
            return R.from_rotvec(v/np.maximum(sn,1e-9)[:,None]*an[:,None])*g
        G[u] = retarget(G[u], OFF[k], kd); G[k] = retarget(G[k], OFF[a], sd)
        # 脚掌不穿地：脚尖低于地面则抬起
        toe = G[a].apply(OFF[t]); ay = tgt[s][:,1]
        pen = np.maximum(0, toe0-(ay+toe[:,1])); pen = np.maximum(pen, gaussian_filter1d(pen,1.5))
        horiz = np.linalg.norm(toe[:,[0,2]],axis=1); ang = np.arctan2(pen, np.maximum(horiz,.02))
        axis = np.cross(toe,[0,1,0]); axis /= np.maximum(np.linalg.norm(axis,axis=1,keepdims=True),1e-6)
        G[a] = R.from_rotvec(axis*np.clip(ang,0,.9)[:,None])*G[a]; G[t] = G[a]*L[t]
    loc = [G[0]]+[G[PAR[i]].inv()*G[i] for i in range(1,22)]
    # 按拍重采样
    N = beats*SPB+1; ts = np.linspace(0, beats*60*60/bpm, N); ts = np.minimum(ts, F-1)
    i0 = np.floor(ts).astype(int); i1 = np.minimum(i0+1,F-1); fr = (ts-i0)[:,None]
    Q = np.zeros((N,22,4))
    for b in range(22):
        q = loc[b].as_quat()
        for i in range(1,F):
            if q[i]@q[i-1] < 0: q[i] = -q[i]
        x = q[i0]*(1-fr)+q[i1]*fr; Q[:,b] = x/np.linalg.norm(x,axis=1,keepdims=True)
    H = hip[i0]*(1-fr)+hip[i1]*fr
    H = H/HIP_H   # 归一化为胯高单位，运行时按角色身高还原
    vel = np.linalg.norm(np.diff(aa[:,1:20],axis=0),axis=2).mean()*60
    wrist = P[:,[20,21]]; reach = float(np.percentile(wrist[:,:,1].max(1),90)/W0[15][1])
    info = dict(id=name.replace('_cAll',''), genre=name[1:3], beats=beats, bpm=bpm, energy=round(float(vel),2), reach=round(reach,2),
                travel=[round(float(v),2) for v in np.ptp(H[:,[0,2]],axis=0)], low=round(float(H[:,1].min()),2), skate=round(float(np.mean(skate) if skate else 9),2), yaw=round(float(np.degrees(yaw)),0),
                turn=round(float(np.abs(np.degrees(np.arctan2(fwd[:,0],fwd[:,2])-yaw)).max()),0))
    return info, Q, H

if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    files = sorted(glob.glob(os.path.join(SRC,'*.pkl')))
    pick = None
    pf = os.path.join(os.path.dirname(os.path.abspath(__file__)),'motion_picks.json')
    if ONLY == ['--scan']: pass
    elif os.path.exists(pf): pick = json.load(open(pf)); files = [f for f in files if os.path.basename(f)[:-4].replace('_cAll','') in pick]
    with ProcessPoolExecutor(8) as ex: res = list(ex.map(convert, files, chunksize=4))
    if ONLY == ['--scan']:
        json.dump([r[0] for r in res], open('F:/DevCache/beatstar-src/scan.json','w')); print(len(res)); sys.exit()
    os.makedirs(OUT, exist_ok=True); blob = bytearray(); idx = []
    for info,Q,H in res:
        info['off'] = len(blob); info['frames'] = len(Q)
        Q = np.where(Q[...,3:4]<0,-Q,Q)
        q16 = np.round(Q[...,:3]*32767).astype('<i2'); h16 = np.round(H*8192).clip(-32768,32767).astype('<i2')
        # 时间差分 + 平面化后压缩率更好
        a = np.concatenate([h16, q16.reshape(len(Q),-1)],axis=1); dlt = np.diff(a,axis=0,prepend=np.zeros((1,a.shape[1]),'<i2')).astype('<i2')
        by = dlt.T.astype('<i2').tobytes(); u = np.frombuffer(by,np.uint8).reshape(-1,2)
        blob += u[:,0].tobytes()+u[:,1].tobytes()
        if pick and isinstance(pick,dict): info.update(pick[info['id']])
        idx.append(info)
    open(os.path.join(OUT,'motions.bin'),'wb').write(gzip.compress(bytes(blob),9,mtime=0))
    json.dump(dict(spb=SPB, bones=BONES, source='AIST++ Dance Motion Dataset (Google LLC), CC BY 4.0, retargeted', clips=idx), open(os.path.join(OUT,'motions.json'),'w'), ensure_ascii=False, separators=(',',':'))
    print(len(idx),'clips raw',len(blob)/1e6,'gz',os.path.getsize(os.path.join(OUT,'motions.bin'))/1e6)
