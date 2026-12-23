"""从 scan 结果里按舞种挑选片段。sBM=16 拍基础，sFM=64 拍完整编舞"""
import json,os,collections
S=json.load(open('F:/DevCache/beatstar-src/scan.json')); out={}
ban={'BR'}
by=collections.defaultdict(list)
for s in S: by[(s['genre'],s['beats'])].append(s)
for (g,b),a in sorted(by.items()):
    if g in ban: continue
    ok=[s for s in a if s['energy']>.7 and s['low']>.45 and max(s['travel'])<(2.2 if b==64 else 1.5) and s['skate']<.33]
    # 同一编舞 (舞者+chXX) 只留一个速度版本，优先接近 110bpm 的
    best={}
    for s in ok:
        p=s['id'].split('_'); k=(p[2],p[4])
        if k not in best or abs(s['bpm']-110)<abs(best[k]['bpm']-110): best[k]=s
    a2=sorted(best.values(),key=lambda s:s['energy'])
    n=7 if b==16 else 3
    if len(a2)>n: a2=[a2[round(i*(len(a2)-1)/(n-1))] for i in range(n)]
    print(g,b,len(a),'ok',len(ok),'uniq',len(best),'->',[(s['id'][5:],s['energy'],s['travel'],s['turn'],s['reach']) for s in a2])
    for s in a2: out[s['id']]={}
json.dump(out,open('tools/motion_picks.json','w'),indent=0); print(len(out))
