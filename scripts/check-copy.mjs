// Copy rules: no em dashes (or en dashes) anywhere in source copy or built pages.
import fs from 'node:fs';
import path from 'node:path';
const roots = ['src', 'dist', 'CONCEPT.md', 'README.md', 'CASE_STUDY.md', 'CREDITS.md', 'PROGRESS.md'];
const bad = [];
const walk = (p) => {
  if (!fs.existsSync(p)) return;
  const st = fs.statSync(p);
  if (st.isDirectory()) return fs.readdirSync(p).forEach((f) => walk(path.join(p, f)));
  if (!/\.(astro|ts|md|html|css|json)$/.test(p)) return;
  fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
    if (/[\u2014\u2013]/.test(line)) bad.push(`${p}:${i + 1}: ${line.trim().slice(0, 100)}`);
  });
};
roots.forEach(walk);
if (bad.length) {
  console.log(`Found ${bad.length} dash(es):\n` + bad.join('\n'));
  process.exit(1);
}
console.log('Copy check passed: no em or en dashes.');
