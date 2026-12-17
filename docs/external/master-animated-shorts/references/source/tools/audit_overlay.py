# python tools/audit_overlay.py <audit.jsonl> <stills prefix> <frame> [frame...]  -> out/<prefix>_overlay.jpg
# Draws the audit's per-cell grid over out/stills/<prefix>_<frame>.jpg (render them first with tools/stills.mjs):
# red = card BURIED in the set there (the set is in front of the card, inside the body's thickness),
# cyan = card TOUCHING the set (the set sits just behind it). Prints what each ray hit.
import json, sys
from PIL import Image, ImageDraw
src, prefix, frames = sys.argv[1], sys.argv[2], [int(f) for f in sys.argv[3:]]
A = {}
for l in open(src):
    r = json.loads(l); A[r['f']] = r
tiles = []
for f in frames:
    im = Image.open(f'out/stills/{prefix}_{f}.jpg').convert('RGB'); d = ImageDraw.Draw(im, 'RGBA')
    W, H = im.size; cw, ch = W / 27, H / 48
    for h in A.get(f, {}).get('hits', []):
        print(f, h['id'], 'px', h['n'], 'buried', h.get('nIn'), h['what'], h['at'])
        for j, c in enumerate(h.get('grid', '')):
            if c != '0':
                x, y = (j % 27) * cw, (j // 27) * ch
                d.rectangle([x, y, x + cw, y + ch], outline=(255, 0, 0, 255) if c == '2' else (0, 255, 255, 255), width=4)
    d.text((12, 12), str(f), fill=(255, 255, 0))
    tiles.append(im.resize((W // 2, H // 2)))
S = Image.new('RGB', (sum(t.width for t in tiles), tiles[0].height))
x = 0
for t in tiles: S.paste(t, (x, 0)); x += t.width
S.save(f'out/{prefix}_overlay.jpg', quality=88); print('wrote', f'out/{prefix}_overlay.jpg')
