"""把生成的歌曲转换成游戏数据：节拍图、段落、能量、谱面素材、逐字歌词、口型。
用法: python tools/build_songs.py id:seed [id:seed ...]   输出 public/songs/{id}.m4a + {id}.json"""
import os,sys,json,glob,re,subprocess,difflib
T='F:/DevCache/ace-step/.venv/Lib/site-packages/torch/lib'; os.add_dll_directory(T); os.environ['PATH']=T+';'+os.environ['PATH']
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np, librosa, soundfile as sf
from scipy.ndimage import gaussian_filter1d, uniform_filter1d
from songs_spec import SONGS
from pypinyin import lazy_pinyin, pinyin, Style
SP={s['id']:s for s in SONGS}; SRC='F:/DevCache/beatstar-src/songs/'; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT=ROOT+'/public/songs/'; os.makedirs(OUT,exist_ok=True)
SR=22050; H=128

def bands(y):
    S=np.abs(librosa.stft(y,n_fft=1024,hop_length=H))**.7; f=librosa.fft_frequencies(sr=SR,n_fft=1024)
    def fl(lo,hi):
        x=S[(f>=lo)&(f<hi)]; d=np.maximum(0,np.diff(x,axis=1,prepend=x[:,:1])).mean(0); d=d-uniform_filter1d(d,120); d=np.maximum(0,d); return d/(np.percentile(d,99.5)+1e-9)
    return fl(30,150),fl(150,2500),fl(5000,11000),S,f

def beatmap(low,hi,mid,bpm0,dur):
    t=np.arange(len(low))*H/SR; o=low+.5*hi+.4*mid
    best=(-1,)
    for b in np.arange(bpm0-4,bpm0+4.001,.01):
        z=[abs((o*np.exp(-2j*np.pi*t*b/60*k)).sum()) for k in (1,2,4)]; c=z[0]+.7*z[1]+.5*z[2]
        if c>best[0]: best=(c,b)
    per=60/best[1]; off=np.arange(0,per,.001); comb=lambda x,w: np.interp(np.arange(x,dur-.1,per),t,w).mean()
    lo=gaussian_filter1d(low,1.5); hh=gaussian_filter1d(o,1.5); sc=[comb(x,lo)+.35*comb(x,hh) for x in off]; ph=off[int(np.argmax(sc))]
    n=int((dur-ph)/per); base=ph+np.arange(n+1)*per
    # 局部相位漂移：滑窗 ±12 拍，在 ±70ms 内找最佳偏移，再平滑
    d=np.arange(-.07,.0701,.002); M=np.array([np.interp(base+x,t,lo+.5*hh) for x in d]); W=np.array([uniform_filter1d(m,25) for m in M]); W=W*np.exp(-(d/.06)**2)[:,None]
    dr=d[W.argmax(0)]; conf=W.max(0)/(W.mean(0)+1e-6); 
    from scipy.signal import medfilt
    dr=gaussian_filter1d(medfilt(dr,17),8,mode='nearest'); beats=base+dr
    return beats,best[1],dr

def downbeat(beats,y,low):
    C=librosa.feature.chroma_cqt(y=y,sr=SR,hop_length=512); idx=librosa.time_to_frames(beats,sr=SR,hop_length=512); idx=np.clip(idx,0,C.shape[1]-1)
    B=np.array([C[:,a:max(a+1,b)].mean(1) for a,b in zip(idx[:-1],idx[1:])]); B/=np.linalg.norm(B,axis=1,keepdims=True)+1e-6
    nov=np.array([0]+[1-B[i]@B[i-1] for i in range(1,len(B))]); m=slice(8,len(nov)-8)
    return [float(nov[m][(np.arange(len(nov))[m])%4==k].mean()) for k in range(4)]

VIS={'a':'aa','o':'oh','e':'ee','i':'ih','u':'ou','v':'ou'}
def vis(ch):
    p=lazy_pinyin(ch)[0]; f=re.sub(r'^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])','',p) or p
    return ['aa','ih','ou','ee','oh'].index({'ia':'aa','ian':'aa','iang':'aa','iao':'aa','ua':'aa','uan':'aa','uang':'aa','uai':'aa','ai':'aa','ao':'aa','an':'aa','ang':'aa','ei':'ee','en':'ee','eng':'ee','ie':'ee','ve':'ee','ue':'ee','ou':'oh','ong':'oh','iong':'oh','uo':'oh','iu':'ou','ui':'ou','un':'ou','in':'ih','ing':'ih'}.get(f,VIS.get(f[:1],'aa')))

def lyric_align(spec,words):
    secs=[];lines=[];tag='intro'
    for l in spec['lyr'].split('\n'):
        l=l.strip()
        if not l: continue
        m=re.match(r'\[(.*?)\]',l)
        if m: tag=m.group(1); secs.append(tag); continue
        lines.append(dict(tag=tag,si=len(secs)-1,text=re.sub(r'[()]','',l),ad='(' in l))
    ref=[(i,k,c) for i,L in enumerate(lines) for k,c in enumerate(L['text']) if '\u4e00'<=c<='\u9fff']
    hyp=[]
    for a,b,w in words:
        cs=[c for c in w if '\u4e00'<=c<='\u9fff']
        for j,c in enumerate(cs): hyp.append((a+(b-a)*j/len(cs),a+(b-a)*(j+1)/len(cs),c))
    py=lambda L:[lazy_pinyin(c)[0] for c in L]; A=py([r[2] for r in ref]); B=py([h[2] for h in hyp])
    # 全局对齐（允许近音）
    n,m=len(A),len(B); D=np.zeros((n+1,m+1)); 
    def s(x,y):
        if x==y: return 2.
        r=difflib.SequenceMatcher(None,x,y).ratio(); return 1.*r if r>.6 else -1.2
    for i in range(1,n+1): D[i,0]=-.5*i
    for j in range(1,m+1): D[0,j]=-.35*j
    for i in range(1,n+1):
        for j in range(1,m+1): D[i,j]=max(D[i-1,j-1]+s(A[i-1],B[j-1]),D[i-1,j]-.5,D[i,j-1]-.35)
    i,j=n,m; tm={}
    while i>0 and j>0:
        if abs(D[i,j]-(D[i-1,j-1]+s(A[i-1],B[j-1])))<1e-9:
            if s(A[i-1],B[j-1])>0: tm[i-1]=hyp[j-1][:2]
            i-=1;j-=1
        elif abs(D[i,j]-(D[i-1,j]-.5))<1e-9: i-=1
        else: j-=1
    out=[]
    for li,L in enumerate(lines):
        ids=[r for r in range(n) if ref[r][0]==li]; ok=[r for r in ids if r in tm]
        if not ids or len(ok)<max(1,len(ids)*.34): out.append(None); continue
        xs=[ids.index(r) for r in ok]; st=[tm[r][0] for r in ok]; en=[tm[r][1] for r in ok]
        step=(st[-1]-st[0])/max(1,xs[-1]-xs[0]) if len(xs)>1 else .25; step=min(max(step,.12),.6)
        T0=[float(np.interp(k,xs,st)) if xs[0]<=k<=xs[-1] else (st[0]-(xs[0]-k)*step if k<xs[0] else st[-1]+(k-xs[-1])*step) for k in range(len(ids))]
        end=en[-1]+(len(ids)-1-xs[-1])*step; out.append((T0,end))
    return lines,out,len(tm)/max(1,n)

def run(item):
    from faster_whisper import WhisperModel
    sid,seed=item.split(':'); spec=SP[sid]; f=f'{SRC}{sid}_{seed}.flac'
    y,_=librosa.load(f,sr=SR,mono=True); low,mid,hi,S,fr=bands(y); dur=len(y)/SR
    # 尾部静音裁掉
    rms=librosa.feature.rms(y=y,hop_length=512)[0]; act=np.where(rms>rms.max()*.02)[0]; end=min(dur,act[-1]*512/SR+.6)
    beats,bpm,dr=beatmap(low,hi,mid,spec['bpm'],dur); nov=downbeat(beats,y,low)
    wf=f'{SRC}{sid}_{seed}.words.json'
    if os.path.exists(wf): words=json.load(open(wf,encoding='utf8'))
    else:
        global W
        if 'W' not in globals(): W=WhisperModel(glob.glob('F:/DevCache/huggingface/hub/models--Systran--faster-whisper-large-v3/snapshots/*')[0],device='cuda',compute_type='int8_float16')
        ly=re.sub(r'\[.*?\]|\(|\)','',spec['lyr']); ly=' '.join(ly.split())
        seg,_=W.transcribe(librosa.resample(y,orig_sr=SR,target_sr=16000),language='zh',word_timestamps=True,beam_size=5,condition_on_previous_text=False,hotwords=ly[:110]); words=[(round(w.start,3),round(w.end,3),w.word) for g in seg for w in g.words]
        json.dump(words,open(wf,'w',encoding='utf8'),ensure_ascii=False)
    lines,al,cov=lyric_align(spec,words)
    # 小节线：和声变化最强的拍位；用歌词段落起点投票
    vote=np.array(nov)/max(nov)
    db=int(np.argmax(vote)); beats=beats[db:] if db else beats
    # 前面补齐到从 0 开始的负拍
    per=60/bpm
    while beats[0]-per*4>0.02: beats=np.concatenate([beats[0]-per*np.arange(4,0,-1),beats])
    beats=beats[beats<end-.05]; B=len(beats)
    t2b=lambda t: float(np.interp(t,beats,np.arange(B)))
    # 能量（每拍）
    t=np.arange(S.shape[1])*H/SR; loud=np.log1p(S.mean(0)*3)
    eb=np.array([loud[(t>=a)&(t<b)].mean() if ((t>=a)&(t<b)).any() else 0 for a,b in zip(beats,np.append(beats[1:],end))]); kb=np.array([low[(t>=a-.05)&(t<b-.05)].max(initial=0) for a,b in zip(beats,np.append(beats[1:],end))])
    e=gaussian_filter1d(eb,2.5); e=(e-np.percentile(e,3))/(np.percentile(e,97)-np.percentile(e,3)); e=np.clip(e,0,1)
    # 段落：由歌词行的首行时间决定，再按能量在空白处插入 drop/间奏
    LY=[]; marks=[]
    seen=set()
    for L,a in zip(lines,al):
        if a is None: continue
        T0,en=a; LY.append(dict(t=[round(x,2) for x in T0],e=round(en,2),s=L['text'],k=L['tag'].lower()))
        if L['si'] not in seen: seen.add(L['si']); marks.append((T0[0],L['tag'].lower()))
    LY.sort(key=lambda l:l['t'][0]); marks.sort()
    nm=lambda k:'chorus' if 'pre' not in k and 'chorus' in k else 'pre' if 'pre' in k else 'verse' if 'verse' in k else 'outro' if 'outro' in k else 'intro' if 'intro' in k else 'bridge'
    sec=[(0,'intro')]
    for tm,k in marks:
        b=int(round(t2b(tm+.12)/4.))*4
        k=nm(k)
        if k=='intro': continue
        if b<=sec[-1][0]: 
            if b==0: sec[-1]=(0,k)
            continue
        sec.append((b,k))
    # 副歌唱完后若有 ≥4 小节无人声 → drop
    vb=[(t2b(l['t'][0]),t2b(l['e'])) for l in LY]; full=[]
    for i,(b,k) in enumerate(sec):
        full.append((b,k)); nx=sec[i+1][0] if i+1<len(sec) else B
        last=max([v[1] for v in vb if v[0]>=b-1 and v[0]<nx-.5],default=b)
        g=int(np.ceil((last+.5)/4))*4
        if nx-g>=12 and k!='intro' and g-b>=16: full.append((g,'drop' if e[g:nx].mean()>.5 else 'outro' if nx>=B-1 else 'break'))
    sec=[full[0]]+[x for p,x in zip(full,full[1:]) if x[0]>p[0]]
    # 网格素材：每拍 4 格 × [低频, 中频(人声/旋律), 高频]
    G=[]
    for i in range(B):
        a=beats[i]; p=(beats[i+1]-a) if i+1<B else per
        for q in range(4):
            c=a+p*q/4; w=(t>=c-.032)&(t<c+.045); G+= [int(round(9*min(1,x[w].max(initial=0)))) for x in (low,mid,hi)]
    # 口型轨
    mouth=[]
    for l in LY:
        cs=[c for c in l['s'] if '\u4e00'<=c<='\u9fff']; T0=l['t']
        for k,c in enumerate(cs): mouth.append([T0[k],vis(c)])
        mouth.append([l['e'],-1])
    # 试听起点：第一个副歌
    ch=[b for b,k in sec if k=='chorus']; prev=beats[ch[0]] if ch else beats[min(32,B-1)]
    sf_t=dict(id=sid,dur=round(end,2),bpm=round(float(bpm),2),beats=[round(float(x),3) for x in beats],sections=[dict(beat=int(b),type=k) for b,k in sec],energy=[int(round(9*x)) for x in e],grid=''.join(map(str,G)),lyrics=[dict(t=l['t'],e=l['e'],s=l['s']) for l in LY],mouth=mouth,preview=round(float(prev),2))
    json.dump(sf_t,open(OUT+sid+'.json','w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f,'-t',str(round(end,2)),'-af',f'loudnorm=I=-11:TP=-1:LRA=8,afade=t=out:st={max(0,end-1.2):.2f}:d=1.2','-ar','44100','-c:a','aac','-b:a','160k','-movflags','+faststart',OUT+sid+'.m4a'],check=True)
    print(sid,seed,'bpm',round(float(bpm),2),'drift ms',int(dr.min()*1000),int(dr.max()*1000),'downbeat',[round(x,3) for x in nov],'cov',round(cov,2),'lines',sum(a is not None for a in al),'/',len(al),'beats',B,'\n   ',[(b,k) for b,k in sec],flush=True)
if __name__=='__main__':
    for x in sys.argv[1:]: run(x)
