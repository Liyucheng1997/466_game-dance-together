"""从 Noto Sans SC 可变字体（OFL）裁出本作用到的字符。用法: python tools/build_fonts.py <NotoSansSC-VF.ttf>"""
import sys,os,glob,re
import importlib.util
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T=set(chr(i) for i in range(32,127))|set('，。！？、：；「」『』（）…—·％～')
for p in glob.glob(R+'/src/**/*.js',recursive=True)+[R+'/index.html']+glob.glob(R+'/public/**/*.json',recursive=True):
    if 'motion' in p: continue
    T|={c for c in open(p,encoding='utf8').read() if ord(c)>127}
os.makedirs(R+'/src/ui/fonts',exist_ok=True)
for w,n in ((900,'900'),(500,'500')):
    f=TTFont(sys.argv[1]); f=instancer.instantiateVariableFont(f,{'wght':w}); o=subset.Options(); o.flavor='woff2' if importlib.util.find_spec('brotli') else 'woff'; o.layout_features=['kern','tnum']; o.name_IDs=[0,13,14]
    s=subset.Subsetter(o); s.populate(text=''.join(T)); s.subset(f); f.flavor=o.flavor; out=f'{R}/src/ui/fonts/beat-{n}.{o.flavor}'; f.save(out); print(out,len(T),os.path.getsize(out)//1024,'KB')
