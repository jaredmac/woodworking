export interface GeminiDebugEntry {
  id: string;
  timestamp: string;
  kind: 'generate' | 'refine' | 'repair';
  model: string;
  prompt: string;
  blueprint: string;
  script: string;
  meta: string;
  rawText: string;
  validationIssues: string[];
  error?: string;
}

const DEBUG_LOG_KEY = 'woodworking_gemini_debug_log_v1';
const DEBUG_MODE_KEY = 'woodworking_debug_mode';
const MAX_ENTRIES = 20;

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch (_) {}
  return null;
}

/**
 * Checks/persists `?debug=1` / `?debug=0` URL toggle and returns whether debug mode is active.
 * In dev mode (`import.meta.env.DEV`), defaults to true unless explicitly disabled via `?debug=0`.
 */
export function isDebugModeEnabled(): boolean {
  const storage = getStorage();
  try {
    if (typeof window !== 'undefined' && window.location?.search) {
      const params = new URLSearchParams(window.location.search);
      const flag = params.get('debug');
      if (flag === '1' || flag === 'true') {
        storage?.setItem(DEBUG_MODE_KEY, '1');
      } else if (flag === '0' || flag === 'false') {
        storage?.setItem(DEBUG_MODE_KEY, '0');
      }
    }
  } catch (_) {}

  const stored = storage?.getItem(DEBUG_MODE_KEY);
  if (stored === '1') return true;
  if (stored === '0') return false;
  return Boolean((import.meta as any)?.env?.DEV);
}

/**
 * Returns true only when the active model is an Example (not a custom or saved piece)
 * and dev/debug mode is enabled.
 */
export function canUpdateExample(params: {
  isDebugMode: boolean;
  isDev: boolean;
  sourceExampleId: string | null;
  selectedSpecId: string;
}): boolean {
  return Boolean(
    params.isDebugMode &&
    params.isDev &&
    params.sourceExampleId &&
    params.selectedSpecId === params.sourceExampleId
  );
}

/**
 * Extracts ===BLUEPRINT===, ===SCRIPT===, and ===META=== sections from a raw Gemini response.
 */
export function extractEnvelopeSections(rawText: string): {
  blueprint: string;
  script: string;
  meta: string;
} {
  const bpMarker = '===BLUEPRINT===';
  const scMarker = '===SCRIPT===';
  const mtMarker = '===META===';

  const bpIdx = rawText.indexOf(bpMarker);
  const scIdx = rawText.indexOf(scMarker);
  const mtIdx = rawText.indexOf(mtMarker);

  let blueprint = '';
  if (bpIdx !== -1) {
    const start = bpIdx + bpMarker.length;
    const end = scIdx !== -1 ? scIdx : mtIdx !== -1 ? mtIdx : rawText.length;
    blueprint = rawText.slice(start, end).trim();
  }

  let script = '';
  if (scIdx !== -1) {
    const start = scIdx + scMarker.length;
    const end = mtIdx !== -1 ? mtIdx : rawText.length;
    script = rawText.slice(start, end).trim();
  }

  let meta = '';
  if (mtIdx !== -1) {
    meta = rawText.slice(mtIdx + mtMarker.length).trim();
  }

  return { blueprint, script, meta };
}

export function getGeminiDebugEntries(): GeminiDebugEntry[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(DEBUG_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export function recordGeminiDebugEntry(
  entry: Omit<GeminiDebugEntry, 'id' | 'timestamp'>
): GeminiDebugEntry {
  const full: GeminiDebugEntry = {
    ...entry,
    id: `dbg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };

  const storage = getStorage();
  if (storage) {
    const next = [full, ...getGeminiDebugEntries()].slice(0, MAX_ENTRIES);
    try {
      storage.setItem(DEBUG_LOG_KEY, JSON.stringify(next));
    } catch (_) {
      try {
        storage.setItem(DEBUG_LOG_KEY, JSON.stringify(next.slice(0, 5)));
      } catch (_) {}
    }
  }
  return full;
}

export function clearGeminiDebugEntries(): void {
  const storage = getStorage();
  storage?.removeItem(DEBUG_LOG_KEY);
}
