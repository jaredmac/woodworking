// Lists exported declarations in src/ that lack a JSDoc block immediately above them.
// Usage: node scripts/check-jsdoc.mjs   (exits 1 if any are missing)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = process.cwd();
const DECL = /^export\s+(default\s+)?(async\s+)?(function|interface|type|const|let|class|enum|abstract\s+class)\s+([A-Za-z0-9_$]+)/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__') out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

const missing = [];
for (const file of walk(join(root, 'src'))) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = line.match(DECL);
    if (!m) return;
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === '') j--;
    const prev = j >= 0 ? lines[j].trim() : '';
    if (!prev.endsWith('*/')) {
      missing.push(`${relative(root, file).split(sep).join('/')}:${i + 1}  ${m[3]} ${m[4]}`);
    }
  });
}

if (missing.length) {
  console.log(`${missing.length} exported declaration(s) missing JSDoc:\n`);
  console.log(missing.join('\n'));
  process.exitCode = 1;
} else {
  console.log('All exported declarations have JSDoc comments.');
}
