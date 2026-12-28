import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function toSafeSpecId(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'custom_piece'
  );
}

function regenerateSpecsIndex(specsDir: string, examples: Array<{ specId: string }>) {
  const uniqueIds = Array.from(new Set(examples.map((e) => e.specId)));
  const imports = uniqueIds
    .map((id, i) => `import spec_${i} from './${id}.json';`)
    .join('\n');
  const mapEntries = uniqueIds
    .map((id, i) => `  '${id}': spec_${i} as unknown as FurnitureSpec,`)
    .join('\n');

  const content = `${imports}
import examplesList from './examples.json';
import { FurnitureSpec } from '../types/furniture';

/** Map of built-in starter furniture specifications keyed by template id. */
export const BUILTIN_SPECS: Record<string, FurnitureSpec> = {
${mapEntries}
};

/** Ordered list of built-in starter templates shown in the UI. */
export const SPEC_LIST = examplesList.map((item) => ({
  id: item.specId,
  name: item.title,
}));
`;
  fs.writeFileSync(path.join(specsDir, 'index.ts'), content, 'utf-8');
}

function readJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: any) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Dev-only Vite plugin allowing the author on localhost to update existing Examples
 * or promote a saved custom piece into src/specs/ as a permanent Example.
 */
function saveExamplePlugin(): Plugin {
  return {
    name: 'save-example-spec',
    configureServer(server) {
      server.middlewares.use('/__dev/save-example', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { specId, spec, species, openGroupKeys, isExploded } = await readJsonBody(req);
          if (typeof specId !== 'string' || !/^[a-z0-9_]+$/.test(specId)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Invalid example id: ${specId}` }));
            return;
          }
          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const targetPath = path.join(specsDir, `${specId}.json`);
          if (!fs.existsSync(targetPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Example file not found: ${specId}.json` }));
            return;
          }
          if (!spec || !Array.isArray(spec.parts) || spec.parts.length === 0) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid spec payload.' }));
            return;
          }
          const { sourceScript: _drop, ...cleanSpec } = spec;
          fs.writeFileSync(targetPath, JSON.stringify(cleanSpec, null, 2) + '\n', 'utf-8');

          const cleanSpecies = typeof species === 'string' ? species.trim() : '';
          const cleanOpenGroupKeys = Array.isArray(openGroupKeys)
            ? openGroupKeys.filter((k: any): k is string => typeof k === 'string' && k.length > 0)
            : null;
          const hasExplodedUpdate = typeof isExploded === 'boolean';
          if (cleanSpecies || cleanOpenGroupKeys !== null || hasExplodedUpdate) {
            const examplesPath = path.join(specsDir, 'examples.json');
            if (fs.existsSync(examplesPath)) {
              const manifest = JSON.parse(fs.readFileSync(examplesPath, 'utf-8'));
              const entry = Array.isArray(manifest) ? manifest.find((e: any) => e.specId === specId) : null;
              if (entry) {
                if (cleanSpecies) entry.defaultSpecies = cleanSpecies;
                if (cleanOpenGroupKeys !== null) {
                  if (cleanOpenGroupKeys.length > 0) entry.openGroupKeys = cleanOpenGroupKeys;
                  else delete entry.openGroupKeys;
                }
                if (hasExplodedUpdate) {
                  if (isExploded) entry.isExploded = true;
                  else delete entry.isExploded;
                }
                fs.writeFileSync(examplesPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
              }
            }
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, path: `src/specs/${specId}.json` }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to save example spec' }));
        }
      });

      server.middlewares.use('/__dev/rename-example', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { specId, title } = await readJsonBody(req);
          if (typeof specId !== 'string' || !/^[a-z0-9_]+$/.test(specId)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Invalid example id: ${specId}` }));
            return;
          }
          const cleanTitle = typeof title === 'string' ? title.trim() : '';
          if (!cleanTitle) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Title cannot be empty.' }));
            return;
          }
          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const examplesPath = path.join(specsDir, 'examples.json');
          if (!fs.existsSync(examplesPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'examples.json not found' }));
            return;
          }
          const manifest = JSON.parse(fs.readFileSync(examplesPath, 'utf-8'));
          const entry = Array.isArray(manifest) ? manifest.find((e: any) => e.specId === specId) : null;
          if (!entry) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Example not found: ${specId}` }));
            return;
          }
          entry.title = cleanTitle;
          fs.writeFileSync(examplesPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');

          const specPath = path.join(specsDir, `${specId}.json`);
          if (fs.existsSync(specPath)) {
            const specJson = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
            specJson.name = cleanTitle;
            fs.writeFileSync(specPath, JSON.stringify(specJson, null, 2) + '\n', 'utf-8');
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, specId, title: cleanTitle }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to rename example' }));
        }
      });

      server.middlewares.use('/__dev/update-example-subtitle', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { specId, subtitle } = await readJsonBody(req);
          if (typeof specId !== 'string' || !/^[a-z0-9_]+$/.test(specId)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Invalid example id: ${specId}` }));
            return;
          }
          const cleanSubtitle = typeof subtitle === 'string' ? subtitle.trim() : '';
          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const examplesPath = path.join(specsDir, 'examples.json');
          if (!fs.existsSync(examplesPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'examples.json not found' }));
            return;
          }
          const manifest = JSON.parse(fs.readFileSync(examplesPath, 'utf-8'));
          const entry = Array.isArray(manifest) ? manifest.find((e: any) => e.specId === specId) : null;
          if (!entry) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Example not found: ${specId}` }));
            return;
          }
          if (cleanSubtitle) {
            entry.subtitle = cleanSubtitle;
          } else {
            delete entry.subtitle;
          }
          fs.writeFileSync(examplesPath, JSON.stringify(manifest, null, 2) + '\n', 'utf-8');

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, specId, subtitle: cleanSubtitle }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to update example subtitle' }));
        }
      });

      server.middlewares.use('/__dev/promote-example', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { title, category, defaultSpecies, spec, openGroupKeys, isExploded } = await readJsonBody(req);
          if (!spec || !Array.isArray(spec.parts) || spec.parts.length === 0) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid spec payload.' }));
            return;
          }

          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const examplesPath = path.join(specsDir, 'examples.json');
          const examples = JSON.parse(fs.readFileSync(examplesPath, 'utf-8')) as Array<{
            id: string;
            specId: string;
            title: string;
            category: string;
            defaultSpecies: string;
            openGroupKeys?: string[];
            isExploded?: boolean;
          }>;

          const cleanTitle = (typeof title === 'string' && title.trim()) || spec.name || 'Custom Piece';
          const baseId = toSafeSpecId(cleanTitle);
          let specId = baseId;
          let n = 2;
          while (fs.existsSync(path.join(specsDir, `${specId}.json`)) || examples.some(e => e.specId === specId)) {
            specId = `${baseId}_${n++}`;
          }

          const { sourceScript: _drop, ...cleanSpec } = spec;
          cleanSpec.name = cleanTitle;
          fs.writeFileSync(path.join(specsDir, `${specId}.json`), JSON.stringify(cleanSpec, null, 2) + '\n', 'utf-8');

          const cleanOpenKeys = Array.isArray(openGroupKeys)
            ? openGroupKeys.filter((k: any): k is string => typeof k === 'string' && k.length > 0)
            : [];
          examples.push({
            id: specId.replace(/_/g, '-'),
            specId,
            title: cleanTitle,
            category: (typeof category === 'string' && category.trim()) || 'Custom',
            defaultSpecies: (typeof defaultSpecies === 'string' && defaultSpecies.trim()) || 'white_oak',
            ...(cleanOpenKeys.length > 0 ? { openGroupKeys: cleanOpenKeys } : {}),
            ...(isExploded === true ? { isExploded: true } : {})
          });
          fs.writeFileSync(examplesPath, JSON.stringify(examples, null, 2) + '\n', 'utf-8');
          regenerateSpecsIndex(specsDir, examples);

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, specId }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to promote example' }));
        }
      });

      server.middlewares.use('/__dev/delete-example', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { specId } = await readJsonBody(req);
          if (typeof specId !== 'string' || !/^[a-z0-9_]+$/.test(specId)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Invalid example id: ${specId}` }));
            return;
          }

          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const examplesPath = path.join(specsDir, 'examples.json');
          if (!fs.existsSync(examplesPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'examples.json not found' }));
            return;
          }

          const manifest = JSON.parse(fs.readFileSync(examplesPath, 'utf-8'));
          if (!Array.isArray(manifest) || !manifest.some((e: any) => e.specId === specId)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Example not found: ${specId}` }));
            return;
          }

          const nextManifest = manifest.filter((e: any) => e.specId !== specId);
          fs.writeFileSync(examplesPath, JSON.stringify(nextManifest, null, 2) + '\n', 'utf-8');

          const specPath = path.join(specsDir, `${specId}.json`);
          if (fs.existsSync(specPath)) {
            fs.unlinkSync(specPath);
          }

          regenerateSpecsIndex(specsDir, nextManifest);

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, specId }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to delete example' }));
        }
      });

      server.middlewares.use('/__dev/reorder-examples', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const { specIds } = await readJsonBody(req);
          if (!Array.isArray(specIds) || specIds.some((id: any) => typeof id !== 'string' || !/^[a-z0-9_]+$/.test(id))) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid specIds array' }));
            return;
          }

          const specsDir = path.resolve(process.cwd(), 'src', 'specs');
          const examplesPath = path.join(specsDir, 'examples.json');
          if (!fs.existsSync(examplesPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'examples.json not found' }));
            return;
          }

          const manifest = JSON.parse(fs.readFileSync(examplesPath, 'utf-8'));
          if (!Array.isArray(manifest)) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Invalid examples.json manifest' }));
            return;
          }

          const byId = new Map<string, any>(manifest.map((item: any) => [item.specId, item]));
          const nextManifest: any[] = [];
          for (const id of specIds) {
            const entry = byId.get(id);
            if (entry) {
              nextManifest.push(entry);
              byId.delete(id);
            }
          }
          for (const remaining of byId.values()) {
            nextManifest.push(remaining);
          }

          fs.writeFileSync(examplesPath, JSON.stringify(nextManifest, null, 2) + '\n', 'utf-8');
          regenerateSpecsIndex(specsDir, nextManifest);

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        } catch (err: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err?.message || 'Failed to reorder examples' }));
        }
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const geminiKey = env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
  const studioProxyUrl = env.VITE_STUDIO_PROXY_URL || process.env.VITE_STUDIO_PROXY_URL || '';

  let gitSha = (process.env.GITHUB_SHA || '').slice(0, 7);
  if (!gitSha) {
    try {
      gitSha = execSync('git rev-parse --short HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch (_) {
      gitSha = 'dev';
    }
  }
  let pkgVersion = '0.1.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8'));
    if (pkg?.version) pkgVersion = pkg.version;
  } catch (_) {}
  const buildDate = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const appVersion = `v${pkgVersion} (${gitSha}) · ${buildDate}`;

  return {
    base: mode === 'production' ? '/woodworking/' : '/',
    plugins: [react(), saveExamplePlugin()],
    define: {
      '__GEMINI_API_KEY__': JSON.stringify(geminiKey),
      '__STUDIO_PROXY_URL__': JSON.stringify(studioProxyUrl),
      '__APP_VERSION__': JSON.stringify(appVersion),
    },
    server: {
      port: 5173,
      host: true
    }
  };
});
