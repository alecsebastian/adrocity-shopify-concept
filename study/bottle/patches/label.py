p = 'src/client/gl/bottle/label.ts'
s = open(p, encoding='utf-8').read()
new = open('study/bottle/patches/label-fns.txt', encoding='utf-8').read()
a = s.index('function paintLabel(')
b = s.index('function toTexture(')
s = s[:a] + new + s[b:]
pairs = [
    ("import { mulberry32, heatSignatureCanvas } from '../../signature';", "import { mulberry32, makeField } from '../../signature';"),
    ("const PAPER = '#F2EBDD';", "const PAPER = '#E2DBCA';"),
    ("const INK = '#17120F';", "const INK = '#2A1A14';"),
    # label aspect = arc length / height for the measured bottle (300 degree wrap)
    ("const H = Math.round(width / 1.7);", "const H = Math.round(width / 1.83);"),
    # band aspect = circumference / height, at full width so the reading stays crisp
    ("const bw = Math.round(width / 2);\n  const bh = Math.round(bw / 6.9);", "const bw = width;\n  const bh = Math.round(bw / 14.3);"),
]
for a_, b_ in pairs:
    assert a_ in s, a_[:60]
    s = s.replace(a_, b_)
open(p, 'w', encoding='utf-8').write(s)
print('label patched')
