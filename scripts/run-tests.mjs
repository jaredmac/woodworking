// Bundles every src/__tests__/*.test.ts file with esbuild and runs them with Node's built-in test runner.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';

const testDir = 'src/__tests__';
const entryPoints = readdirSync(testDir)
  .filter(f => f.endsWith('.test.ts'))
  .map(f => join(testDir, f));

// Bundle into a temp dir inside the project so bare imports (e.g. 'three') resolve from node_modules.
// (Kept outside node_modules itself, because Node's coverage reporter ignores node_modules.)
const tempDir = mkdtempSync(join(process.cwd(), '.test-build-'));

try {
  await build({
    entryPoints,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outdir: tempDir,
    outExtension: { '.js': '.mjs' },
    logLevel: 'silent'
  });

  const outputs = entryPoints.map(e => join(tempDir, basename(e).replace(/\.ts$/, '.mjs')));
  const result = spawnSync(process.execPath, ['--test', ...outputs], { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
