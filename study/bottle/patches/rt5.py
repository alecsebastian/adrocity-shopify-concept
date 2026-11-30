# Real-time round 5: quieter glass edges, darker sauce + wax, broader front drips.


def patch(p, pairs):
    s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert a in s, (p, a[:70])
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)


patch('src/client/gl/env.ts', [
    # rim strips were reading as white bars on every glass edge; the master's edges stay dark
    ("panel(0.5, 7, [9, 9, 9.4], [-3.2, 1, -3.4]);", "panel(0.5, 7, [2.6, 2.6, 2.7], [-3.2, 1, -3.4]);"),
    ("panel(0.5, 7, [8, 8, 8.4], [3.3, 1, -3.2]);", "panel(0.5, 7, [2.2, 2.2, 2.3], [3.3, 1, -3.2]);"),
    ("panel(0.3, 5, [7, 7, 7.2], [3.6, 1.0, 2.6]);", "panel(0.3, 5, [4, 4, 4.1], [3.6, 1.0, 2.6]);"),
])

patch('src/client/gl/bottle/bottle.ts', [
    # fresnel still darkens the edge, but grazing reflections are held back
    ("        float a = clamp(", "        spec *= mix(1.0, 0.45, fres);\n        float a = clamp("),
])

s = open('src/data/products.ts', encoding='utf-8').read()
i = s.index("slug: 'red-shift'")
seg = s[i:i + 1000]
seg2 = seg.replace("sauce: '#701B08',", "sauce: '#5C1506',").replace("wax: '#9E3D27',", "wax: '#963824',")
assert seg2 != seg
s = s[:i] + seg2 + s[i + 1000:]
open('src/data/products.ts', 'w', encoding='utf-8').write(s)

patch('src/client/gl/bottle/geometry.ts', [
    ("  { deg: -12, end: 284, w: 10, bulb: 14 },\n  { deg: 30, end: 300, w: 10.5, bulb: 15 },",
     "  { deg: -12, end: 288, w: 13, bulb: 15 },\n  { deg: 30, end: 304, w: 13.5, bulb: 16 },"),
    # gentler fillet so short drips read as rounded runs, not spikes
    ("let w = w0 * (1 - 0.18 * t) * (1 + 0.55 * Math.max(0, 1 - t / 0.18) ** 2);", "let w = w0 * (1 - 0.12 * t) * (1 + 0.3 * Math.max(0, 1 - t / 0.25) ** 2);"),
])
print('rt5 patched')
