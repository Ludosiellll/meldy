"""python3 tools/boxes.py <pdf>: mark the 3 mm bleed in the print-shop PDF (TrimBox inside the page, BleedBox = page)."""
import sys
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

path = sys.argv[1]
b = 3 / 25.4 * 72
r = PdfReader(path)
w = PdfWriter()
for page in r.pages:
    x0, y0, x1, y1 = (float(v) for v in page.mediabox)
    page.bleedbox = RectangleObject([x0, y0, x1, y1])
    page.trimbox = RectangleObject([x0 + b, y0 + b, x1 - b, y1 - b])
    w.add_page(page)
w.add_metadata({'/Title': 'Meldy booklet, A4 tri-fold, 3 mm bleed'})
with open(path, 'wb') as f:
    w.write(f)
