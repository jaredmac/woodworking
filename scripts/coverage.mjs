// Line + function coverage for src/ using raw V8 coverage mapped back through esbuild source maps.
// (Node 20's --experimental-test-coverage crashes on bundled output, so we do the mapping ourselves.)
//
// Usage: npm run test:coverage
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, basename, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SourceMapConsumer } from 'source-map-js';

const root = process.cwd();
const testDir = 'src/__tests__';
const entryPoints = readdirSync(testDir).filter(f => f.endsWith('.test.ts')).map(f => join(testDir, f));
const tempDir = mkdtempSync(join(root, '.test-build-'));
const covDir = join(tempDir, 'v8');

const toRel = p => relative(root, p).split(sep).join('/');

/** Lists every .ts/.tsx file under src/ so never-loaded files show up as 0%. */
function listSourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__') out.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(toRel(full));
    }
  }
  return out;
}

try {
  await build({
    entryPoints,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outdir: tempDir,
    outExtension: { '.js': '.mjs' },
    sourcemap: 'external',
    sourcesContent: false,
    treeShaking: false, // keep unused exports in the bundle so untested code counts as uncovered
    logLevel: 'silent'
  });

  const outputs = entryPoints.map(e => join(tempDir, basename(e).replace(/\.ts$/, '.mjs')));
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=dot', ...outputs], {
    stdio: 'inherit',
    env: { ...process.env, NODE_V8_COVERAGE: covDir }
  });
  if (run.status !== 0) {
    console.error('\nTests failed; coverage not reported.');
    process.exitCode = run.status ?? 1;
  } else {
    // file -> Map(line -> covered boolean); file -> { total, covered } functions
    const lines = new Map();
    const funcs = new Map();
    const funcHits = new Map();

    const markLine = (file, line, covered) => {
      if (!lines.has(file)) lines.set(file, new Map());
      const m = lines.get(file);
      m.set(line, (m.get(line) || false) || covered);
    };

    for (const covFile of readdirSync(covDir)) {
      const { result } = JSON.parse(readFileSync(join(covDir, covFile), 'utf8'));
      for (const script of result) {
        if (!script.url.startsWith('file:')) continue;
        const bundlePath = fileURLToPath(script.url);
        if (!bundlePath.startsWith(tempDir) || !bundlePath.endsWith('.mjs')) continue;

        const code = readFileSync(bundlePath, 'utf8');
        const map = new SourceMapConsumer(JSON.parse(readFileSync(bundlePath + '.map', 'utf8')));

        // Paint per-character execution counts (V8 lists outer ranges before nested ones).
        const counts = new Int32Array(code.length).fill(-1);
        for (const fn of script.functions) {
          for (const r of fn.ranges) counts.fill(r.count, r.startOffset, Math.min(r.endOffset, code.length));
        }

        const lineStarts = [0];
        for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) lineStarts.push(i + 1);

        const srcOf = s => toRel(resolve(join(tempDir, s)));
        const isProjectSrc = rel => rel.startsWith('src/') && !rel.startsWith('src/__tests__/');

        map.eachMapping(m => {
          if (!m.source || m.originalLine == null) return;
          const rel = srcOf(m.source);
          if (!isProjectSrc(rel)) return;
          const offset = lineStarts[m.generatedLine - 1] + m.generatedColumn;
          markLine(rel, m.originalLine, counts[offset] > 0);
        });

        // Function coverage: map each function's start back to its source.
        for (const fn of script.functions) {
          const start = fn.ranges[0].startOffset;
          let lo = 0, hi = lineStarts.length - 1;
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= start) lo = mid; else hi = mid - 1; }
          const pos = map.originalPositionFor({ line: lo + 1, column: start - lineStarts[lo], bias: SourceMapConsumer.LEAST_UPPER_BOUND });
          if (!pos.source || !fn.functionName) continue;
          const rel = srcOf(pos.source);
          if (!isProjectSrc(rel)) continue;
          const key = `${rel}:${pos.line}:${fn.functionName}`;
          funcHits.set(key, (funcHits.get(key) || false) || fn.ranges[0].count > 0);
        }
      }
    }

    // Aggregate function coverage per file (a function counts as covered if hit in any bundle)
    for (const [key, hit] of funcHits) {
      const rel = key.slice(0, key.indexOf(':'));
      if (!funcs.has(rel)) funcs.set(rel, { total: 0, covered: 0 });
      const f = funcs.get(rel);
      f.total++;
      if (hit) f.covered++;
    }

    const allFiles = listSourceFiles(join(root, 'src'));
    const rows = allFiles.map(file => {
      const m = lines.get(file);
      const total = m ? m.size : null;
      const covered = m ? [...m.values()].filter(Boolean).length : 0;
      const fn = funcs.get(file);
      return { file, total, covered, fn };
    });

    const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1).padStart(5) + '%' : '   — ');
    const group = f => f.split('/').slice(0, f.split('/').length > 2 ? 2 : 1).join('/');

    console.log('\nCoverage (executable lines mapped from V8 → TypeScript source)\n');
    console.log('File'.padEnd(46) + 'Lines'.padStart(8) + 'Line %'.padStart(9) + 'Funcs %'.padStart(10));
    console.log('-'.repeat(73));
    let gT = 0, gC = 0;
    const groups = new Map();
    for (const r of rows.sort((a, b) => a.file.localeCompare(b.file))) {
      const loaded = r.total !== null;
      console.log(
        r.file.padEnd(46) +
        (loaded ? `${r.covered}/${r.total}` : 'not loaded').padStart(8) +
        (loaded ? pct(r.covered, r.total) : '   0.0%').padStart(9) +
        (r.fn ? pct(r.fn.covered, r.fn.total) : '').padStart(10)
      );
      if (loaded) { gT += r.total; gC += r.covered; }
      const g = group(r.file);
      if (!groups.has(g)) groups.set(g, { t: 0, c: 0, unloaded: 0 });
      const gg = groups.get(g);
      if (loaded) { gg.t += r.total; gg.c += r.covered; } else gg.unloaded++;
    }
    console.log('-'.repeat(73));
    console.log('All files loaded by tests'.padEnd(46) + `${gC}/${gT}`.padStart(8) + pct(gC, gT).padStart(9));
    console.log('\nBy folder (loaded files only):');
    for (const [g, v] of groups) {
      console.log(`  ${g.padEnd(20)} ${pct(v.c, v.t)}${v.unloaded ? `   (+${v.unloaded} file(s) never loaded)` : ''}`);
    }
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
