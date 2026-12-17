# word timings -> 1-3 word caption chunks, broken at punctuation and before function words
import json, sys
W = json.load(open(sys.argv[1]))
BEFORE = {'on','of','with','in','to','and','that','the','a','is','by','like','into','has','would','could','be','you','for','as','under','than','after','do','go','can','an','your'}
FIX = {}
chunks, cur = [], []
for i, w in enumerate(W):
    cur.append(w)
    t = w['w']; nxt = W[i+1]['w'].lower().strip('",.') if i+1 < len(W) else None
    if nxt is None or t.strip('"')[-1] in ',.?!' or len(cur) == 3: chunks.append(cur); cur = []; continue
    if len(cur) >= 2 and nxt in BEFORE: chunks.append(cur); cur = []
    elif cur and nxt and len(' '.join(x['w'] for x in cur)) + len(nxt) + 1 > 18: chunks.append(cur); cur = []
# merge a lone trailing word into the previous chunk when that stays <= 3 words and is the same sentence
out = []
for c in chunks:
    if out and len(c) == 1 and len(out[-1]) < 3 and len(' '.join(x['w'] for x in out[-1] + c)) <= 18 and out[-1][-1]['w'].strip('"')[-1] not in '.?!' and c[0]['s'] - out[-1][-1]['e'] < 0.3: out[-1] += c
    else: out.append(c)
caps = []
for k, c in enumerate(out):
    s = c[0]['s']; e = out[k+1][0]['s'] if k+1 < len(out) else c[-1]['e'] + 0.5
    e = min(e, c[-1]['e'] + 0.6)
    words = [FIX.get(x['w'], x['w']) for x in c]
    text = ' '.join(words).replace('"', '')
    caps.append({'text': text, 's': round(s, 3), 'e': round(e, 3)})
json.dump(caps, open(sys.argv[2], 'w'), indent=0)
print(len(caps)); print(' | '.join(c['text'] for c in caps))
