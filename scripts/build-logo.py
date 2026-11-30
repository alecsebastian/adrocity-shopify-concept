"""Builds the Ironbow wordmark and mark as pure SVG paths.

Instances Kalnia (SIL OFL) at a fixed weight/width with fontTools, draws each
glyph with an SVG pen, and swaps the first "O" for the isotherm mark: the O glyph
repeated at shrinking scales around its own centre, finishing in a solid hotspot.

Usage: python scripts/build-logo.py <Kalnia-VF.ttf> <outDir>
"""
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

src, out = sys.argv[1], sys.argv[2]
import os
WGHT, WDTH = int(os.environ.get("WGHT", 560)), int(os.environ.get("WDTH", 112))
STEM, HAIR = float(os.environ.get("STEM", 0.11)), float(os.environ.get("HAIR", 0.03))

font = instantiateVariableFont(TTFont(src), {"wght": WGHT, "wdth": WDTH})
gs = font.getGlyphSet()
cmap = font.getBestCmap()
upm = font["head"].unitsPerEm
asc = font["hhea"].ascent


def glyph_name(ch):
    return cmap[ord(ch)]


def bounds(name):
    bp = BoundsPen(gs)
    gs[name].draw(bp)
    return bp.bounds


def draw(name, transform):
    sp = SVGPathPen(gs)
    tp = TransformPen(sp, transform)
    gs[name].draw(tp)
    return sp.getCommands()


def ell(cx, cy, a, b):
    return (f"M{cx - a:.1f} {cy:.1f}A{a:.1f} {b:.1f} 0 1 0 {cx + a:.1f} {cy:.1f}"
            f"A{a:.1f} {b:.1f} 0 1 0 {cx - a:.1f} {cy:.1f}Z")


def rings(cx, cy, A, B):
    """Isotherm O: 4 nested rings with didone contrast + hotspot.
    Sides thick, top/bottom hairline, every ring a step hotter (smaller)."""
    out = []
    n = int(os.environ.get("RINGS", 4))
    for i in range(n):
        k = 1 - i / n * (0.86 if n > 2 else 0.62)
        a, b = A * k, B * k
        tx = A * STEM * (1 - i * 0.12)
        ty = B * HAIR
        out.append(ell(cx, cy, a, b))
        out.append(ell(cx, cy, a - tx, b - ty))
    r = A * (0.075 if n > 2 else 0.12)
    out.append(ell(cx, cy, r, r * B / A * 1.25))
    return " ".join(out)


# Wide tracking reads as a label wordmark, tightened per pair by eye.
TEXT = "IRONBOW"
TRACK = 0.075 * upm
KERN = {("R", "O"): -0.02 * upm, ("O", "W"): -0.03 * upm, ("B", "O"): -0.01 * upm}
RING_SCALES = [1.0, 0.74, 0.5, 0.28]

paths = []
x = 0.0
cap_top = asc  # flip y: svg y = asc - fontY
o_count = 0
for i, ch in enumerate(TEXT):
    name = glyph_name(ch)
    adv = gs[name].width
    if ch == "O" and o_count == 0:
        o_count += 1
        (x0, y0, x1, y1) = bounds(name)
        cx = x + (x0 + x1) / 2
        cy = (y0 + y1) / 2
        paths.append(rings(cx, cap_top - cy, (x1 - x0) / 2, (y1 - y0) / 2))
    else:
        if ch == "O":
            o_count += 1
        paths.append(draw(name, (1, 0, 0, -1, x, cap_top)))
    x += adv + TRACK
    if i + 1 < len(TEXT):
        x += KERN.get((ch, TEXT[i + 1]), 0)
x -= TRACK

# vertical bounds from cap height
cap = font["OS/2"].sCapHeight
top = cap_top - cap
pad = 0
w = x
h = cap
d = " ".join(paths)
svg = (
    f'<svg fill-rule="evenodd" xmlns="http://www.w3.org/2000/svg" viewBox="0 {top:.0f} {w:.0f} {h:.0f}" '
    f'role="img" aria-label="Ironbow"><path fill="currentColor" fill-rule="evenodd" d="{d}"/></svg>\n'
)
open(f"{out}/ironbow-wordmark{os.environ.get('SUF','')}.svg", "w").write(svg)

# standalone mark: rings only, square viewBox
name = glyph_name("O")
(x0, y0, x1, y1) = bounds(name)
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
size = max(x1 - x0, y1 - y0) * 1.08
mp = [rings(size / 2, size / 2, (x1 - x0) / 2, (y1 - y0) / 2)]
mark = (
    f'<svg fill-rule="evenodd" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size:.0f} {size:.0f}" role="img" '
    f'aria-label="Ironbow mark"><path fill="currentColor" fill-rule="evenodd" d="{" ".join(mp)}"/></svg>\n'
)
open(f"{out}/ironbow-mark{os.environ.get('SUF','')}.svg", "w").write(mark)
print("ok", w, h, top)
