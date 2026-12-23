# Rebuilds the four files. Put rs.ttf, rsi.ttf (Roboto Serif roman, italic) and ar.ttf (Archivo) beside this script; see SOURCES.md.
# uv run --with fonttools --with brotli python build.py
from fontTools.ttLib.tables import otTables as ot
def strip(t):
  # keep kerning, but at the default master's values: drops the per-axis kerning deltas
  if 'GPOS' not in t or 'fvar' not in t: return
  for lk in t['GPOS'].table.LookupList.Lookup if t['GPOS'].table.LookupList else []:
    for st in lk.SubTable:
      st=getattr(st,'ExtSubTable',st)
      def fix(vr):
        for a in ('XPlaDevice','YPlaDevice','XAdvDevice','YAdvDevice'):
          if vr is not None and hasattr(vr,a): delattr(vr,a)
      if isinstance(st,ot.PairPos):
        m=0x000F
        if st.Format==1:
          for ps in st.PairSet:
            for r in ps.PairValueRecord: fix(r.Value1); fix(getattr(r,'Value2',None))
        else:
          for c in st.Class1Record:
            for r in c.Class2Record: fix(r.Value1); fix(getattr(r,'Value2',None))
        st.ValueFormat1&=m; st.ValueFormat2&=m
from fontTools.ttLib.scaleUpem import scale_upem
EM=1000
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
import os
U=list(range(0x20,0x7f))+list(range(0xa0,0x180))+[0x3b1,0x3b2,0x3c0,0x3bb,0x3bc]+list(range(0x2010,0x2028))+[0x2030,0x2032,0x2033,0x2039,0x203a,0x20ac,0x2122,0x2190,0x2191,0x2192,0x2193,0x2197,0x2212,0x2248,0x2260,0x2264,0x2265,0xd7]
def b(src,out,lim,uni=U,feat=('kern','liga','locl','mark','ccmp','tnum','lnum')):
  t=TTFont(src); t=instancer.instantiateVariableFont(t,lim); print(t["head"].unitsPerEm); scale_upem(t,EM) if t["head"].unitsPerEm>EM else None
  o=subset.Options(); o.flavor='woff2'; o.layout_features=list(feat); o.hinting=False; o.desubroutinize=True; o.name_IDs=['*']
  s=subset.Subsetter(o); s.populate(unicodes=uni); s.subset(t); strip(t); t.flavor='woff2'; t.save(out); print(out,os.path.getsize(out))
K=('kern',)
L1=[c for c in U if not 0x100<=c<0x180]  # display cuts: Latin-1; Latin Extended-A falls back to the text cut (same design)
b('rs.ttf','newsroom-serif.woff2',{'GRAD':0,'opsz':72,'wght':(200,800)},uni=L1,feat=K)
b('rsi.ttf','newsroom-italic.woff2',{'GRAD':0,'opsz':72,'wght':500},uni=L1,feat=K)
b('rs.ttf','newsroom-text.woff2',{'GRAD':0,'opsz':14,'wdth':100,'wght':400},feat=K)
b('ar.ttf','newsroom-sans.woff2',{'wght':(200,900)},feat=K+('tnum',))
