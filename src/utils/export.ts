import { FurnitureSpec, WoodSpecies } from '../types/furniture';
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

/** Draws the studio watermark in the upper-left corner of a 2D canvas context. */
export function drawStudioWatermark(ctx: CanvasRenderingContext2D, canvasWidth: number) {
  const scale = Math.max(1, Math.min(2.2, canvasWidth / 1200));
  const padX = Math.round(24 * scale);
  const padY = Math.round(28 * scale);

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.65)';
  ctx.shadowBlur = Math.round(4 * scale);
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
}

/** Composites the studio watermark onto a generated image data URL. */
export function watermarkImageDataUrl(imageUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const out = document.createElement('canvas');
        out.width = img.naturalWidth || img.width;
        out.height = img.naturalHeight || img.height;
        const ctx = out.getContext('2d');
        if (!ctx || out.width === 0 || out.height === 0) {
          resolve(imageUrl);
          return;
        }
        ctx.drawImage(img, 0, 0);
        drawStudioWatermark(ctx, out.width);
        resolve(out.toDataURL('image/png'));
      } catch (_) {
        resolve(imageUrl);
      }
    };
    img.onerror = () => resolve(imageUrl);
    img.src = imageUrl;
  });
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
    drawStudioWatermark(ctx, canvas.width);
    dataUrl = out.toDataURL('image/png');
  } else {
    dataUrl = canvas.toDataURL('image/png');
  }

  clickDownloadLink(dataUrl, `${slug}-photo.png`);
}

/** Envelope format for portable single-model JSON exports. */
export interface ExportedModelPayload {
  version: 1;
  kind: 'jm-woodworking-model';
  spec: FurnitureSpec;
  species?: WoodSpecies;
  craftsmanNote?: string;
  openGroupKeys?: string[];
  isExploded?: boolean;
}

/** Triggers a browser download of a full portable woodworking model (.json). */
export function downloadModelFile(payload: Omit<ExportedModelPayload, 'version' | 'kind'>) {
  const slug = (payload.spec.name || 'woodworking-model').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
  const normalizedSpec: FurnitureSpec = {
    ...payload.spec,
    sourceScript: specToScript(payload.spec),
  };
  const envelope: ExportedModelPayload = {
    version: 1,
    kind: 'jm-woodworking-model',
    spec: normalizedSpec,
    species: payload.species,
    craftsmanNote: payload.craftsmanNote,
    openGroupKeys: payload.openGroupKeys,
    isExploded: payload.isExploded,
  };
  triggerDownload(JSON.stringify(envelope, null, 2), `${slug}-model.json`, 'application/json');
}

/**
 * Parses an exported model JSON, raw FurnitureSpec JSON, or textual DSL blueprint.
 */
export function parseImportedModelText(
  rawText: string,
  fallbackName = 'Imported Model'
): Omit<ExportedModelPayload, 'version' | 'kind'> {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('Imported file is empty.');
  }
  if (text.startsWith('{')) {
    const parsed = JSON.parse(text) as Partial<ExportedModelPayload> & Partial<FurnitureSpec>;
    if (parsed.kind === 'jm-woodworking-model' && parsed.spec && Array.isArray(parsed.spec.parts)) {
      const spec: FurnitureSpec = {
        ...parsed.spec,
        name: parsed.spec.name || fallbackName,
        sourceScript: parsed.spec.sourceScript || specToScript(parsed.spec),
      };
      return {
        spec,
        species: parsed.species,
        craftsmanNote: parsed.craftsmanNote,
        openGroupKeys: Array.isArray(parsed.openGroupKeys) ? parsed.openGroupKeys : undefined,
        isExploded: Boolean(parsed.isExploded),
      };
    }
    if (parsed.name && Array.isArray(parsed.parts)) {
      const rawSpec = parsed as FurnitureSpec;
      return {
        spec: {
          ...rawSpec,
          sourceScript: rawSpec.sourceScript || specToScript(rawSpec),
        },
      };
    }
    throw new Error('Invalid JSON model: missing "name" or "parts".');
  }

  const spec = evaluateWoodworkingScript(text, fallbackName);
  return { spec };
}

/** Reads an uploaded model (.json) or blueprint (.txt / .js / .wood) file. */
export function importModelFile(file: File): Promise<Omit<ExportedModelPayload, 'version' | 'kind'>> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const fallbackName =
          file.name.replace(/(-model|-spec|-blueprint)?\.(json|txt|js|wood)$/i, '').replace(/[-_]+/g, ' ').trim() ||
          'Imported Model';
        resolve(parseImportedModelText(String(e.target?.result || ''), fallbackName));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read model file'));
    reader.readAsText(file);
  });
}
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
