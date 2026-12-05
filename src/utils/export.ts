import { FurnitureSpec } from '../types/furniture';
import { specToScript } from '../engine/dsl';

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

/** Triggers a browser download of a canvas snapshot as a PNG image. */
export function downloadCanvasPng(canvas: HTMLCanvasElement, modelName: string) {
  const slug = (modelName || 'woodworking-model').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
  const dataUrl = canvas.toDataURL('image/png');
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
