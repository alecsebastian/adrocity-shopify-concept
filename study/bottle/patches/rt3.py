# Real-time round 3: matched inner wall / sauce smoothing, thin walls, one broad highlight, matte puree.


def patch(p, pairs):
    s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert a in s, (p, a[:70])
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)


patch('src/client/gl/bottle/geometry.ts', [
    ("const WALL_BODY = 8;", "const WALL_BODY = 4.5;"),
    ("const WALL_NECK = 7;", "const WALL_NECK = 4;"),
    # inner wall goes through the same smoothing as the outer and the sauce, so they never cross
    ("  for (const [row, r] of OUTER.slice(4, -3).reverse()) inner.push(new Vector2(R(Math.max(1, r - wallAt(row))), Y(row)));",
     "  const innerWall = OUTER.slice(4, -3).map(([row, r]) => new Vector2(R(Math.max(1, r - wallAt(row))), Y(row)));\n"
     "  inner.push(...smoothProfile(innerWall, 3).reverse());"),
    ("  const gap = R(0.4);", "  const gap = R(1.2);"),
    ("  const sauce = new LatheGeometry([body[0], body[1], ...smoothProfile(body.slice(1, -3), 2).slice(1), ...body.slice(-3)], Math.max(40, segments / 2));",
     "  const sauce = new LatheGeometry([body[0], body[1], ...smoothProfile(body.slice(2, -3), 3), ...body.slice(-3)], Math.max(48, segments / 2));"),
])

patch('src/client/gl/bottle/bottle.ts', [
    ("envMapIntensity: side === BackSide ? 0.2 : 0.45,", "envMapIntensity: side === BackSide ? 0.15 : 0.3,"),
    # one broad, soft-edged key highlight on the left; a faint hairline on the right
    ("float d1 = (nv.x + 0.42) / 0.16;", "float d1 = abs(nv.x + 0.4);"),
    ("float s1 = exp(-d1 * d1) * 0.55;", "float s1 = (1.0 - smoothstep(0.06, 0.14, d1)) * 0.9;"),
    ("float s2 = exp(-d2 * d2) * 0.3;", "float s2 = exp(-d2 * d2) * 0.22;"),
    ("(s1 + s2) * vy * ${side === BackSide ? '0.05' : '0.42'};", "(s1 + s2) * vy * ${side === BackSide ? '0.04' : '0.55'};"),
    # puree is matte: no hot spots from the key light
    ("      roughness: 0.34,\n      metalness: 0,\n      envMapIntensity: 0.4,", "      roughness: 0.62,\n      metalness: 0,\n      envMapIntensity: 0.25,"),
])

patch('src/client/gl/thermal.ts', [
    # more, slightly larger flakes; warmer flake colour
    ("float fr = 0.07 + 0.2 * irHash3(ci) * irHash3(ci + 5.5);", "float fr = 0.09 + 0.24 * irHash3(ci) * irHash3(ci + 5.5);"),
    ("float flake = step(0.5, irHash3(ci + 17.0))", "float flake = step(0.38, irHash3(ci + 17.0))"),
    ("vec3 flakeCol = mix(base * 2.4, vec3(0.58, 0.093, 0.014), 0.75);", "vec3 flakeCol = mix(base * 2.4, vec3(0.62, 0.15, 0.03), 0.8);"),
])

s = open('src/data/products.ts', encoding='utf-8').read()
i = s.index("slug: 'red-shift'")
seg = s[i:i + 1000]
seg2 = seg.replace("sauce: '#6A170A',", "sauce: '#701B08',")
assert seg2 != seg
s = s[:i] + seg2 + s[i + 1000:]
open('src/data/products.ts', 'w', encoding='utf-8').write(s)
print('rt3 patched')
