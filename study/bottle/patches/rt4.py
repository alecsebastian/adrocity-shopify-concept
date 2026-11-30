# Real-time round 4: fix the folded inner profile (inner wall + sauce started below the thick base).


def patch(p, pairs):
    s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert a in s, (p, a[:70])
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)


patch('src/client/gl/bottle/geometry.ts', [
    # extra points on the straight body so Catmull-Rom cannot bulge between 1146 and 700
    ("  [700, 137], [690, 136.6],", "  [1120, 137], [1040, 137], [940, 137], [840, 137], [760, 137], [720, 137],\n  [700, 137], [690, 136.6],"),
    # inner wall: only above the thick glass floor
    ("  const innerWall = OUTER.slice(4, -3).map(([row, r]) => new Vector2(R(Math.max(1, r - wallAt(row))), Y(row)));",
     "  const floorRow = BASE_ROW - BASE_THICK;\n"
     "  const innerWall = OUTER.slice(4, -3)\n"
     "    .filter(([row]) => row < floorRow - 8)\n"
     "    .map(([row, r]) => new Vector2(R(Math.max(1, r - wallAt(row))), Y(row)));"),
    # sauce: same rule
    ("  for (const [row, r] of OUTER.slice(4, -3)) {\n    if (row < 322) continue;",
     "  for (const [row, r] of OUTER.slice(4, -3)) {\n    if (row < 322 || row >= BASE_ROW - BASE_THICK - 8) continue;"),
])
print('rt4 patched')
