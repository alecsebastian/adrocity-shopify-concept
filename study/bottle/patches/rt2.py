# Real-time round 2: softer glass, darker sauce + wax, fuller drips, thicker clear base.
import re


def patch(p, pairs):
    s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert a in s, (p, a[:70])
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)


patch('src/client/gl/bottle/bottle.ts', [
    ("envMapIntensity: side === BackSide ? 0.35 : 0.8,", "envMapIntensity: side === BackSide ? 0.2 : 0.45,"),
    ("const edge = side === BackSide ? 0.25 : 0.55;", "const edge = side === BackSide ? 0.2 : 0.32;"),
    # one broad soft key highlight on the left, a faint thin one on the right (as in the master)
    ("float d1 = (nv.x + 0.46) / 0.05;", "float d1 = (nv.x + 0.42) / 0.16;"),
    ("float d2 = (nv.x - 0.66) / 0.028;", "float d2 = (nv.x - 0.7) / 0.035;"),
    ("float s1 = exp(-d1 * d1);", "float s1 = exp(-d1 * d1) * 0.55;"),
    ("float s2 = exp(-d2 * d2) * 0.55;", "float s2 = exp(-d2 * d2) * 0.3;"),
    ("(s1 + s2) * vy * ${side === BackSide ? '0.08' : '0.7'};", "(s1 + s2) * vy * ${side === BackSide ? '0.05' : '0.42'};"),
    ("gl_FragColor = vec4(tint + spec * ${side === BackSide ? '0.6' : '1.0'}, a);", "gl_FragColor = vec4(tint + spec * ${side === BackSide ? '0.45' : '0.7'}, a);"),
    # wax: satin, less self-glow
    ("waxMat.emissive = waxColour.clone().multiplyScalar(sauce.level === 5 ? 0.03 : 0.05);", "waxMat.emissive = waxColour.clone().multiplyScalar(sauce.level === 5 ? 0.02 : 0.025);"),
    ("envMapIntensity: 0.75,", "envMapIntensity: 0.55,"),
])

# calibrated against the master: rendered values were ~1.4x too bright
s = open('src/data/products.ts', encoding='utf-8').read()
i = s.index("slug: 'red-shift'")
seg = s[i:i + 1000]
seg2 = seg.replace("wax: '#B4492F',", "wax: '#9E3D27',").replace("sauce: '#8A1E0E',", "sauce: '#6A170A',")
assert seg2 != seg
s = s[:i] + seg2 + s[i + 1000:]
open('src/data/products.ts', 'w', encoding='utf-8').write(s)

patch('src/client/gl/bottle/geometry.ts', [
    ("const BASE_THICK = 58;", "const BASE_THICK = 74;"),
    ("  { deg: -62, end: 436, w: 8.5, bulb: 18.5 },\n  { deg: -15, end: 282, w: 8, bulb: 11.5 },\n  { deg: 33, end: 296, w: 8.5, bulb: 12.5 },",
     "  { deg: -62, end: 436, w: 11, bulb: 21 },\n  { deg: -12, end: 284, w: 10, bulb: 14 },\n  { deg: 30, end: 300, w: 10.5, bulb: 15 },"),
    ("{ deg: long, end: 360 + rnd() * 80, w: 8 + rnd() * 1.5, bulb: 15 + rnd() * 4 }", "{ deg: long, end: 360 + rnd() * 80, w: 10 + rnd() * 1.5, bulb: 18 + rnd() * 4 }"),
    ("w: 6.5 + rnd() * 2, bulb: 8.5 + rnd() * 4 });", "w: 8 + rnd() * 2.5, bulb: 11 + rnd() * 4 });"),
])

patch('src/client/gl/bottle/label.ts', [("const PAPER = '#E2DBCA';", "const PAPER = '#E3D9C2';")])
print('rt2 patched')
