"""Draws the app icons (Asia on a blue sea with a yellow pin) from src/land.js.
Usage: python3 tools/icons.py   (needs Pillow)
"""
import json
import math
import os
import re

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'src', 'land.js'), encoding='utf8').read()
geo = json.loads(re.search(r'const GEO=(\{.*?\});', src).group(1))
land = json.loads(re.search(r'const LAND=(\[.*\]);', src, re.S).group(1))


SIN0, COS0 = math.sin(math.radians(geo['lat0'])), math.cos(math.radians(geo['lat0']))


def proj(lon, lat):
    """Same Lambert azimuthal equal-area projection as the app (map units)."""
    l, p = math.radians(lon - geo['lon0']), math.radians(lat)
    k = geo['k'] * math.sqrt(2 / (1 + SIN0 * math.sin(p) + COS0 * math.cos(p) * math.cos(l)))
    return k * math.cos(p) * math.sin(l), k * (COS0 * math.sin(p) - SIN0 * math.cos(p) * math.cos(l))


# square window inside the map frame, in map units
SIDE = geo['y1'] - geo['y0']
XA = (geo['x0'] + geo['x1']) / 2 - SIDE / 2 + 3
YA = geo['y0']
S = 2048


def to_px(x, y):
    return ((x - XA) / SIDE * S, (1 - (y - YA) / SIDE) * S)


rings = []
for poly in land:
    for ri, r in enumerate(poly):
        pts, x, y = [], 0, 0
        for i in range(0, len(r), 2):
            x += r[i]; y += r[i + 1]
            pts.append(to_px(x / geo['q'] + geo['x0'], y / geo['q'] + geo['y0']))
        rings.append((ri == 0, pts))

img = Image.new('RGB', (S, S))
d = ImageDraw.Draw(img)
top, bot = (64, 148, 214), (24, 78, 140)
for yy in range(S):
    t = yy / (S - 1)
    d.line([(0, yy), (S, yy)], fill=tuple(round(top[i] + (bot[i] - top[i]) * t) for i in range(3)))

# shallow-water glow around coasts
glow = Image.new('L', (S, S), 0)
g = ImageDraw.Draw(glow)
for outer, pts in rings:
    if outer and len(pts) > 2:
        g.polygon(pts, fill=255)
glow = glow.filter(ImageFilter.MaxFilter(31)).filter(ImageFilter.GaussianBlur(28))
img = Image.composite(Image.new('RGB', (S, S), (130, 205, 232)), img, glow.point(lambda v: int(v * 0.75)))

# land with a soft drop shadow
mask = Image.new('L', (S, S), 0)
m = ImageDraw.Draw(mask)
for outer, pts in rings:
    if len(pts) > 2:
        m.polygon(pts, fill=255 if outer else 0)
shadow = mask.filter(ImageFilter.GaussianBlur(10))
img = Image.composite(Image.new('RGB', (S, S), (18, 52, 96)), img, shadow.transform((S, S), Image.AFFINE, (1, 0, -10, 0, 1, -14)).point(lambda v: int(v * 0.5)))
landc = Image.new('RGB', (S, S))
ld = ImageDraw.Draw(landc)
ltop, lbot = (232, 240, 228), (110, 186, 112)
for yy in range(S):
    t = min(1, max(0, (yy / S - 0.05) / 0.75))
    ld.line([(0, yy), (S, yy)], fill=tuple(round(ltop[i] + (lbot[i] - ltop[i]) * t) for i in range(3)))
img.paste(landc, (0, 0), mask)

# the pin
d = ImageDraw.Draw(img)
px, py = to_px(*proj(92, 40))
hy, r = py - 560, 230
d.ellipse([px - 110, py - 30, px + 110, py + 30], fill=(20, 40, 70))
d.rounded_rectangle([px - 22, hy, px + 22, py], radius=22, fill=(30, 42, 72))
d.ellipse([px - r + 14, hy - r + 24, px + r + 14, hy + r + 24], fill=(150, 104, 20))
d.ellipse([px - r, hy - r, px + r, hy + r], fill=(255, 201, 60))
d.ellipse([px - 140, hy - 160, px - 30, hy - 66], fill=(255, 236, 170))

for size, name in [(180, 'icon-180.png'), (192, 'icon-192.png'), (512, 'icon-512.png')]:
    img.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, name), optimize=True)
    print(name)
