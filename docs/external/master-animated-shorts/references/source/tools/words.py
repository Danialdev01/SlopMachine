# alignment chars -> spoken words (tags stripped) with start/end; prints gaps
import json,sys,re
a=json.load(open(sys.argv[1]))['alignment']
ch,st,en=a['characters'],a['character_start_times_seconds'],a['character_end_times_seconds']
words=[];cur=None;intag=False
for c,s,e in zip(ch,st,en):
    if c=='[': intag=True; continue
    if c==']': intag=False; continue
    if intag: continue
    if c.isspace():
        if cur: words.append(cur); cur=None
        continue
    if cur is None: cur={'w':c,'s':s,'e':e}
    else: cur['w']+=c; cur['e']=e
if cur: words.append(cur)
json.dump(words,open(sys.argv[2],'w'),indent=0)
prev=None
for i,w in enumerate(words):
    gap=w['s']-(prev['e'] if prev else 0)
    flag=' <<' if gap>0.35 else ''
    print(f"{i:3d} {w['s']:6.2f}-{w['e']:6.2f} gap{gap:5.2f} {w['w']}{flag}")
    prev=w
