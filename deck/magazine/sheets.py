# Листы для просмотра: out/p*.png -> развороты и общий обзор номера.
import glob, os, sys
from PIL import Image, ImageDraw
o = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out') + '/'
n = len(glob.glob(o + 'p*.png'))
P = [Image.open(o + f'p{i}.png').convert('RGB') for i in range(1, n + 1)]
w, h = P[0].size
def spread(a, b):
    s = Image.new('RGB', (w * 2, h), 'white')
    if a: s.paste(a, (0, 0))
    if b: s.paste(b, (w, 0))
    ImageDraw.Draw(s).line([(w, 0), (w, h)], fill=(200, 200, 196), width=2)
    return s
sp = [(None, P[0])] + [(P[i], P[i + 1]) for i in range(1, n - 1, 2)] + ([(P[-1], None)] if n % 2 == 0 else [])
for k, (a, b) in enumerate(sp):
    spread(a, b).save(o + f'razvorot-{k:02d}.jpg', quality=88)
cols = 3; g = 70; rows = (len(sp) + cols - 1) // cols
S = Image.new('RGB', (cols * (2 * w + g) + g, rows * (h + g) + g), '#8f8f8b')
for k, (a, b) in enumerate(sp):
    x = g + (k % cols) * (2 * w + g); y = g + (k // cols) * (h + g)
    if a: S.paste(a, (x, y))
    if b: S.paste(b, (x + w, y))
S.thumbnail((3200, 3200)); S.save(o + 'obzor.jpg', quality=86)
print(n, 'pages', len(sp), 'spreads', S.size)
