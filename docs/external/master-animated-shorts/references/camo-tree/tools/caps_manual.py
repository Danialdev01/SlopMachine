# Captions from hand-picked chunks; times from the word timings. "text#n" = the chunk covers n spoken words
# (numbers are written as figures, so "over $100 billion" covers 5 spoken words).
import json
W = json.load(open('src/words.json'))
CH = """Replace this|with your own|script,|one caption chunk|per bar.""".replace('\n', '').split('|')
caps, i = [], 0
for c in CH:
    text, _, n = c.partition('#')
    n = int(n) if n else len(text.split())
    ws = W[i:i + n]; i += n
    caps.append({'text': text, 's': ws[0]['s'], 'e': ws[-1]['e'], 'first': ws[0]['w'], 'last': ws[-1]['w']})
assert i == len(W), (i, len(W))
for k, c in enumerate(caps):
    nxt = caps[k + 1]['s'] if k + 1 < len(caps) else c['e'] + 0.5
    c['e'] = round(min(nxt, c['e'] + 0.6), 3); c['s'] = round(c['s'], 3)
for c in caps: print(f"{c['s']:6.2f} {c['text']:24s} [{c.pop('first')} .. {c.pop('last')}]")
json.dump(caps, open('src/captions.json', 'w'), indent=0)
print(len(caps), 'captions, longest', max(len(c['text']) for c in caps), 'chars')
