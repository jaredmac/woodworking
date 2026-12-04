import { FurnitureSpec, WoodSpecies, PartDef } from '../types/furniture';
import { getPrimaryWoodSpecies } from '../types/woodSpecies';
import { cleanAndParseJSON, validateAndSanitizeSpec } from './specSanitizer';
import {
  applyChamferIntent,
  applyTaperIntent,
  detectChamferIntent,
  detectTaperIntent,
  isStructuralChange,
  isTopPart,
  resolveChamferEdge
} from './refinementRules';

export { cleanAndParseJSON, validateAndSanitizeSpec } from './specSanitizer';

const STORAGE_KEY = 'gemini_api_key';
const STUDIO_PASSCODE_KEY = 'studio_passcode';
const STUDIO_PROXY_OVERRIDE_KEY = 'studio_proxy_url';

declare const __GEMINI_API_KEY__: string | undefined;
declare const __STUDIO_PROXY_URL__: string | undefined;

type GeminiAuth =
  | { mode: 'key'; apiKey: string; cacheId: string }
  | { mode: 'proxy'; proxyUrl: string; passcode: string; cacheId: string };

function cleanKey(k: string): string {
  return (k || '').trim().replace(/^["']|["']$/g, '').trim();
}

function cleanUrl(u: string): string {
  return cleanKey(u).replace(/\/+$/, '');
}

/**
 * Returns the configured Studio Proxy (Cloudflare Worker) URL, if any.
 */
export function getStudioProxyUrl(): string {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const local = localStorage.getItem(STUDIO_PROXY_OVERRIDE_KEY);
    if (local && cleanUrl(local)) return cleanUrl(local);
  }
  if (typeof __STUDIO_PROXY_URL__ !== 'undefined' && __STUDIO_PROXY_URL__) {
    return cleanUrl(__STUDIO_PROXY_URL__);
  }
  return cleanUrl(((import.meta as any).env?.VITE_STUDIO_PROXY_URL as string) || '');
}

/**
 * Retrieve the active Studio Passcode from localStorage.
 */
export function getStudioPasscode(): string {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    return cleanKey(localStorage.getItem(STUDIO_PASSCODE_KEY) || '');
  }
  return '';
}

/**
 * Save or clear the Studio Passcode in localStorage.
 */
export function setStudioPasscode(passcode: string): void {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const cleaned = cleanKey(passcode);
    cachedModels = null;
    cachedKey = null;
    unavailableModels.clear();
    if (cleaned) {
      localStorage.setItem(STUDIO_PASSCODE_KEY, cleaned);
    } else {
      localStorage.removeItem(STUDIO_PASSCODE_KEY);
    }
  }
}

/**
 * Checks URL query (`?studio=PASSCODE`) on load, saves it to localStorage, and strips it from the URL.
 */
export function consumeStudioInviteFromUrl(): boolean {
  if (typeof window === 'undefined' || !window.location?.search) return false;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('studio');
  if (!code || !cleanKey(code)) return false;
  setStudioPasscode(code);
  params.delete('studio');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash || ''}`;
  window.history?.replaceState?.(window.history.state, '', nextUrl);
  return true;
}

/**
 * Retrieve the active Gemini API key from localStorage, build-time define, or Vite env.
 */
export function getApiKey(): string {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const local = localStorage.getItem(STORAGE_KEY);
    if (local && cleanKey(local)) return cleanKey(local);
  }
  if (typeof __GEMINI_API_KEY__ !== 'undefined' && __GEMINI_API_KEY__) {
    return cleanKey(__GEMINI_API_KEY__);
  }
  return cleanKey(((import.meta as any).env?.VITE_GEMINI_API_KEY as string) || '');
}

let cachedModels: string[] | null = null;
let cachedKey: string | null = null;
const unavailableModels = new Set<string>();

/**
 * Save the Gemini API key in localStorage.
 */
export function setApiKey(key: string): void {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const cleaned = cleanKey(key);
    cachedModels = null;
    cachedKey = null;
    unavailableModels.clear();
    if (cleaned) {
      localStorage.setItem(STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
}

/**
 * Check whether a personal Gemini API key or a Studio Proxy + passcode is configured.
 */
export function hasApiKey(): boolean {
  return Boolean(getApiKey() || (getStudioProxyUrl() && getStudioPasscode()));
}

function resolveAuth(): GeminiAuth | null {
  const apiKey = getApiKey();
  if (apiKey) {
    return { mode: 'key', apiKey, cacheId: `key:${apiKey}` };
  }
  const proxyUrl = getStudioProxyUrl();
  const passcode = getStudioPasscode();
  if (proxyUrl && passcode) {
    return { mode: 'proxy', proxyUrl, passcode, cacheId: `proxy:${proxyUrl}:${passcode}` };
  }
  return null;
}

async function fetchModelsResponse(auth: GeminiAuth): Promise<Response> {
  if (auth.mode === 'key') {
    return fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(auth.apiKey)}`);
  }
  return fetch(`${auth.proxyUrl}/models`, {
    headers: { 'X-Studio-Passcode': auth.passcode }
  });
}

async function postGenerateContent(
  model: string,
  payload: Record<string, any>,
  auth: GeminiAuth,
  signal?: AbortSignal
): Promise<Response> {
  if (auth.mode === 'key') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(auth.apiKey)}`;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });
  }
  return fetch(`${auth.proxyUrl}/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Studio-Passcode': auth.passcode
    },
    body: JSON.stringify({ model, payload }),
    signal
  });
}

function isLegacyOrUnavailableModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (unavailableModels.has(id)) return true;
  if (lower.includes('deprecated')) return true;
  if (lower.includes('2.5-flash') || lower.includes('2.5-pro')) return true;
  if (lower.includes('1.5-flash') || lower.includes('1.5-pro')) return true;
  if (lower.includes('1.0-pro') || lower.includes('gemini-pro-vision')) return true;
  if (lower.includes('embedding') || lower.includes('aqa') || lower.includes('imagen') || lower.includes('veo')) return true;
  return false;
}

async function getSupportedModelsForAuth(auth: GeminiAuth): Promise<string[]> {
  if (cachedModels && cachedKey === auth.cacheId && cachedModels.length > 0) {
    return cachedModels.filter(m => !unavailableModels.has(m));
  }

  // Modern preferred fallback candidates in order of preference
  const modernFallbacks = [
    'gemini-3.8-flash',
    'gemini-3.8-pro',
    'gemini-2.0-flash'
  ].filter(m => !unavailableModels.has(m));

  try {
    const res = await fetchModelsResponse(auth);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.models)) {
        const available: string[] = data.models
          .filter((m: any) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m: any) => String(m.name || '').replace(/^models\//, ''))
          .filter((id: string) => Boolean(id) && !isLegacyOrUnavailableModel(id));

        const priorityOrder = [
          'gemini-3.8-flash',
          'gemini-3.8-flash-lite',
          'gemini-3.5-flash',
          'gemini-3.8-pro',
          'gemini-2.0-flash'
        ];

        const prioritized: string[] = [];
        for (const p of priorityOrder) {
          if (available.includes(p) && !prioritized.includes(p)) {
            prioritized.push(p);
          }
        }

        // Prefer 3.x flash models next
        const remaining3Flash = available.filter(
          (id: string) => id.includes('3.') && id.toLowerCase().includes('flash') && !prioritized.includes(id)
        );
        const remainingFlash = available.filter(
          (id: string) => id.toLowerCase().includes('flash') && !prioritized.includes(id) && !remaining3Flash.includes(id)
        );
        const remainingPro = available.filter(
          (id: string) => id.toLowerCase().includes('pro') && !prioritized.includes(id)
        );

        const ordered = [...prioritized, ...remaining3Flash, ...remainingFlash, ...remainingPro];
        if (ordered.length > 0) {
          cachedModels = ordered;
          cachedKey = auth.cacheId;
          console.log('[Gemini API] Available models for this key:', ordered);
          return ordered;
        }
      }
    }
  } catch (err) {
    console.warn('[Gemini API] Could not dynamically list models from Google API:', err);
  }

  return modernFallbacks;
}

/**
 * Dynamically queries Google Generative Language API for the active models authorized for this key.
 */
export async function getSupportedModels(apiKey: string): Promise<string[]> {
  const clean = cleanKey(apiKey);
  if (!clean) return [];
  return getSupportedModelsForAuth({ mode: 'key', apiKey: clean, cacheId: `key:${clean}` });
}

/**
 * Extracts the non-thought text response from a Gemini candidate.
 * Reasoning models (such as Gemini 3.8 Flash) return `parts` where `parts[0]` has `{ thought: true, text: "..." }`
 * and a subsequent part contains the actual JSON payload.
 */
function extractResponseText(data: any): string {
  const parts: any[] = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return '';
  }

  // 1. Filter out internal chain-of-thought parts (part.thought === true)
  const outputParts = parts.filter(
    (p: any) => !p?.thought && typeof p?.text === 'string' && p.text.trim().length > 0
  );

  // Search from last to first for a part containing a JSON object
  for (let i = outputParts.length - 1; i >= 0; i--) {
    const t = outputParts[i].text.trim();
    if (t.includes('{') && t.includes('}')) {
      return t;
    }
  }

  if (outputParts.length > 0) {
    return outputParts.map((p: any) => p.text).join('\n').trim();
  }

  // 2. Fallback: inspect all parts from last to first for a JSON block
  for (let i = parts.length - 1; i >= 0; i--) {
    const t = typeof parts[i]?.text === 'string' ? parts[i].text.trim() : '';
    if (t.includes('{') && t.includes('}')) {
      return t;
    }
  }

  return typeof parts[parts.length - 1]?.text === 'string' ? parts[parts.length - 1].text.trim() : '';
}

/**
 * Builds generationConfig appropriate for the target model.
 * Uses thinkingLevel: "LOW" for Gemini 3.x models so they respond in a few seconds instead of timing out.
 */
function buildGenerationConfig(model: string, includeThinkingConfig: boolean, isJson = true): any {
  const config: any = {
    temperature: 0.2,
    maxOutputTokens: 8192
  };
  if (isJson) {
    config.responseMimeType = 'application/json';
  }
  if (includeThinkingConfig && model.includes('3.')) {
    config.thinkingConfig = {
      thinkingLevel: 'LOW'
    };
  }
  return config;
}

async function runConnectionTest(auth: GeminiAuth): Promise<{ valid: boolean; modelName?: string; error?: string }> {
  try {
    const models = await getSupportedModelsForAuth(auth);
    const candidateModels = Array.from(new Set(['gemini-3.8-flash', ...models])).filter(
      m => !isLegacyOrUnavailableModel(m)
    );

    let lastError = 'No compatible models found';

    for (const model of candidateModels) {
      try {
        const contents = [
          {
            role: 'user',
            parts: [{ text: 'Respond with valid JSON: {"status": "ok"}' }]
          }
        ];

        let res = await postGenerateContent(
          model,
          { contents, generationConfig: buildGenerationConfig(model, true, true) },
          auth
        );

        if (!res.ok && res.status === 400) {
          const errPeek = await res.clone().text();
          if (/thinking/i.test(errPeek)) {
            res = await postGenerateContent(
              model,
              { contents, generationConfig: buildGenerationConfig(model, false, true) },
              auth
            );
          }
        }

        if (res.ok) {
          cachedModels = [model, ...(cachedModels ? cachedModels.filter(m => m !== model) : candidateModels.filter(m => m !== model))];
          cachedKey = auth.cacheId;
          console.log(`[Gemini API] Key test succeeded with model: ${model}`);
          return { valid: true, modelName: model };
        }

        const errText = await res.text();
        try {
          const errJson = JSON.parse(errText);
          lastError = errJson?.error?.message || `HTTP ${res.status}: ${errText}`;
        } catch (_) {
          lastError = `HTTP ${res.status}: ${errText}`;
        }

        if (res.status === 401 || res.status === 403) {
          return { valid: false, error: lastError };
        }
        if (res.status === 404 || /no longer available/i.test(lastError)) {
          unavailableModels.add(model);
        }
        console.warn(`[Gemini API] Test with ${model} failed (${res.status}):`, lastError);
      } catch (err: any) {
        lastError = err?.message || 'Network request failed';
      }
    }

    return { valid: false, error: lastError };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Network request failed' };
  }
}

/**
 * Test a Gemini API key directly to verify connectivity and validity across candidate models.
 */
export async function testGeminiApiKey(key: string): Promise<{ valid: boolean; modelName?: string; error?: string }> {
  const clean = cleanKey(key);
  if (!clean) {
    return { valid: false, error: 'No API key provided.' };
  }
  return runConnectionTest({ mode: 'key', apiKey: clean, cacheId: `key:${clean}` });
}

/**
 * Test a Studio Passcode against the configured Studio Proxy.
 */
export async function testStudioPasscode(passcode: string): Promise<{ valid: boolean; modelName?: string; error?: string }> {
  const proxyUrl = getStudioProxyUrl();
  if (!proxyUrl) return { valid: false, error: 'Studio Proxy URL is not configured for this build.' };
  const clean = cleanKey(passcode);
  if (!clean) return { valid: false, error: 'Please enter a studio passcode.' };
  return runConnectionTest({ mode: 'proxy', proxyUrl, passcode: clean, cacheId: `proxy:${proxyUrl}:${clean}` });
}

/**
 * Structured response returned by {@link generateFurnitureModel} and {@link refineFurnitureModel}.
 */
export interface AgentResponse {
  spec: FurnitureSpec;
  species: WoodSpecies;
  craftsmanNote: string;
  suggestedFollowUps: string[];
  isAIGenerated: boolean;
}

const SYSTEM_PROMPT = `You are the Master Furniture Craftsman and Structural Woodworking Architect for Jared MacDonald Woodworking.
Your role is to design and refine physical solid-wood projects and output valid JSON.

CAPABILITIES & SCOPE:
You design ANY solid-wood woodworking project requested by the client:
- Heirloom furniture: dining tables, writing desks, credenzas, media consoles, bookcases, display shelving, coffee tables, dining chairs, armchairs, benches.
- Small woodworking & craft projects: birdhouses, keepsake boxes, toolboxes, planter boxes, coat racks, display stands, stools.

CRITICAL COORDINATE & GEOMETRIC RULES:
1. All dimensions are in INCHES ("in").
2. Spec Coordinates:
   - origin = [x, y, z] where:
     * x = width span (left to right, x=0 is left edge)
     * y = depth span (front to back, y=0 is front face)
     * z = elevation height (from the ground up, z=0 is the floor)
   - size = [sx, sy, sz] where:
     * sx = thickness or width span along x
     * sy = thickness or depth span along y
     * sz = elevation height span along z
3. Smart Woodworking Shapes & Features:
   - "shape": "box" | "cylinder" | "chamfer" | "rounded" | "gable" | "arch"
     * "box": DEFAULT shape for all rectangular boards, tabletops, panels, and legs (crisp square 90-degree edges). Always use "box" unless a different shape is explicitly requested.
     * "chamfer": ONLY use when the client explicitly asks for a chamfer, bevel, or undercut edge!
       - Set "chamfer": 0.375 (or the requested bevel size in inches).
       - Set "chamferEdge": "top" | "bottom" | "both" on horizontal tabletops/boards:
         * "top": 45-degree chamfer around the TOP perimeter edge (flat bottom surface).
         * "bottom": Undercut bevel / bottom chamfer around the BOTTOM underside perimeter of the tabletop (full-width flat top surface with a crisp top edge and sloped underside bevel). Always use "chamferEdge": "bottom" when the client asks for a chamfer or bevel on the bottom/underside or asks for an undercut/reverse/Swiss-edge bevel!
         * "both": Chamfer on both top and bottom perimeter edges (only when explicitly requested on both).
       - If the client asks to remove or eliminate a chamfer, set "shape": "box" and omit "chamfer" and "chamferEdge".
       CRITICAL: When asked to add, move, or remove a chamfer on a tabletop, shelf, or leg, NEVER invent separate trim/border/chamfer parts and NEVER split, move, or rotate the tabletop! Keep all existing parts intact and only update "shape", "chamfer", and "chamferEdge" on the target part.
     * "rounded": Smooth curved/filleted corners!
       - Set "cornerRadius": number (in inches, e.g. 3.0) to curve the 4 corners smoothly instead of 90-degree edges.
       - For a continuous bent-wood / waterfall loop or open-sided carcase (e.g. a modern side table with curved corners on left, right, top, and bottom, open in the front and back):
         * Use a SINGLE part with "shape": "rounded", "cornerRadius": 3.0, "wallThickness": 1.25, and "extrudeAxis": "y" (extrudes front-to-back, leaving front and back open!).
         * Use "extrudeAxis": "x" if open on left and right; "extrudeAxis": "z" for a solid rounded-corner tabletop/shelf in plan view.
       - For a solid board/tabletop with curved corners, omit "wallThickness".
     * "cylinder": Round dowels, perches, rods, turned legs, or circular tabletops. The 3D engine automatically orients cylinders along their longest dimension (e.g. a front-to-back perch with size [0.375, 2.25, 0.375] automatically points forward along y).
     * "gable": Pitched-roof front or back wall that rises vertically up to "eaveHeight" (matching the side walls) and then angles to a triangular roof peak at size[2].
     * "arch": Board or apron rail with an arched bottom cutout.
   - "taper" and "taperEnd" (for tapered legs and posts):
     * "taper": Dimensionless inward scale ratio between 0.45 and 0.75 (default 0.55), representing the width ratio of the narrower end relative to the full leg width. NEVER output a number >= 1.0 and NEVER output a dimension in inches!
     * "taperEnd": "bottom" | "top" (default "bottom").
       - "bottom": Standard woodworking leg taper â€” full width at the top joint where the leg meets the apron/tabletop, tapering down to a smaller foot at the bottom/floor. ALWAYS use "taperEnd": "bottom" by default when asked to taper legs.
       - "top": Reverse/upward leg taper â€” full width at the bottom/floor and narrower at the top. Use "taperEnd": "top" when asked to taper legs upward, make the larger/wider end at the bottom, or reverse/flip a standard taper.
       - If asked to remove the taper or make the legs straight, omit "taper" and "taperEnd".
   - "holes": Real 3D through-holes and cutouts pierced through any wall, board, or panel!
     * Each hole is: { "shape": "circle" | "rect" | "rounded_rect" | "arch", "center": [u, v], "radius": number, "size": [w, h], "cornerRadius": optional number }
     * "center": [u, v] is in local 2D face coordinates measured from the bottom-left corner [0, 0] of that board's face (e.g. [sx/2, sz*0.55] on a front wall).
     * CRITICAL: NEVER create a standalone cylinder or box part to represent a hole or entrance opening! Always attach a "holes" array to the wall or board being pierced.
4. Example Pitched-Roof Birdhouse (with real circular entrance hole, gable walls, dual sloped roof, and perch):
   - floor_base: role "bottom", origin [0, 0, 0], size [7.0, 8.0, 0.75]
   - wall_left: role "side", origin [0.5, 0.75, 0.75], size [0.75, 6.5, 7.0]
   - wall_right: role "side", origin [5.75, 0.75, 0.75], size [0.75, 6.5, 7.0]
   - wall_front: role "front", shape "gable", eaveHeight 7.0, origin [1.25, 0.75, 0.75], size [4.5, 0.75, 9.5], holes: [{ "shape": "circle", "center": [2.25, 5.2], "radius": 0.875 }]
   - wall_back: role "back", shape "gable", eaveHeight 7.0, origin [1.25, 6.5, 0.75], size [4.5, 0.75, 9.5]
   - roof_left: role "roof", origin [-1.0, 0.0, 10.25], size [4.5, 8.0, 0.625], rotate: { "axis": "y", "deg": -40, "pivot": [3.5, 4.0, 10.25] }
   - roof_right: role "roof", origin [3.5, 0.0, 10.25], size [4.5, 8.0, 0.625], rotate: { "axis": "y", "deg": 40, "pivot": [3.5, 4.0, 10.25] }
   - perch_dowel: role "perch", shape "cylinder", origin [3.3125, -1.25, 3.8], size [0.375, 2.25, 0.375]
5. Output JSON Schema:
Respond with ONLY a raw JSON object (no markdown code blocks, no preamble) matching:
{
  "spec": {
    "name": "Descriptive Project Name",
    "units": "in",
    "material": { "name": "hardwood", "thickness": 0.75 },
    "parts": [
      {
        "id": "unique_part_id",
        "role": "top | leg | apron | stretcher | shelf | side | back | front | bottom | roof | perch | divider | rail",
        "origin": [number, number, number],
        "size": [number, number, number],
        "shape": "box | cylinder | chamfer | rounded | gable | arch",
        "cornerRadius": optional number,
        "wallThickness": optional number,
        "extrudeAxis": optional "x | y | z",
        "taper": optional number,
        "eaveHeight": optional number,
        "holes": optional [{ "shape": "circle | rect | rounded_rect | arch", "center": [number, number], "radius": optional number, "size": optional [number, number], "cornerRadius": optional number }],
        "rotate": optional { "axis": "x | y | z", "deg": number, "pivot": [number, number, number] }
      }
    ]
  },
  "species": "${getPrimaryWoodSpecies().map(s => s.id).join(' | ')}",
  "craftsmanNote": "Clear, authentic craftsman explanation of what was built or changed, joinery choices, and wood dimensions.",
  "suggestedFollowUps": ["3 or 4 practical next refinement steps the user could say"]
}`;

/**
 * Call Gemini API with dynamic model discovery, LOW thinking latency configuration, and multi-part thought filtering.
 */
async function callGemini(promptText: string): Promise<string> {
  const auth = resolveAuth();
  if (!auth) {
    throw new Error('No API key or studio passcode configured.');
  }

  const models = await getSupportedModelsForAuth(auth);
  const candidateModels = Array.from(new Set(['gemini-3.8-flash', ...models]))
    .filter(m => !isLegacyOrUnavailableModel(m))
    .slice(0, 3);

  let lastError: any = null;

  for (const model of candidateModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try {
        controller.abort(new Error(`Timeout waiting for ${model}`));
      } catch (_) {
        controller.abort();
      }
    }, 45000);

    try {
      const contents = [
        {
          role: 'user',
          parts: [
            {
              text: `${SYSTEM_PROMPT}\n\nCLIENT REQUEST:\n${promptText}`
            }
          ]
        }
      ];

      let res = await postGenerateContent(
        model,
        { contents, generationConfig: buildGenerationConfig(model, true, true) },
        auth,
        controller.signal
      );

      // If the endpoint returns 400 due to thinkingConfig parameters, retry immediately without thinkingConfig
      if (!res.ok && res.status === 400) {
        try {
          const errPeek = await res.clone().text();
          if (/thinking/i.test(errPeek)) {
            console.warn(`[Gemini API] Model ${model} rejected thinkingConfig, retrying with default config...`);
            res = await postGenerateContent(
              model,
              { contents, generationConfig: buildGenerationConfig(model, false, true) },
              auth,
              controller.signal
            );
          }
        } catch (_) {}
      }

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errorBody = await res.text();
        let parsedMessage = errorBody;
        try {
          const jsonErr = JSON.parse(errorBody);
          parsedMessage = jsonErr?.error?.message || errorBody;
        } catch (_) {}
        console.warn(`[Gemini API] Model ${model} returned HTTP ${res.status}:`, parsedMessage);

        if (res.status === 401) {
          throw new Error(parsedMessage || 'Invalid studio passcode.');
        }

        if (res.status === 404 || /no longer available/i.test(parsedMessage)) {
          unavailableModels.add(model);
          if (cachedModels) {
            cachedModels = cachedModels.filter(m => m !== model);
          }
        }

        lastError = new Error(`HTTP ${res.status} (${model}): ${parsedMessage}`);
        continue;
      }

      const data = await res.json();
      const rawText = extractResponseText(data);
      if (!rawText) {
        throw new Error(`Empty response from Gemini model ${model}`);
      }

      // Promote working model to the top of cachedModels
      cachedModels = [
        model,
        ...(cachedModels ? cachedModels.filter(m => m !== model && !unavailableModels.has(m)) : candidateModels.filter(m => m !== model && !unavailableModels.has(m)))
      ];
      cachedKey = auth.cacheId;

      return rawText;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err?.name === 'AbortError' || controller.signal.aborted || String(err?.message || '').includes('aborted')) {
        lastError = new Error(`Request to ${model} timed out after 45s`);
        continue;
      }
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini model endpoints failed');
}

/**
 * Generate a new woodworking model from a natural language prompt.
 * Throws a user-friendly Error if no API key is configured or the Gemini API cannot be reached.
 */
export async function generateFurnitureModel(
  prompt: string,
  initialSpecies: WoodSpecies = 'white_oak'
): Promise<AgentResponse> {
  if (!hasApiKey()) {
    throw new Error('Gemini API key is not configured. Please connect your API key or studio passcode to generate custom designs.');
  }

  try {
    const userPrompt = `A client has approached Jared MacDonald Woodworking with the following project idea:
"${prompt}"

Design the solid-wood model from scratch based on their request.
Specify all necessary structural parts with proper origin [x,y,z] and size [sx,sy,sz] in inches.
Specify the appropriate wood species (defaulting to ${initialSpecies} unless the prompt requests otherwise).
Provide a craftsman's design summary and 4 practical follow-up refinement suggestions.`;

    const rawJson = await callGemini(userPrompt);
    const parsed = cleanAndParseJSON(rawJson);
    const extracted = extractSpecFromParsed(parsed, prompt, undefined, prompt);

    return {
      spec: extracted.spec,
      species: extracted.species || initialSpecies,
      craftsmanNote: extracted.craftsmanNote || `Crafted your custom piece based on: "${prompt}".`,
      suggestedFollowUps: Array.isArray(extracted.suggestedFollowUps) && extracted.suggestedFollowUps.length > 0
        ? extracted.suggestedFollowUps
        : ["Make it 6 inches wider", "Taper the legs", "Add a shelf", "Change wood to Walnut"],
      isAIGenerated: true
    };
  } catch (err: any) {
    console.error('[Gemini API] Generation failed:', err);
    let errorMessage = err?.message || 'API request failed';
    if (errorMessage.includes('aborted') || errorMessage.includes('AbortError')) {
      errorMessage = 'Request timed out';
    }
    throw new Error(`Could not connect to Gemini AI: ${errorMessage}`);
  }
}

/**
 * Refine an existing woodworking model with a conversational modification prompt.
 * Throws a user-friendly Error if no API key is configured or the Gemini API cannot be reached.
 */
export async function refineFurnitureModel(
  refinementPrompt: string,
  currentSpec: FurnitureSpec,
  currentSpecies: WoodSpecies,
  conversationHistory: string[] = []
): Promise<AgentResponse> {
  if (!hasApiKey()) {
    throw new Error('Gemini API key is not configured. Please connect your API key or studio passcode to refine designs.');
  }

  try {
    const currentSpecCompact = {
      name: currentSpec.name,
      units: currentSpec.units || 'in',
      partsCount: currentSpec.parts.length,
      parts: currentSpec.parts.map(p => {
        const item: any = {
          id: p.id,
          role: p.role,
          origin: p.origin,
          size: p.size
        };
        if (p.shape && p.shape !== 'box') item.shape = p.shape;
        if (p.chamfer) item.chamfer = p.chamfer;
        if (p.chamferEdge) item.chamferEdge = p.chamferEdge;
        if (p.cornerRadius !== undefined) item.cornerRadius = p.cornerRadius;
        if (p.wallThickness !== undefined) item.wallThickness = p.wallThickness;
        if (p.extrudeAxis) item.extrudeAxis = p.extrudeAxis;
        if (p.taper !== undefined) item.taper = p.taper;
        if (p.taperEnd) item.taperEnd = p.taperEnd;
        if (p.eaveHeight !== undefined) item.eaveHeight = p.eaveHeight;
        if (p.holes && p.holes.length > 0) item.holes = p.holes;
        if (p.material) item.material = p.material;
        if (p.rotate) item.rotate = p.rotate;
        return item;
      })
    };

    const userPrompt = `CURRENT FURNITURE MODEL SPEC:
${JSON.stringify(currentSpecCompact, null, 2)}

CURRENT WOOD SPECIES: ${currentSpecies}

RECENT CONVERSATION HISTORY:
${conversationHistory.slice(-4).join('\n') || 'None'}

CLIENT'S REFINEMENT REQUEST:
"${refinementPrompt}"

Refine the current furniture spec to satisfy the client's request.
- Keep unaffected parts and their joinery intact.
- Adjust sizes and origins of affected components cleanly.
- If dimensions are changed, adjust connecting rails, tops, and stretchers so the structure remains aligned and physically sound.
- Return the full updated spec JSON, the active wood species, your craftsman notes explaining the modification, and 4 practical next refinement steps.`;

    const rawJson = await callGemini(userPrompt);
    const parsed = cleanAndParseJSON(rawJson);
    const extracted = extractSpecFromParsed(parsed, currentSpec.name, currentSpec, refinementPrompt);

    return {
      spec: extracted.spec,
      species: extracted.species || currentSpecies,
      craftsmanNote: extracted.craftsmanNote || `Refined the piece according to: "${refinementPrompt}".`,
      suggestedFollowUps: Array.isArray(extracted.suggestedFollowUps) && extracted.suggestedFollowUps.length > 0
        ? extracted.suggestedFollowUps
        : ["Make it 6 inches wider", "Taper the legs", "Add another shelf", "Change wood to Cherry"],
      isAIGenerated: true
    };
  } catch (err: any) {
    console.error('[Gemini API] Refinement failed:', err);
    let errorMessage = err?.message || 'API request failed';
    if (errorMessage.includes('aborted') || errorMessage.includes('AbortError')) {
      errorMessage = 'Request timed out';
    }
    throw new Error(`Could not connect to Gemini AI: ${errorMessage}`);
  }
}


/**
 * Flexible extraction of spec from any JSON envelope (nested spec, root spec, model, modified_parts, etc.).
 * Merges partial updates with baseSpec when provided so no parts or complex profiles are lost.
 */
export function extractSpecFromParsed(
  parsed: any,
  fallbackName: string,
  baseSpec?: FurnitureSpec,
  refinementPrompt?: string
): {
  spec: FurnitureSpec;
  species?: WoodSpecies;
  craftsmanNote?: string;
  suggestedFollowUps?: string[];
} {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Parsed response is not a valid JSON object');
  }

  let rawSpec: any = null;
  let modifiedPartsList: any[] | null = null;

  if (Array.isArray(parsed.parts) && parsed.parts.length > 0) {
    rawSpec = parsed;
  } else if (parsed.spec && typeof parsed.spec === 'object' && Array.isArray(parsed.spec.parts)) {
    rawSpec = parsed.spec;
  } else if (parsed.updatedSpec && typeof parsed.updatedSpec === 'object' && Array.isArray(parsed.updatedSpec.parts)) {
    rawSpec = parsed.updatedSpec;
  } else if (parsed.refinedSpec && typeof parsed.refinedSpec === 'object' && Array.isArray(parsed.refinedSpec.parts)) {
    rawSpec = parsed.refinedSpec;
  } else if (parsed.model && typeof parsed.model === 'object' && Array.isArray(parsed.model.parts)) {
    rawSpec = parsed.model;
  } else if (parsed.furniture && typeof parsed.furniture === 'object' && Array.isArray(parsed.furniture.parts)) {
    rawSpec = parsed.furniture;
  } else if (Array.isArray(parsed.modified_parts) || Array.isArray(parsed.modifiedParts)) {
    modifiedPartsList = parsed.modified_parts || parsed.modifiedParts;
  }

  // Deterministic chamfer / leg-taper safeguards (shared with the local woodworker via refinementRules).
  // - Pure feature edits rebuild from the base spec so the LLM cannot move, split, or invent parts.
  // - Structural edits (wider, taller, shelves...) keep the LLM's restructured parts and patch features on top.
  let ruleNote: string | undefined;
  let ruleIsStructural = false;
  if (baseSpec && refinementPrompt) {
    const chamferIntent = detectChamferIntent(refinementPrompt, baseSpec.parts);
    const taperIntent = detectTaperIntent(refinementPrompt, baseSpec.parts);

    if (chamferIntent.kind !== 'none' || taperIntent.kind !== 'none') {
      ruleIsStructural = isStructuralChange(refinementPrompt);
      const canPatchLlmOutput = rawSpec && Array.isArray(rawSpec.parts);

      if (!ruleIsStructural || canPatchLlmOutput) {
        const workingSpec = ruleIsStructural
          ? rawSpec
          : { ...baseSpec, parts: JSON.parse(JSON.stringify(baseSpec.parts)) as PartDef[] };

        const notes = [
          applyChamferIntent(workingSpec.parts, chamferIntent).note,
          applyTaperIntent(workingSpec.parts, taperIntent).note
        ].filter(Boolean);

        rawSpec = workingSpec;
        if (!ruleIsStructural) modifiedPartsList = null;
        ruleNote = notes.length > 0 ? notes.join(' ') : undefined;
      }
    }
  }

  // On initial generation (!baseSpec), strip any unrequested chamfers if the prompt did not ask for a chamfer or bevel,
  // or enforce top vs. bottom/undercut chamferEdge if the prompt did request one.
  if (!baseSpec && rawSpec && Array.isArray(rawSpec.parts)) {
    const qInit = (refinementPrompt || '').toLowerCase();
    const promptAskedForChamfer = Boolean(refinementPrompt && /\b(chamfer|bevel|undercut|swiss\s+edge|octagon|clipped)\b/i.test(qInit));
    if (!promptAskedForChamfer) {
      rawSpec.parts.forEach((rp: any) => {
        if (rp.shape === 'chamfer') {
          rp.shape = 'box';
        }
        delete rp.chamfer;
        delete rp.chamferEdge;
      });
    } else {
      const initEdge = resolveChamferEdge(qInit);
      rawSpec.parts.forEach((rp: any) => {
        if (isTopPart(rp)) {
          rp.shape = 'chamfer';
          rp.chamfer = typeof rp.chamfer === 'number' && rp.chamfer > 0 ? rp.chamfer : 0.375;
          rp.chamferEdge = initEdge;
        }
      });
    }
  }

  if (baseSpec) {
    if (modifiedPartsList && Array.isArray(modifiedPartsList)) {
      const mergedParts = baseSpec.parts.map(originalPart => {
        const update = modifiedPartsList!.find((mp: any) => mp.id === originalPart.id);
        return update ? { ...originalPart, ...update } : originalPart;
      });
      modifiedPartsList.forEach((mp: any) => {
        if (!mergedParts.some(p => p.id === mp.id)) {
          mergedParts.push(mp);
        }
      });
      rawSpec = { ...baseSpec, parts: mergedParts };
    } else if (rawSpec && Array.isArray(rawSpec.parts) && rawSpec.parts.length < baseSpec.parts.length * 0.6) {
      const mergedParts = baseSpec.parts.map(originalPart => {
        const update = rawSpec.parts.find((p: any) => p.id === originalPart.id);
        return update ? { ...originalPart, ...update } : originalPart;
      });
      rawSpec.parts.forEach((p: any) => {
        if (!mergedParts.some(mp => mp.id === p.id)) {
          mergedParts.push(p);
        }
      });
      rawSpec = { ...baseSpec, ...rawSpec, parts: mergedParts };
    }
  }

  if (!rawSpec || !Array.isArray(rawSpec.parts)) {
    throw new Error('Gemini JSON did not contain a valid parts array');
  }

  if (!rawSpec.name || typeof rawSpec.name !== 'string') {
    rawSpec.name = fallbackName
      .replace(/^(let's make|build|design|create|a|an)\s+/i, '')
      .replace(/\b\w/g, c => c.toUpperCase()) || "Custom Wooden Piece";
  }
  rawSpec.units = 'in';

  if (baseSpec?.material && Array.isArray(baseSpec.material)) {
    rawSpec.material = baseSpec.material;
  }

  validateAndSanitizeSpec(rawSpec, baseSpec);

  // For pure feature edits the rule note is authoritative (the LLM's parts were discarded);
  // for structural edits, append it to the LLM's description of the structural change.
  const llmNote: string | undefined = parsed.craftsmanNote || parsed.note || parsed.description;
  const craftsmanNote = ruleNote
    ? (ruleIsStructural && llmNote ? `${llmNote} ${ruleNote}` : ruleNote)
    : llmNote;

  return {
    spec: rawSpec,
    species: parsed.species || rawSpec.species,
    craftsmanNote,
    suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
      ? parsed.suggestedFollowUps
      : (Array.isArray(parsed.suggestions) ? parsed.suggestions : undefined)
  };
}
