import { FurnitureSpec } from '../types/furniture';
import { evaluateWoodworkingScript, specToScript } from '../engine/dsl';

function clickDownloadLink(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  clickDownloadLink(url, filename);
  URL.revokeObjectURL(url);
}

/** Triggers a browser download of a canvas snapshot as a PNG image with the studio watermark. */
export function downloadCanvasPng(canvas: HTMLCanvasElement, modelName: string) {
  const slug = (modelName || 'woodworking-model').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';

  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');

  let dataUrl: string;
  if (ctx) {
    ctx.drawImage(canvas, 0, 0);
    const scale = Math.max(1, Math.min(2.2, canvas.width / 1200));
    const padX = Math.round(24 * scale);
    const padY = Math.round(28 * scale);

    ctx.save();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(0.5 * scale).toFixed(1)}px`;
    }

    ctx.font = `600 ${Math.round(13 * scale)}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(28, 25, 23, 0.85)';
    ctx.fillText('JARED MACDONALD WOODWORKING', padX, padY);

    ctx.font = `500 ${Math.round(10 * scale)}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(120, 113, 108, 0.9)';
    ctx.fillText('FURNITURE MODELING TOOL', padX, padY + Math.round(18 * scale));
    ctx.restore();

    dataUrl = out.toDataURL('image/png');
  } else {
    dataUrl = canvas.toDataURL('image/png');
  }

  clickDownloadLink(dataUrl, `${slug}-photo.png`);
}

/** Triggers a browser download of a {@link FurnitureSpec} as a formatted JSON file. */
export function downloadJsonFile(spec: FurnitureSpec, filename?: string) {
  const name = filename || `${spec.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-spec.json`;
  triggerDownload(JSON.stringify(spec, null, 2), name, 'application/json');
}

/** Triggers a browser download of a readable textual woodworking blueprint (.txt). */
export function downloadBlueprintFile(spec: FurnitureSpec, filename?: string) {
  const slug = (spec.name || 'woodworking-model').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
  const name = filename || `${slug}-blueprint.txt`;
  const script = specToScript(spec);
  triggerDownload(script + '\n', name, 'text/plain;charset=utf-8;');
}

/**
 * Reads an uploaded textual blueprint (.txt / .js) or legacy .json spec file
 * and returns a validated {@link FurnitureSpec}.
 */
export function parseBlueprintFile(file: File): Promise<FurnitureSpec> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = String(e.target?.result || '').trim();
        if (!text) {
          throw new Error('Uploaded blueprint file is empty.');
        }
        // Support legacy JSON spec files as well as textual DSL blueprints
        if (text.startsWith('{')) {
          const parsed = JSON.parse(text) as FurnitureSpec;
          if (!parsed.name || !Array.isArray(parsed.parts)) {
            throw new Error('Invalid JSON specification: missing "name" or "parts".');
          }
          parsed.sourceScript = specToScript(parsed);
          resolve(parsed);
          return;
        }
        const fallbackName = file.name.replace(/(-blueprint)?\.(txt|js|wood)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Imported Blueprint';
        const spec = evaluateWoodworkingScript(text, fallbackName);
        resolve(spec);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read blueprint file'));
    reader.readAsText(file);
  });
}

/** Triggers a browser download of a CSV string. */
export function downloadCsvFile(content: string, filename: string) {
  triggerDownload(content, filename, 'text/csv;charset=utf-8;');
}

/** Triggers a browser download of a Markdown string. */
export function downloadMarkdownFile(content: string, filename: string) {
  triggerDownload(content, filename, 'text/markdown;charset=utf-8;');
}

/** Reads and validates an uploaded JSON file as a {@link FurnitureSpec}. */
export function parseJsonFile(file: File): Promise<FurnitureSpec> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text) as FurnitureSpec;
        if (!parsed.name || !Array.isArray(parsed.parts)) {
          throw new Error('Invalid furniture specification format: missing "name" or "parts" array.');
        }
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}
