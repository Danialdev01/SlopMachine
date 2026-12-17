# python tools/sheet.py <prefix> -> out/stills/<prefix>_sheet.jpg : every still with that prefix in a row, labelled with its frame
import sys, glob, os, re
from PIL import Image, ImageDraw
p = sys.argv[1]; root = os.path.join(os.path.dirname(__file__), '..', 'out', 'stills')
fs = sorted(glob.glob(os.path.join(root, p + '_*.jpg')), key=lambda f: int(re.findall(r'_(\d+)\.jpg$', f)[0]) if re.findall(r'_(\d+)\.jpg$', f) else 0)
fs = [f for f in fs if not f.endswith('_sheet.jpg')]
W, H = 360, 640; cols = min(len(fs), int(sys.argv[2]) if len(sys.argv) > 2 else 7); rows = (len(fs) + cols - 1) // cols
S = Image.new('RGB', (W * cols, (H + 30) * rows), (20, 20, 24)); d = ImageDraw.Draw(S)
for i, f in enumerate(fs):
    im = Image.open(f).convert('RGB').resize((W, H)); x, y = (i % cols) * W, (i // cols) * (H + 30)
    S.paste(im, (x, y + 30)); d.text((x + 8, y + 8), os.path.basename(f), fill=(240, 240, 240))
S.save(os.path.join(root, p + '_sheet.jpg'), quality=85); print('sheet', len(fs))
