"""Shuriken logo in the current Shurikly icon style. Writes SVG + PNGs next to this file."""
from PIL import Image, ImageDraw, ImageChops
import numpy as np
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent
BG, CREAM, ORANGE = '#222329', '#F0E7D9', '#E8653A'
C = (626, 630)          # mark centre in the sketch's coordinates
K = 0.884               # sketch -> 1024 canvas
SOFT = 12               # round-joined outline, softens the tips like the current glyph

# One half (cubic beziers, sketch coordinates); the other half is a 180 degree turn of it.
START = (272, 402)
HALF = [
    ((360, 450), (460, 488), (556, 486)),
    ((530, 490), (512, 506), (512, 527)),
    ((512, 547), (529, 558), (550, 557)),
    ((575, 556), (598, 540), (614, 516)),
    ((650, 458), (692, 402), (770, 358)),
    ((840, 318), (920, 303), (988, 267)),
    ((925, 355), (866, 462), (856, 576)),
    ((830, 530), (796, 497), (750, 484)),
    ((724, 482), (708, 510), (708, 540)),
    ((708, 578), (734, 600), (772, 620)),
    ((862, 668), (922, 757), (980, 858)),
]

def tx(p):
    return ((p[0] - C[0]) * K + 512, (p[1] - C[1]) * K + 512)

def rot(p):
    return (2 * C[0] - p[0], 2 * C[1] - p[1])

segs = HALF + [tuple(rot(p) for p in s) for s in HALF]
segs = [tuple(tx(p) for p in s) for s in segs]
start = tx(START)

f = lambda p: f'{p[0]:.1f},{p[1]:.1f}'
d = f'M{f(start)} ' + ' '.join(f'C{f(a)} {f(b)} {f(c)}' for a, b, c in segs) + 'Z'

# Tile: the exact shape of the current logo.
tile_alpha = Image.open(ROOT / 'public/shurikly.png').convert('RGBA').resize((1024, 1024)).getchannel('A')

S = 4
def big(p): return (p[0] * S, p[1] * S)

pts, cur = [], start
for a, b, c in segs:
    for t in np.linspace(0, 1, 400)[1:]:
        u = 1 - t
        pts.append(tuple(u**3*cur[i] + 3*u*u*t*a[i] + 3*u*t*t*b[i] + t**3*c[i] for i in (0, 1)))
    cur = c
pts = [big(p) for p in pts]

art = Image.new('RGB', (1024 * S, 1024 * S), BG)
dr = ImageDraw.Draw(art)
dr.polygon(pts, fill=CREAM)
h = SOFT * S / 2
for x, y in pts:                      # a dot on every sample = smooth round-joined outline
    dr.ellipse([x - h, y - h, x + h, y + h], fill=CREAM)
R = 57
dr.ellipse([(512 - R) * S, (512 - R) * S, (512 + R) * S, (512 + R) * S], fill=ORANGE)
art = art.resize((1024, 1024), Image.LANCZOS).convert('RGBA')

flat = art.copy(); flat.putalpha(tile_alpha)
flat.save(HERE / 'shurikly.png')

# macOS app icon: same inset and drop shadow as build/icon.png.
base = Image.open(ROOT / 'build/icon.png').convert('RGBA')
small = flat.resize((824, 824), Image.LANCZOS)
base.alpha_composite(small, (100, 100))
base.save(HERE / 'icon.png')

# SVG, with the tile as a rounded square fitted to the current shape.
(HERE / 'shurikly.svg').write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" rx="354" fill="{BG}"/>
  <path d="{d}" fill="{CREAM}" stroke="{CREAM}" stroke-width="{SOFT}" stroke-linejoin="round"/>
  <circle cx="512" cy="512" r="{R}" fill="{ORANGE}"/>
</svg>
''')

# Check the SVG rx against the real tile shape.
m = Image.new('L', (4096, 4096), 0)
ImageDraw.Draw(m).rounded_rectangle([0, 0, 4095, 4095], 354 * 4, fill=255)
diff = np.array(ImageChops.difference(m.resize((1024, 1024), Image.LANCZOS), tile_alpha))
print('tile mismatch px:', int((diff > 128).sum()))

# Preview sheet: new vs current, plus small sizes.
sheet = Image.new('RGB', (1200, 700), '#ffffff')
old = Image.open(ROOT / 'build/icon.png').convert('RGBA')
new = Image.open(HERE / 'icon.png').convert('RGBA')
for i, im in enumerate((old, new)):
    t = im.resize((520, 520), Image.LANCZOS); sheet.paste(t, (60 + i * 560, 10), t)
    x = 120 + i * 560
    for n in (128, 64, 32, 16):
        t = im.resize((n, n), Image.LANCZOS); sheet.paste(t, (x, 600 - n // 2), t); x += n + 40
sheet.save(HERE / 'preview.png')
