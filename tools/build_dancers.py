"""把 CC0 的 VRoid 模型改造成五位舞者：重绘服装/发梢/瞳色，加发光纹路，裁剪表情，WebP 压缩。
用法: python -I tools/build_dancers.py <vrm目录>   输出 public/dancers/"""
import sys, os, io, json, struct, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
SRC = sys.argv[1]; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT,'public','dancers'); os.makedirs(OUT, exist_ok=True)
hexc = lambda h: np.array([int(h[i:i+2],16) for i in (1,3,5)],float)/255
lum = lambda a: a[...,:3]@np.array([.3,.59,.11])
def arr(im): return np.asarray(im.convert('RGBA')).astype(np.float32)/255
def img(a): return Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8))
def blur(m,s): return np.asarray(Image.fromarray((np.clip(m,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s))).astype(np.float32)/255
def grid(n): v,u = np.mgrid[0:n,0:n]; return (u+.5)/n,(v+.5)/n
def mask(n, fn, soft=1.2, ss=2):
    im = Image.new('L',(n*ss,n*ss),0); d = ImageDraw.Draw(im); fn(d, n*ss); im = im.resize((n,n),Image.LANCZOS)
    return np.asarray(im).astype(np.float32)/255
def poly(*pts): return lambda d,N: d.polygon([(x*N,y*N) for x,y in pts], fill=255)
def rects(*rs): return lambda d,N: [d.rectangle([a*N,b*N,c*N,e*N],fill=255) for a,b,c,e in rs]
def line(pts,w): return lambda d,N: d.line([(x*N,y*N) for x,y in pts],fill=255,width=max(1,int(w*N)),joint='curve')
def multi(*fs): return lambda d,N: [f(d,N) for f in fs]
def star(cx,cy,r,k=.42,rot=0,n=5): return poly(*[(cx+math.sin(rot+i*math.pi/n)*(r if i%2==0 else r*k), cy-math.cos(rot+i*math.pi/n)*(r if i%2==0 else r*k)) for i in range(2*n)])
def text(t,cx,cy,size,font='C:/Windows/Fonts/ariblk.ttf',flip=False):
    def f(d,N):
        ft = ImageFont.truetype(font,int(size*N)); d.text((cx*N,cy*N),t,font=ft,fill=255,anchor='mm')
    return f
def mix(a,b,m): return a*(1-m[...,None])+b*m[...,None]
def fill(n,c): return np.broadcast_to(hexc(c),(n,n,3)).copy()

def folds(a, power=.8, sig=.05):
    """从原布料提取褶皱明暗（均值≈1）"""
    L = lum(a); n = L.shape[0]; b = np.maximum(blur(L,n*sig),.02); s = np.clip((L+.02)/(b+.02),.35,1.7)
    return s**power

# ------------------------------------------------------------ 制服系上衣（女/男共用 UV）
def paint_top(im, o, n=1536):
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); L = lum(a)
    V = mask(n, poly((.41,.19),(.59,.19),(.59,.37),(.565,.40),(.5,.525),(.435,.40),(.41,.37)))
    vest = (v>.364).astype(np.float32)*(1-V); shirt = 1-vest
    out = a[...,:3].copy(); glow = np.zeros((n,n,3))
    # 衬衫/袖子：以亮度作阴影
    sh = np.clip(L/.92,0,1)[...,None]; col = hexc(o['sleeve']); dark = col*.42+np.array([.03,.02,.07])
    s2 = dark*(1-sh**.8)+col*sh**.8; out = mix(out,s2,shirt)
    f = np.clip(folds(a,.95),.5,1.35)[...,None]
    base = o['paint'](n,u,v); body = base['rgb']*f
    out = mix(out,body,vest); glow += base.get('glow',0)*vest[...,None]
    # 领口与袖口镶边
    trim = mask(n, multi(line([(.432,.365),(.5,.518),(.568,.365)],.014), line([(.165,0),(.165,.362)],.012), line([(.835,0),(.835,.362)],.012), rects((.06,.905,.94,.925))))
    out = mix(out,hexc(o['trim']),trim)
    if o.get('trimglow'): glow += trim[...,None]*hexc(o['trim'])*o['trimglow']
    band = mask(n, rects((.06,.925,.94,1))); out = mix(out,hexc(o['hem'])*f,band)
    a[...,:3] = out
    return img(a), glow

def paint_skirt(im, o, n=1024):
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); L = lum(a)
    f = np.clip((L+.03)/(np.median(L[int(n*.45):])+.03),.30,1.45)[...,None]**.85
    p = o(n,u,v); a[...,:3] = np.clip(p['rgb']*f,0,1); inner=(v<.30)
    a[inner,:3] = a[inner,:3]*.0+p['rgb'][int(n*.6),int(n*.5)]*.35
    return img(a), p.get('glow',np.zeros((n,n,3)))

def paint_pants(im, o, n=1024):
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); L = lum(a)
    f = np.clip((L+.04)/(blur(L,n*.06)+.04),.4,1.6)[...,None]
    p = o(n,u,v); keep = mask(n, rects((.53,.03,.635,.11)))
    a[...,:3] = mix(np.clip(p['rgb']*f,0,1), a[...,:3], keep); return img(a), p.get('glow',np.zeros((n,n,3)))

def paint_shoes(im, base, sole, n=512):
    a = arr(im.resize((n,n),Image.LANCZOS)); L = lum(a); f = np.clip((L+.02)/(np.median(L)+.02),.5,2.6)[...,None]**.7
    u,v = grid(n); c = mix(np.broadcast_to(hexc(base),(n,n,3)), np.broadcast_to(hexc(sole),(n,n,3)), (v<.47).astype(np.float32)); a[...,:3]=np.clip(c*f,0,1); return img(a)

def paint_body(im, legs, n=1536):
    """legs: dict(short, stocking, top, stripe...)；裙下一律不透明"""
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); col = (u<.238)|(u>.762); cen = ~col
    out = a[...,:3]; glow = np.zeros((n,n,3)); shade = np.clip(1.05-.45*np.abs(np.where(u<.5,u-.12,u-.88)/.12)**2,.55,1.05)[...,None]
    pel = cen & (v>.455) & (v<.64) & ~((v>.575)&(np.abs(u-.5)>.03))
    m = mask(n, rects((.238,.462,.762,.585),(.47,.58,.53,.645)))
    ft = lum(a)[...,None] if legs.get('feet') is None else None
    out = mix(out, np.broadcast_to(hexc(legs['short']),out.shape)*.95, m)
    s = legs.get('short_to',.60); mm = (col&(v>.488)&(v<s)).astype(np.float32); out = mix(out, hexc(legs['short'])*shade, blur(mm,.8))
    if 'stock' in legs:
        t = legs['stock_from']; mm = (col&(v>=t)).astype(np.float32); out = mix(out, hexc(legs['stock'])*shade, blur(mm,.8))
        band = (col&(v>=t)&(v<t+.022)).astype(np.float32); out = mix(out, hexc(legs['band'])*shade, band)
        if legs.get('glow'): glow += (band*legs['glow'])[...,None]*hexc(legs['band'])
        feet = mask(n, poly((.232,.64),(.30,.575),(.37,.612),(.432,.588),(.5,.638),(.445,.695),(.425,.70),(.41,.79),(.32,.79),(.30,.70)));
        feet = np.maximum(feet, feet[:,::-1]); feet = np.maximum(feet, mask(n, rects((.435,.665,.565,.785)))) ; out = mix(out, np.broadcast_to(hexc(legs['stock']),out.shape)*.95, feet)
    if 'side' in legs:
        c = legs['side']; mm = (col&(v>.488)&((np.abs(u-.12)<.010)|(np.abs(u-.88)<.010))).astype(np.float32); out = mix(out,np.broadcast_to(hexc(c),out.shape),mm); glow += (mm*.9)[...,None]*hexc(c)
    a[...,:3] = np.clip(out,0,1); return img(a), glow

# ------------------------------------------------------------ 图案
def P(rgb, glow=None): return dict(rgb=np.clip(rgb,0,1), glow=np.zeros_like(rgb) if glow is None else np.clip(glow,0,1))
def pt_sport(a,b,c,ink,word='BEAT'):
    def f(n,u,v):
        rgb = fill(n,a); d = (u-.5)+(v-.66)*.55
        rgb = mix(rgb,hexc(b),mask(n,poly((.06,.80),(.31,.72),(.5,.80),(.69,.72),(.94,.80),(.94,1),(.06,1))))
        rgb = mix(rgb,hexc(c),mask(n,multi(line([(.06,.785),(.31,.705),(.5,.785),(.69,.705),(.94,.785)],.014))))
        rgb = mix(rgb,hexc(c),mask(n,rects((.235,.36,.262,.92),(.738,.36,.765,.92))))
        t = mask(n,text(word,.5,.645,.082)); t2 = np.roll(np.roll(t,int(n*.005),0),int(n*.005),1); rgb = mix(rgb,hexc(c),t2); rgb = mix(rgb,hexc(ink),t)
        s = mask(n,multi(star(.145,.62,.05),star(.855,.62,.05))); rgb = mix(rgb,hexc(ink),s)
        return P(rgb)
    return f
def pt_neon(a,b,g,word='07'):
    def f(n,u,v):
        rgb = fill(n,a); pan = mask(n,multi(poly((.31,.36),(.43,.36),(.47,.60),(.36,.72),(.31,.66)),poly((.69,.36),(.57,.36),(.53,.60),(.64,.72),(.69,.66)),rects((.07,.70,.25,.92),(.75,.70,.93,.92))))
        rgb = mix(rgb,hexc(b),pan)
        ln = mask(n,multi(line([(.40,.365),(.475,.61),(.36,.735),(.36,.90)],.007),line([(.60,.365),(.525,.61),(.64,.735),(.64,.90)],.007),line([(.07,.69),(.25,.69)],.007),line([(.75,.69),(.93,.69)],.007)))
        t = mask(n,text(word,.445,.80,.075)); tri = mask(n,multi(poly((.125,.50),(.195,.50),(.16,.57)),poly((.805,.50),(.875,.50),(.84,.57)))); m = np.maximum(np.maximum(ln,t),tri)
        rgb = mix(rgb,hexc(g),m); return P(rgb,m[...,None]*hexc(g))
    return f
def pt_star(a,b,gold,seed=3):
    def f(n,u,v):
        t = np.clip((v-.36)/.58,0,1)[...,None]; rgb = hexc(a)*(1-t)+hexc(b)*t; rs = np.random.RandomState(seed); fs=[]
        for _ in range(130):
            x,y = rs.uniform(.07,.93),rs.uniform(.38,.90); fs.append(star(x,y,rs.choice([.0035,.005,.009],p=[.6,.3,.1]),.25,0,4))
        s = mask(n,multi(*fs)); arc = mask(n,multi(line([(.33,.86),(.41,.79),(.5,.765),(.59,.79),(.67,.86)],.005),star(.5,.70,.04,.32,0,4),star(.5,.70,.019,.32,math.pi/4,4)))
        rgb = mix(rgb,np.array([1,1,1.]),s*.9); rgb = mix(rgb,hexc(gold),arc); return P(rgb,(s*.8)[...,None]+arc[...,None]*hexc(gold)*.5)
    return f
def pt_check(a,b,c):
    def f(n,u,v):
        k = 26; ck = ((np.floor(u*k)+np.floor(v*k))%2)[...]; rgb = mix(fill(n,a),hexc(b),ck.astype(np.float32)*((v>.72)).astype(np.float32)); rgb = mix(rgb,hexc(c),mask(n,rects((.06,.70,.94,.722))))
        t = mask(n,star(.5,.61,.055)); return P(mix(rgb,hexc(c),t))
    return f
def sk_grad(a,b,g,stars=0,seed=5,glow=.9):
    def f(n,u,v):
        t = np.clip((v-.4)/.6,0,1)[...,None]**1.2; rgb = hexc(a)*(1-t)+hexc(b)*t; rgb = mix(rgb,hexc(a)*.55,((v>.305)&(v<.395)).astype(np.float32))
        ln = mask(n,rects((0,.915,1,.93),(0,.945,1,.952),(0,.345,1,.352))); m = ln
        if stars:
            rs = np.random.RandomState(seed); m = np.maximum(m,mask(n,multi(*[star(rs.uniform(0,1),.42+rs.beta(2.2,1.3)*.48,rs.choice([.004,.007,.013]),.25,0,4) for _ in range(stars)])))
        return P(mix(rgb,hexc(g),m),m[...,None]*hexc(g)*glow)
    return f
def sk_plaid(a,b,c):
    def f(n,u,v):
        rgb = fill(n,a); k=9
        for w,cc,al in ((.16,b,.75),(.03,c,.95)):
            off = 0 if w>.1 else .22; m = np.maximum((np.abs((u*k+off)%1-.5)<w/1).astype(np.float32),(np.abs((v*k*.62+off)%1-.5)<w).astype(np.float32)); rgb = mix(rgb,hexc(cc),m*al)
        rgb = mix(rgb,hexc(b),((v>.305)&(v<.395)).astype(np.float32)); rgb = mix(rgb,hexc(c),mask(n,rects((0,.93,1,.95)))); return P(rgb)
    return f
def sk_block(a,b,c):
    def f(n,u,v):
        rgb = fill(n,a); m=(np.floor(u*18)%3==0).astype(np.float32); rgb = mix(rgb,hexc(b),m); rgb = mix(rgb,hexc(c),mask(n,rects((0,.90,1,.955)))); return P(mix(rgb,hexc(c),((v>.305)&(v<.395)).astype(np.float32)))
    return f
def pn_neon(a,b,g):
    def f(n,u,v):
        rgb = fill(n,a); pan = mask(n,rects((.0,.12,.10,1),(.90,.12,1,1),(.12,.52,.36,.68),(.64,.52,.88,.68))); rgb = mix(rgb,hexc(b),pan)
        m = mask(n,multi(rects((.10,.13,.108,1),(.892,.13,.90,1)),line([(.12,.52),(.36,.52)],.006),line([(.64,.52),(.88,.52)],.006),line([(.12,.68),(.36,.68)],.006),line([(.64,.68),(.88,.68)],.006))); return P(mix(rgb,hexc(g),m),m[...,None]*hexc(g))
    return f

# ------------------------------------------------------------ 连衣裙：按色相重新映射
def recolor(im, rules, n=1536, sat=1, val=1):
    a = arr(im.resize((n,n),Image.LANCZOS)); rgb = a[...,:3]; mx = rgb.max(-1); mn = rgb.min(-1); c = mx-mn; L = lum(a)
    h = np.zeros_like(mx); d = np.maximum(c,1e-5); r,g,b = rgb[...,0],rgb[...,1],rgb[...,2]
    h = np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60; s = c/np.maximum(mx,1e-5); out = rgb.copy()
    for (h0,h1,s0,s1),dark,light,k in rules:
        inh = ((h>=h0)&(h<=h1)) if h0<=h1 else ((h>=h0)|(h<=h1)); m = blur((inh&(s>=s0)&(s<=s1)).astype(np.float32),.7); t = np.clip(L**k,0,1)[...,None]
        out = mix(out, hexc(dark)*(1-t)+hexc(light)*t, m)
    a[...,:3] = np.clip(out,0,1); return img(a)

def hair_tip(im, base, tip, start=.45, n=512):
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); t = np.clip((v-start)/(.95-start),0,1)[...,None]**1.1
    L = lum(a)[...,None]; ratio = hexc(tip)/np.maximum(hexc(base),.12); a[...,:3] = np.clip(L*((1-t)+np.minimum(ratio,1/np.maximum(hexc(base),.12))*t),0,1); return img(a)
def iris(im, dark, mid, light, n=1024):
    a = arr(im.resize((n,n),Image.LANCZOS)); u,v = grid(n); L = lum(a)
    t = np.clip((v-.25)/.5,0,1); c = np.where((t<.5)[...,None], hexc(dark)*(1-2*t[...,None])+hexc(mid)*2*t[...,None], hexc(mid)*(2-2*t[...,None])+hexc(light)*(2*t[...,None]-1))
    cx = np.where(u<.5,.255,.755-.005); r = np.sqrt(((u-np.where(u<.5,.25,.75))/.115)**2+((v-.5)/.26)**2); k = np.clip(L*1.6+.35,.25,1.3)[...,None]
    pup = np.clip(1-np.sqrt(((u-np.where(u<.5,.25,.75))/.045)**2+((v-.52)/.10)**2),0,1)[...,None]; edge = np.clip((r-.72)/.28,0,1)[...,None]
    c = c*k*(1-.75*np.clip(pup*3,0,1))*(1-.72*edge); a[...,:3] = np.clip(c,0,1); return img(a)

# ------------------------------------------------------------ 角色配置
C = {}
C['seri'] = dict(src='Victoria_Rubin', kind='dress', hair=('#ffd9ea','#e59ac6','#ff9fd0'), tip=('#8fd4ff',.42), ribbon=('#39d5ff','#2080d8'), iris=('#3a1f78','#8a5cff','#ffb0f0'), brow='#e8a9cc',
  looks=[dict(name='糖霜舞台', dress=None, sat=1, shoes=None, legs=dict(short='#fff3fa')),
         dict(name='冰晶协奏', dress=[((280,13,.035,1),'#1c4f9a','#cdeaff',1.6),((13,62,.035,.42),'#7fa8d8','#f4fbff',1.4)], shoes=((280,360,.02,1),'#2a5fae','#d9f0ff'), legs=dict(short='#dcefff')),
         dict(name='午夜甜心', dress=[((280,13,.035,1),'#5a0a4a','#ff5fae',1.5),((13,62,.035,.42),'#0c0a18','#3a3154',1.2),((0,360,0,.06),'#120e22','#4a3f6e',1.6)], shoes=((280,360,.02,1),'#1a1026','#4a3560'), legs=dict(short='#1b1528'))])
C['kai'] = dict(src='Sakurada_Fumiriya', kind='male', hair=('#3d4a78','#1a1f42','#2f7fd0'), tip=('#45e0ff',.5), hair2=('#1f2748','#0f1230'), iris=('#05203a','#1a90c8','#7ff4ff'), brow='#252a48',
  looks=[dict(name='夜行代码', top=dict(sleeve='#3a4058',paint=pt_neon('#12141f','#232839','#35e8ff'),trim='#35e8ff',trimglow=.9,hem='#1b1e2d'), pants=pn_neon('#161824','#262b3c','#35e8ff'), neck=('#0d1220','#35e8ff'), shoes=('#1a1c28','#e8f6ff')),
         dict(name='赤焰街头', top=dict(sleeve='#f2efe8',paint=pt_sport('#d8283c','#16161c','#f6f2ea','#f6f2ea','CREW'),trim='#f6f2ea',hem='#16161c'), pants=pn_neon('#1a1a20','#c02236','#f6f2ea'), neck=('#101014','#e8e4dc'), shoes=('#f0ece4','#d8283c')),
         dict(name='白金指挥家', top=dict(sleeve='#15131c',paint=pt_star('#f3efe6','#d9cfe6','#c89b3c',9),trim='#c89b3c',hem='#e8e0ee'), pants=pn_neon('#ece7f0','#d8cfe2','#c89b3c'), neck=('#1c1830','#c89b3c'), shoes=('#f2eee8','#c89b3c'))])
C['yuzu'] = dict(src='Sendagaya_Shibu', kind='female', hair=('#ff9340','#d8483a','#c84a10'), tip=('#ffd75a',.45), pin=('#38d6c0','#1a8c88'), iris=('#4a1a08','#f07a18','#ffe06a'), brow='#c8602a',
  looks=[dict(name='阳光充能', top=dict(sleeve='#ffffff',paint=pt_sport('#ffc928','#16b5a6','#ffffff','#e8442a','BEAT'),trim='#e8442a',hem='#16b5a6'), skirt=sk_block('#ffffff','#ffc928','#16b5a6'), neck=('#c8341c','#ff6a3c'), shoes=('#ffffff','#e8442a'), legs=dict(short='#13897f',short_to=.63,stock='#ffffff',stock_from=.752,band='#e8442a')),
         dict(name='薄荷玩家', top=dict(sleeve='#eafff8',paint=pt_check('#17a88f','#0d6d66','#fff27a'),trim='#fff27a',hem='#0d6d66'), skirt=sk_plaid('#1fb89c','#0d6d66','#fff27a'), neck=('#d89a10','#fff27a'), shoes=('#f8fff8','#17a88f'), legs=dict(short='#0b4f4b',short_to=.63,stock='#0d6d66',stock_from=.68,band='#fff27a')),
         dict(name='电玩夜场', top=dict(sleeve='#2a2140',paint=pt_neon('#1a1430','#33225c','#ff4fd0','PLAY'),trim='#ff4fd0',trimglow=.9,hem='#241a40'), skirt=sk_grad('#1a1430','#5a1f8c','#ff4fd0',0), neck=('#5a1060','#ff4fd0'), shoes=('#241a40','#ff4fd0'), legs=dict(short='#140f26',short_to=.63,stock='#1a1430',stock_from=.66,band='#ff4fd0',glow=.9))])
C['luna'] = dict(src='Sendagaya_Shino', kind='female', hair=('#c9cdf6','#7f84cc','#5a60b8'), tip=('#9a7cff',.35), pin=('#ffd878','#c08a30'), iris=('#1a1458','#6a5cf0','#c8f0ff'), brow='#9296cc',
  looks=[dict(name='星图夜航', top=dict(sleeve='#d9dcff',paint=pt_star('#1b1e54','#5a3fa8','#ffd878'),trim='#ffd878',trimglow=.3,hem='#2a1f66'), skirt=sk_grad('#1d1f58','#7a4fd0','#ffd878',90,glow=.7), neck=('#a87820','#ffd878'), shoes=('#23245c','#ffd878'), legs=dict(short='#191a48',short_to=1,stock='#191a48',stock_from=.60,band='#191a48',side='#ffd878')),
         dict(name='月白霜华', top=dict(sleeve='#ffffff',paint=pt_star('#eef3ff','#a9c4f4','#5a86e0',8),trim='#5a86e0',hem='#c4d6fa'), skirt=sk_grad('#f4f7ff','#8fb2f0','#ffffff',60,glow=.35), neck=('#2a55b0','#7fb0ff'), shoes=('#eef3ff','#5a86e0'), legs=dict(short='#7f9fdc',short_to=.64,stock='#f4f7ff',stock_from=.68,band='#5a86e0')),
         dict(name='深海霓光', top=dict(sleeve='#0f3a4a',paint=pt_neon('#07202c','#0f4350','#4dffc8','LUNA'),trim='#4dffc8',trimglow=.9,hem='#0b2f3c'), skirt=sk_grad('#07202c','#0f7a78','#4dffc8',30), neck=('#0a5a58','#4dffc8'), shoes=('#0b2f3c','#4dffc8'), legs=dict(short='#061a24',short_to=1,stock='#061a24',stock_from=.60,band='#061a24',side='#4dffc8'))])
C['hiya'] = dict(src='Darkness_Shibu', kind='dress', hair=('#d4153f','#5a0a3c','#8c2a20'), tip=('#2b1140',.5), iris=None, brow='#8c1034',
  looks=[dict(name='绯色夜宴', dress=[((200,290,.12,1),'#0d0610','#ff5a6e',.9),((150,200,.03,1),'#140812','#ffc7b0',1.0)], shoes=((200,290,.1,1),'#1a0810','#d43a4e'), legs=dict(short='#120a12')),
         dict(name='暗夜蔷薇', dress=None, shoes=None, legs=dict(short='#120a12')),
         dict(name='孔雀金翎', dress=[((200,290,.12,1),'#04140f','#2fe0a4',.9),((150,200,.03,1),'#04140f','#d8ffb0',1.0),((320,20,.3,1),'#2a1800','#ffcf5a',.55)], shoes=((200,290,.1,1),'#04140f','#2fb88a'), legs=dict(short='#07120f'))])

# ------------------------------------------------------------ GLB 读写
def load(path):
    b = open(path,'rb').read(); n = struct.unpack('<I',b[12:16])[0]; return json.loads(b[20:20+n]), b[20+n+8:]
def bview(j,bin,i): bv = j['bufferViews'][i]; o = bv.get('byteOffset',0); return bin[o:o+bv['byteLength']]
def webp(im, q=86, size=None, lossless=False):
    if size and im.size[0]>size: im = im.resize((size,size),Image.LANCZOS)
    if im.mode=='RGBA' and np.asarray(im)[...,3].min()==255: im = im.convert('RGB')
    f = io.BytesIO(); im.save(f,'WEBP',quality=q,method=6,lossless=lossless); return f.getvalue()

KEEP = None
def build(cid):
    c = C[cid]; j,bn = load(os.path.join(SRC,c['src']+'.vrm')); V = j['extensions']['VRM']; mats = V['materialProperties']
    pic = lambda i: Image.open(io.BytesIO(bview(j,bn,j['images'][i]['bufferView'])))
    tex = lambda name,slot='_MainTex': next(j['textures'][m['textureProperties'][slot]]['source'] for m in mats if name in m['name'])
    M = lambda name: [m for m in mats if name in m['name']]
    new = {}; glow = {}; looks = []
    def emit(cid,k,slot,im,size,q=86):
        fn = f'{cid}_{k}_{slot}.webp'; open(os.path.join(OUT,fn),'wb').write(webp(im,q,size)); return fn
    has = lambda n: any(n in m['name'] for m in mats)
    iBody = tex('Body_00'); iTop = tex('Tops_01'); iShoe = tex('Shoes_01')
    for k,L in enumerate(c['looks']):
        t = {}; g = {}
        if c['kind']=='dress':
            t['top'] = recolor(pic(iTop),L['dress']) if L['dress'] else pic(iTop).convert('RGBA')
            t['shoes'] = recolor(pic(iShoe),[(L['shoes'][0],L['shoes'][1],L['shoes'][2],1.1)],512) if L['shoes'] else pic(iShoe).convert('RGBA')
            a = arr(t['top'].resize((512,512),Image.LANCZOS))
            if cid=='hiya': z = np.clip(lum(a)-.62,0,1)[...,None]*1.2*a[...,:3]*a[...,3:]; g['top'] = z
        else:
            t['top'],g['top'] = paint_top(pic(iTop),L['top'])
            if c['kind']=='male': t['bottom'],g['bottom'] = paint_pants(pic(tex('Bottoms')),L['pants'])
            else: t['bottom'],g['bottom'] = paint_skirt(pic(tex('Bottoms')),L['skirt'])
            nk = arr(pic(tex('AccessoryNeck'))); l = lum(nk); l = np.clip((l-np.percentile(l,3))/(np.percentile(l,97)-np.percentile(l,3)),0,1)[...,None]; nk[...,:3] = hexc(L['neck'][0])*(1-l)+hexc(L['neck'][1])*l; t['neck'] = img(nk)
            t['shoes'] = paint_shoes(pic(iShoe),*L['shoes'])
        if 'legs' in L: t['body'],g['body'] = paint_body(pic(iBody),L['legs'])
        else: t['body'] = pic(iBody).convert('RGBA')
        e = dict(name=L['name'], tex={}, glow={})
        for s,im in t.items(): e['tex'][s] = emit(cid,k,s,im,{'top':1536,'body':1536,'bottom':1024,'shoes':512,'neck':256}[s],84)
        for s,a in g.items():
            if a.max()>.05: e['glow'][s] = emit(cid,k,s+'_g',img(a),768,80)
        looks.append(e)
    # 基础贴图：服装槽位只放 1x1 占位，运行时按造型加载
    dress = {iTop:'top',iShoe:'shoes',iBody:'body'}
    if c['kind']!='dress': dress[tex('Bottoms')]='bottom'; dress[tex('AccessoryNeck')]='neck'
    base,shade,emi = c['hair']
    for m in M('HAIR'):
        p = m['vectorProperties']; two = 'HAIR_02' in m['name'] and c['kind']!='male'; rib = 'HAIR_03' in m['name']
        if two and 'pin' in c: 
            im = arr(pic(j['textures'][m['textureProperties']['_MainTex']]['source'])); l = lum(im)[...,None]; l=(l-l.min())/(np.ptp(l)+1e-4); im[...,:3]=hexc(c['pin'][1])*(1-l)+hexc(c['pin'][0])*l; new[j['textures'][m['textureProperties']['_MainTex']]['source']] = img(im); continue
        if two and cid=='hiya': continue
        if rib: p['_Color']=[*hexc(c['ribbon'][0]),1]; p['_ShadeColor']=[*hexc(c['ribbon'][1]),1]; continue
        a,b = (c['hair2'] if ('hair2' in c and ('HAIR_02' in m['name'] or 'HairBack' in m['name'])) else (base,shade))
        p['_Color']=[*hexc(a),1]; p['_ShadeColor']=[*hexc(b),1]; p['_EmissionColor']=[*(hexc(emi)*.55),1]
        i = j['textures'][m['textureProperties']['_MainTex']]['source']
        if 'HairBack' not in m['name'] and i not in new: 
            src = pic(i); g0 = arr(src); g0[...,:3] = lum(g0)[...,None] if cid!='seri' else np.clip(g0[...,1:2]*.5+.5*g0[...,0:1],0,1); new[i] = hair_tip(img(g0),a,c['tip'][0],c['tip'][1])
    for m in M('FaceBrow'): m['vectorProperties']['_Color']=[*hexc(c['brow']),1]; m['vectorProperties']['_ShadeColor']=[*(hexc(c['brow'])*.8),1]
    if c.get('iris'): i = tex('EyeIris'); new[i] = iris(pic(i),*c['iris'])
    # 裁剪表情：只留用得上的
    want = {'a','i','u','e','o','blink','blink_l','blink_r','angry','fun','joy','sorrow'}; V['blendShapeMaster']['blendShapeGroups'] = groups = [g for g in V['blendShapeMaster']['blendShapeGroups'] if g['presetName'] in want or g['name']=='Surprised']
    used = {}
    for g in groups:
        for b in g['binds']: used.setdefault(b['mesh'],set()).add(b['index'])
    for mi,me in enumerate(j['meshes']):
        ks = sorted(used.get(mi,[])); mp = {k:i for i,k in enumerate(ks)}
        for p in me['primitives']:
            if 'targets' in p:
                p['targets'] = [{'POSITION':p['targets'][k]['POSITION']} for k in ks]
                if not p['targets']: del p['targets']
                if 'extras' in p and 'targetNames' in p['extras']: p['extras']['targetNames'] = [p['extras']['targetNames'][k] for k in ks if k<len(p['extras']['targetNames'])]
            p['attributes'].pop('TANGENT',None)
        for g in groups:
            for b in g['binds']:
                if b['mesh']==mi: b['index'] = mp[b['index']]
        if 'weights' in me: me['weights'] = [0]*len(ks)
        if 'extras' in me: me['extras'].pop('targetNames',None)
    # 描边统一：细一点、偏暖
    for m in mats:
        fp = m['floatProperties']
        if fp.get('_OutlineWidth',0)>.1: fp['_OutlineWidth'] = .10
        m['floatProperties']['_BumpScale'] = min(fp.get('_BumpScale',1),1)
    V['meta'].update(title=f'BeatStar {cid}', reference='Based on CC0 VRoid sample model '+c['src'], version='2.0'); V['meta'].pop('texture',None)
    # 重新打包 buffer
    thumb = {i for i,im in enumerate(j['images']) if 'Thumb' in im.get('name','')}
    out = bytearray(); bvs = []
    def add(d, **kw):
        while len(out)%4: out.append(0)
        bvs.append(dict(buffer=0,byteOffset=len(out),byteLength=len(d),**kw)); out.extend(d); return len(bvs)-1
    uacc = set()
    for me in j['meshes']:
        for p in me['primitives']:
            uacc.add(p['indices']); uacc |= set(p['attributes'].values())
            for t in p.get('targets',[]): uacc |= set(t.values())
    for s in j['skins']: uacc.add(s['inverseBindMatrices'])
    ren = {}; accs = []; bvm = {}
    for i,a in enumerate(j['accessors']):
        if i not in uacc: continue
        old = a['bufferView']
        if old not in bvm: ov = j['bufferViews'][old]; bvm[old] = add(bview(j,bn,old), **{k:ov[k] for k in ('byteStride','target') if k in ov})
        a = dict(a, bufferView=bvm[old]); ren[i] = len(accs); accs.append(a)
    for me in j['meshes']:
        for p in me['primitives']:
            p['indices']=ren[p['indices']]; p['attributes']={k:ren[v] for k,v in p['attributes'].items()}
            if 'targets' in p: p['targets']=[{k:ren[v] for k,v in t.items()} for t in p['targets']]
    for s in j['skins']: s['inverseBindMatrices']=ren[s['inverseBindMatrices']]
    j['accessors']=accs
    for i,im in enumerate(j['images']):
        nm = im.get('name','')
        if i in thumb: d = webp(Image.new('RGB',(4,4)),50)
        elif i in dress: d = webp(Image.new('RGB',(4,4),(200,200,200)),50)
        else:
            q = new.get(i) or pic(i); sz = q.size[0]; nml = 'nml' in nm or 'Normal' in nm
            size = 1024 if 'Body' in nm else 512 if nml else 1024 if ('Face_00' in nm or 'Iris' in nm) else 512
            d = webp(q if q.mode in('RGB','RGBA') else q.convert('RGBA'), 92 if nml else 88, size, sz<=16)
        im['bufferView']=add(d); im['mimeType']='image/webp'; im.pop('uri',None)
    j['bufferViews']=bvs; j['buffers']=[dict(byteLength=len(out))]
    while len(out)%4: out.append(0)
    js = json.dumps(j,ensure_ascii=False,separators=(',',':')).encode(); js += b' '*(-len(js)%4)
    body = struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(out))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(out),b'BIN\0')+bytes(out)
    open(os.path.join(OUT,cid+'.vrm'),'wb').write(body)
    return cid,dict(looks=looks,kind=c['kind']),len(body)
if __name__=='__main__':
    from concurrent.futures import ProcessPoolExecutor
    ids = sys.argv[2].split(',') if len(sys.argv)>2 else list(C); idxf = os.path.join(OUT,'dancers.json'); idx = json.load(open(idxf,encoding='utf8')) if os.path.exists(idxf) else {}
    with ProcessPoolExecutor(5) as ex:
        for cid,e,n in ex.map(build,ids): idx[cid]=e; print(cid,round(n/1e6,2),'MB')
    json.dump({k:idx[k] for k in C if k in idx},open(idxf,'w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
