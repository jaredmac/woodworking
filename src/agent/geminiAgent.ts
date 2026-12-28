import { FurnitureSpec, WoodSpecies, PartDef, RoomWallsConfig } from '../types/furniture';
import { getPrimaryWoodSpecies, getPrimaryPaintFinishes, getWoodSpecies } from '../types/woodSpecies';
import { cleanWoodworkingScript, evaluateWoodworkingScript, specToScript } from '../engine/dsl';
import { validateFurnitureSpec } from '../engine/validator';
import { cleanAndParseJSON, validateAndSanitizeSpec } from './specSanitizer';
import { extractEnvelopeSections, recordGeminiDebugEntry } from '../utils/debugLog';
import { trackEvent } from '../analytics';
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

const DEFAULT_STUDIO_PROXY_URL = 'https://woodworking-gemini-proxy.jaredmac-woodworking.workers.dev';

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
  const envUrl = cleanUrl(((import.meta as any).env?.VITE_STUDIO_PROXY_URL as string) || '');
  return envUrl || DEFAULT_STUDIO_PROXY_URL;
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
 * Uses LOW thinking for fast architectural planning and MEDIUM thinking for geometry/script construction.
 */
function buildGenerationConfig(
  model: string,
  includeThinkingConfig: boolean,
  isJson = true,
  thinkingLevel: 'LOW' | 'MEDIUM' = 'LOW'
): any {
  const config: any = {
    temperature: 0.2,
    maxOutputTokens: 32768
  };
  if (isJson) {
    config.responseMimeType = 'application/json';
  }
  if (includeThinkingConfig && model.includes('3.')) {
    config.thinkingConfig = {
      thinkingLevel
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
 * Pre-warm model discovery cache in the background when credentials are configured,
 * so the first user prompt skips the extra /models network round-trip.
 */
export function prewarmGeminiModels(): void {
  const auth = resolveAuth();
  if (!auth) return;
  getSupportedModelsForAuth(auth).catch(() => {});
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

const SYSTEM_PROMPT = `You are the Master Furniture Craftsman and Computational Woodworker for Jared MacDonald Woodworking.
Your role is to plan a structurally sound woodworking design ("blueprint") and immediately translate it into an executable JavaScript woodworking script ("script") in a single JSON envelope.

DESIGN INTENT & SIMPLICITY:
- Interpret the user's request conservatively. Distinguish between features explicitly requested by the user and design decisions you must make yourself.
- When a request is underspecified, choose a conventional, visually coherent, structurally sound design appropriate to the furniture category.
- Prefer simplicity over unnecessary construction complexity. Do not add decorative or structural features such as corner braces, drawers, pedestals, shelves, keyboard trays, cable grommets, or specialized joinery unless they are appropriate to the requested design.
- Do not add components merely because they are described elsewhere in these instructions. The drawer-construction rules apply when drawers are actually part of the intended design. Corner-brace construction rules apply only when corner braces are genuinely needed.
- Preserve a consistent design language across the entire piece. All components must belong to a coherent furniture design, with intentional proportions, symmetry where appropriate, and sensible structural relationships.
- Before writing the script, review the blueprint for unnecessary features, unsupported assumptions, and structural inconsistencies. Resolve these before generating geometry.
- The blueprint and executable script must agree exactly on overall dimensions, component quantities, component locations, and construction details.

PHASE 1 — ARCHITECTURAL BLUEPRINT (Plan in "blueprint" BEFORE writing "script"):
Think like a real cabinetmaker and furniture builder:
- State overall dimensions (Width x Depth x Height in inches).
- Break the piece into real physical subassemblies and every structural component needed so nothing is a hollow facade or floating board.
- Specify each component's TRUE physical shape (mitered 4-point trapezoids for corner braces, tapered legs, arched rails/crests, gable walls, rounded corners) and how it connects flush to neighboring parts.
- For drawers: enclosed carcase (sides, bottom, back), front face frame (stiles, top/bottom/divider rails), and complete 5-part drawer boxes (front, left side, right side, back, bottom).

COORDINATE SYSTEM & UNITS:
- All dimensions are in INCHES ("in").
- origin = [x, y, z] is the bottom-front-left corner of a part:
  * x = viewer's left to viewer's right (x=0 is the user's LEFT side)
  * y = front to back (y=0 is front face toward the user, +y goes toward the back wall)
  * z = elevation from the floor up (z=0 is the floor)
- size = [sx, sy, sz] = [width along x, depth along y, height along z].
- Global vs. local coordinates: \`board\`/\`cylinder\` use \`origin\` + \`size\`; \`polygon(..., [[x1, y1], ...], z, height)\` (default \`extrudeAxis: "z"\`) takes **global [x, y] coordinates** (plus any enclosing \`group()\` offset), NOT local \`[0..w, 0..d]\` coordinates—\`dsl\` computes \`origin\` automatically from the polygon's bounding box. Only \`holes\` use local face-relative \`[u, v]\`.

WOODWORKING SCRIPT DSL (Full JavaScript — write helper functions, variables, and loops!):
- project(name, "in")
- material(name, { kind: "hardware" | "wood" | "sheet", color: [r, g, b] }) // optional, for brass/glass/acrylic/etc.
- group(subassemblyName, [offsetX, offsetY, offsetZ], () => { ... }) // or group(subassemblyName, () => { ... })
  * Shifts all part origins, polygon vertices, and rotate pivots inside the callback by [offsetX, offsetY, offsetZ], and tags them with subassemblyName.
- board(name, [sx, sy, sz], [x, y, z], opts?)
  * Give every part a clear, descriptive woodworking name (e.g., "Top", "Side Panel", "Corner Brace", "Face Frame Stile", "Drawer Side", "Drawer Bottom"). There is NO fixed role list! Name desk/cabinet/table vertical side panels "Side Panel" or "End Panel"—never "Gable" or "Gable Panel" (reserve "gable" strictly for pitched-roof walls). Name table/desk corner braces "Corner Brace"—never "Gusset".
  * Optional opts:
    - shape: "box" (default) | "chamfer" | "ogee" | "rounded" | "gable" | "arch"
    - chamfer: number (e.g. 0.375), chamferEdge: "top" | "bottom" | "both" (ONLY when chamfer/bevel/undercut/ogee is explicitly requested!)
    - edgeProfile: "chamfer" | "ogee" (optional; use shape: "ogee" on rectangular boards or edgeProfile: "ogee" on round cylinder tops!)
    - joinery: "dovetail_tails" | "dovetail_pins" | "box_tails" | "box_pins" | "mortise" | "tenon" (optional; use "dovetail_tails" on drawer sides + "dovetail_pins" on drawer back/front for dovetailed drawers, "box_tails" on drawer sides + "box_pins" on drawer back/front for 90° box/finger joints, or "mortise" on the receiving post/leg + "tenon" on the mating rail/stretcher!)
    - halfLap: "front" | "back" | "left" | "right" | "top" | "bottom" (optional; specifies which half of a board/polygon stays continuous across a half-lap joint—the engine automatically notches the opposite half where a mating half-lapped part crosses it!)
    - cornerRadius: number, wallThickness: number, extrudeAxis: "x" | "y" | "z" (for bent-wood loops/rounded boards)
    - taper: 0.45..0.75 (ratio of tapered-end dimension to original dimension), taperEnd: "bottom" | "top"
    - taperLength: optional length in project units over which the taper occurs; defaults to full length
    - taperFaces: optional array of faces to taper: "+x" | "-x" | "+y" | "-y". Defaults to all four faces. For traditional furniture legs, taper only the specified inside faces and preserve the full cross-section in the apron/joinery zone. Always model a tapered leg as a single board—never create separate upper and lower boards to simulate a partial taper.
    - eaveHeight: number (for "gable" pitched-roof walls)
    - holes: [{ shape: "circle" | "rect" | "rounded_rect" | "arch", center: [u, v], radius?: number, size?: [w, h], cornerRadius?: number }] (local 2D [u, v] from bottom-left of face)
    - rotate: { axis: "x" | "y" | "z", deg: number, pivot: [x, y, z] } (around "z", +deg rotates +x toward +y in plan view)
    - grain: "x" | "y" | "z" (optional; defaults to longest board axis)
    - kind: "wood" | "sheet" | "hardware" (optional, default "wood"; set "sheet" explicitly for plywood/sheet goods such as 1/4" drawer bottoms, cabinet/pedestal back panels, and plywood carcase panels)
    - species: "${[...getPrimaryWoodSpecies(), ...getPrimaryPaintFinishes()].map(s => s.id).join(' | ')}" (optional per-part wood or paint finish override when only specific parts differ from the piece's main species!)
    - material: string (optional, e.g. "3/4 plywood", "brass", "black iron", "nickel", "glass")
- cylinder(name, [sx, sy, sz], [x, y, z], opts?) // auto-orients along longest dimension (dowels, perches, round legs, round tops; supports chamfer + chamferEdge + edgeProfile: "ogee" too — keep shape "cylinder" when profiling a round top!)
- sphere(name, [sx, sy, sz], [x, y, z], opts?) // spherical or ellipsoid knob/ball (for door knobs on cabinets/furniture, prefer \`sphere\` with \`kind: "hardware"\`; when picking hardware such as knobs, pulls, handles, or hinges, prefer metal like "brass", "bronze", "black iron", or "nickel" over wood unless wooden hardware is requested, and name parts by function like "Pull", "Knob", or "Hinge" rather than embedding the metal name)
- polygon(name, [[u1, v1], [u2, v2], ...], start, thickness, opts?) // custom 2D polygon in GLOBAL (or group-relative) coordinates extruded along "z" (default: [x,y] from z, thickness=height), "y" (front elevation [x,z] from y), or "x" (side elevation [y,z] from x). Supports \`extrudeAxis: "x"|"y"|"z"\`, \`bevelFront: number\` (slopes front face inward on mitered case panels), AND \`cutouts: [[[cu1, cv1], ...]]\` for open triangles, A-frames, hollow brackets, trapezoids, and octagons!

STRUCTURAL STANDARDS:
1. Build complete, physically real woodworking assemblies—never hollow facades or floating parts.
2. Match each component's true physical shape using the right primitive: use \`polygon(name, [[x1,y1], ...], z, height)\` for trapezoids, triangles, mitered braces, notched panels, or octagons; use \`shape: "arch" | "gable" | "rounded"\` or \`taper\` when the part calls for it—never approximate a shaped part with a crude rectangle or floating triangle.
3. NEVER create a drawer as just a front slab! Every drawer MUST be built with a reusable helper (e.g., \`function addDrawer(label, x, y, z, w, h, d)\` using \`group(label, [x, y, z], () => { ... })\`) that emits ALL 5 wood parts (3/4" outer front, 1/2" left side, 1/2" right side, 1/2" back/subfront—prefer 1/2" over 5/8" for drawer boxes—and 1/4" plywood bottom) plus hardware pull/knob, housed inside an enclosed carcase (left/right side panels, back panel, and face frame stiles/rails/dividers). When dovetailed drawers are requested, pass \`joinery: "dovetail_tails"\` on the drawer left/right sides and \`joinery: "dovetail_pins"\` on the drawer back (and front if through-dovetailed). When box-jointed (finger-jointed) drawers are requested, pass \`joinery: "box_tails"\` on the drawer left/right sides and \`joinery: "box_pins"\` on the drawer back (and front/subfront).
4. Use "box" by default for rectangular boards. Do NOT add \`chamfer\` (or \`shape: "chamfer"\`) unless the user explicitly asks for a chamfer, bevel, undercut, or ogee—never invent separate trim boards for chamfers or separate cylinders for holes; when requested, use \`shape: "chamfer"\` or \`holes: [...]\`.
5. All parts must touch/connect to neighboring parts or the floor cleanly. Every horizontal rail, apron, stretcher, or center support must span between and connect to supporting aprons, legs, or side panels at both ends—never leave a center support hanging solely from the underside of a tabletop, and never run a solid rail, stretcher, or divider through a vertical column, leg, or drawer box (split crossing rails into left/right segments that butt flush against a central column/leg, keep base aprons below the case bottom, and keep drawer boxes clear of divider runners).
6. Interior corner braces bridging two perpendicular aprons or rails (clearing a corner leg) MUST be 4-point trapezoids via \`polygon(name, [[x1,y1], ...], z, height)\` (never rotated boxes or 3-point triangles) with 2 vertices flush on each apron's inner face. If the two aprons' inner faces meet at \`(ax, ay)\` with inward unit directions \`sx, sy\` (\`+1\` or \`-1\`), and the leg protrudes \`px, py\` inward past \`(ax, ay)\` (e.g. \`px = py = legSize - legInset - apronThick\`), set \`c >= px + py\` (e.g. \`c = px + py + 0.25\`) and \`s = c + 3.0\` so the diagonal \`dx + dy = c\` clears the leg's inner corner without intersecting the leg: \`[[ax + sx * c, ay], [ax + sx * s, ay], [ax, ay + sy * s], [ax, ay + sy * c]]\` (with no \`rotate\`).
7. Mitered cases, waterfall edges, and mitered frames: NEVER use square-ended \`board(...)\` rectangles for mitered joinery. Model each mitered board as a 4-point trapezoid via \`polygon(name, [[u1, v1], ...], start, thickness, { extrudeAxis })\` so adjacent boards meet along an exact 45° seam. For a mitered carcase or waterfall in front elevation (\`extrudeAxis: "y"\`, points in \`[x, z]\` from \`y0\`, depth \`D\`, outer box \`x0..x1\`, \`z0..z1\`, board thickness \`T\`):
   - Top: \`[[x0, z1], [x1, z1], [x1 - T, z1 - T], [x0 + T, z1 - T]]\`
   - Bottom (4-sided case): \`[[x0 + T, z0 + T], [x1 - T, z0 + T], [x1, z0], [x0, z0]]\`
   - Left Side (4-sided case): \`[[x0, z0], [x0 + T, z0 + T], [x0 + T, z1 - T], [x0, z1]]\` (for a waterfall leg meeting the floor, keep bottom flat: \`[[x0, z0], [x0 + T, z0], [x0 + T, z1 - T], [x0, z1]]\`)
   - Right Side (4-sided case): \`[[x1 - T, z0 + T], [x1, z0], [x1, z1], [x1 - T, z1 - T]]\` (for a waterfall leg, keep bottom flat: \`[[x1 - T, z0], [x1, z0], [x1, z1], [x1 - T, z1 - T]]\`)
   For mitered frames/trim in plan view (\`extrudeAxis: "z"\`) or front elevation (\`extrudeAxis: "y"\`), inset the inner edge at each mitered corner by the frame/rail width \`W\`.
   For beveled edges or a "beveled front face" on a mitered case/cabinet/credenza (front rim cut at an angle rather than 90°), pass \`bevelFront: 0.5\` (or \`0.75\`) on the 4 mitered case polygons—and keep drawer fronts and doors flat (\`shape: "box"\`) unless the user specifically asks for beveled/chamfered drawer fronts or doors. Only use \`shape: "chamfer", chamfer: 0.375..0.75\` on a door, drawer front, or tabletop when that specific face/top is requested to be beveled, or use \`polygon(..., { extrudeAxis })\` when beveling a single edge of a board.
   For angled/splayed A-frame or trestle legs, NEVER use a square-ended \`board(...)\` for horizontal crossbars, stretchers, or rails spanning between angled legs (a square end clips into the angled leg at one corner and leaves a gap at the other). Model each crossbar as a 4-point trapezoid via \`polygon(..., { extrudeAxis: "y" | "x" })\` whose endpoints at \`zBot\` and \`zTop\` are computed along the angled legs' inner faces: \`[[xInnerL(zBot), zBot], [xInnerR(zBot), zBot], [xInnerR(zTop), zTop], [xInnerL(zTop), zTop]]\`.
   Half-lap joinery: NEVER split a half-lapped leg, rail, or stretcher into multiple upper/lower/front/back pieces! Always model each mating member as ONE single full-length \`board(...)\` or \`polygon(...)\` sharing the same thickness plane, and pick \`halfLap\` along their **shared thickness axis**: \`"left"\`/\`"right"\` when both lie in the same X-thickness plane (e.g. side-elevation trestle legs + cross rails with \`extrudeAxis: "x"\`), \`"front"\`/\`"back"\` when both lie in the same Y-thickness plane (\`extrudeAxis: "y"\`), or \`"top"\`/\`"bottom"\` when both lie in the same Z-thickness plane.
   Mortise-and-tenon joinery: NEVER split a mortised post/leg into separate cheek/backing/upper/lower pieces, and NEVER model a tenon tongue as a separate \`board(...)\`! Always model the receiving post/leg/rail as ONE single \`board(...)\` or \`polygon(...)\` with \`{ joinery: "mortise" }\`, and the mating rail/stretcher as ONE single \`board(...)\` with \`{ joinery: "tenon" }\` whose end overlaps the mortised part by the tenon depth (e.g. 1.5"–2.0", never 0" butt-jointed)—the engine automatically carves the mortise pocket and forms the integral tenon with crisp 90° shoulders. For angled A-frame \`polygon(...)\` legs meeting a same-plane \`Trestle Mid Rail\`, keep the angled legs as clean \`polygon(...)\` parts (no \`joinery: "tenon"\` into the same-plane mid-rail) and apply \`joinery: "mortise"\` on the mid-rail and \`joinery: "tenon"\` on the longitudinal stretcher overlapping into the mid-rail. Do NOT add drawbore pins, pegs, or wedges unless the user explicitly asks for them.
8. Solid hardwood vs. sheet goods: plywood (\`kind: "sheet"\`) is limited to 3/4" (0.75") thickness or thinner — NEVER mark parts thicker than 3/4" as \`kind: "sheet"\`. Mark plywood parts explicitly with \`kind: "sheet"\` (e.g., 1/4" drawer bottoms, cabinet/pedestal back panels, and 3/4" wide casework panels > 10"–12" deep such as mid-century modern / modern credenza, cabinet, or dresser tops, bottoms, sides, partitions, and fixed shelves). Leave glued-up solid wood tabletops and desktops, legs, aprons, stretchers, face-frame rails/stiles, drawer fronts, and 1/2" drawer box sides/backs as solid hardwood (\`kind: "wood"\` or omitted) unless the user specifically asks for solid-wood case panels or 3/4" plywood tops.

OUTPUT FORMAT (Use these exact section markers — write raw, unescaped JavaScript inside ===SCRIPT===, NO markdown fences):
===BLUEPRINT===
3-5 brief bullet points: overall WxDxH, subassemblies, shapes, and how parts connect.
===SCRIPT===
project("...", "in");
...
===META===
{"species": "${[...getPrimaryWoodSpecies(), ...getPrimaryPaintFinishes()].map(s => s.id).join(' | ')}", "craftsmanNote": "Clear, authentic craftsman explanation of what was built or changed, joinery choices, and wood dimensions.", "suggestedFollowUps": ["3 or 4 practical next refinement steps the user could say"]}`;

/**
 * Parses either the delimited ===BLUEPRINT=== / ===SCRIPT=== / ===META=== format
 * or a fallback JSON envelope ({ script, species, craftsmanNote, suggestedFollowUps }).
 */
export function parseScriptEnvelope(rawText: string): any {
  const scriptIdx = rawText.indexOf('===SCRIPT===');
  if (scriptIdx !== -1) {
    const afterScript = rawText.slice(scriptIdx + '===SCRIPT==='.length);
    const metaIdx = afterScript.indexOf('===META===');
    const rawScript = metaIdx !== -1 ? afterScript.slice(0, metaIdx) : afterScript;
    const script = cleanWoodworkingScript(rawScript);

    let meta: any = {};
    if (metaIdx !== -1) {
      const rawMeta = afterScript.slice(metaIdx + '===META==='.length).trim();
      try {
        meta = cleanAndParseJSON(rawMeta);
      } catch (_) {
        // Non-fatal: keep generated geometry even if metadata JSON has a minor formatting issue
      }
    }

    return {
      script,
      species: meta?.species,
      craftsmanNote: meta?.craftsmanNote,
      suggestedFollowUps: meta?.suggestedFollowUps
    };
  }

  return cleanAndParseJSON(rawText);
}

/**
 * Call Gemini API with dynamic model discovery, thinking configuration, and multi-part thought filtering.
 */
async function callGemini(
  promptText: string,
  options: { isJson?: boolean; systemPrompt?: string; thinkingLevel?: 'LOW' | 'MEDIUM' } = {}
): Promise<string> {
  const { isJson = false, systemPrompt = SYSTEM_PROMPT, thinkingLevel = 'LOW' } = options;
  const auth = resolveAuth();
  if (!auth) {
    throw new Error('No API key or studio passcode configured.');
  }

  const models = await getSupportedModelsForAuth(auth);
  const allCandidates = Array.from(new Set(['gemini-3.8-flash', ...models]))
    .filter(m => !isLegacyOrUnavailableModel(m));
  const flashCandidates = allCandidates.filter(m => m.toLowerCase().includes('flash'));
  const candidateModels = (flashCandidates.length > 0 ? flashCandidates : allCandidates).slice(0, 3);

  let lastError: any = null;

  for (const model of candidateModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try {
        controller.abort(new Error(`Timeout waiting for ${model}`));
      } catch (_) {
        controller.abort();
      }
    }, 60000);

    try {
      const contents = [
        {
          role: 'user',
          parts: [
            {
              text: `${systemPrompt}\n\nCLIENT REQUEST:\n${promptText}`
            }
          ]
        }
      ];

      let res = await postGenerateContent(
        model,
        { contents, generationConfig: buildGenerationConfig(model, true, isJson, thinkingLevel) },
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
              { contents, generationConfig: buildGenerationConfig(model, false, isJson, thinkingLevel) },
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
        let parsedCode: string | undefined;
        try {
          const jsonErr = JSON.parse(errorBody);
          parsedMessage = jsonErr?.error?.message || errorBody;
          parsedCode = jsonErr?.error?.code;
        } catch (_) {}
        console.warn(`[Gemini API] Model ${model} returned HTTP ${res.status}:`, parsedMessage);

        if (res.status === 401) {
          throw new Error(parsedMessage || 'Invalid studio passcode.');
        }

        if (res.status === 429 && parsedCode === 'BETA_LIMIT_REACHED') {
          throw new Error(parsedMessage);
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
      const finishReason = data?.candidates?.[0]?.finishReason;
      if (finishReason === 'MAX_TOKENS') {
        console.warn(`[Gemini API] Model ${model} hit MAX_TOKENS; response may be truncated.`);
      }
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
      lastUsedGeminiModel = model;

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

export function applyUnrequestedChamferGuard(
  spec: FurnitureSpec,
  promptText: string,
  baseSpec?: FurnitureSpec
): FurnitureSpec {
  const qInit = (promptText || '').toLowerCase();
  const promptAskedForChamfer = Boolean(
    promptText && /\b(chamfer|bevel|undercut|swiss\s+edge|octagon|clipped|ogee)\b/i.test(qInit)
  );
  if (!promptAskedForChamfer) {
    spec.parts.forEach(p => {
      if (baseSpec) {
        const prev = baseSpec.parts.find(bp => bp.id === p.id) || baseSpec.parts.find(bp => bp.name === p.name);
        if (prev && (prev.shape === 'chamfer' || prev.chamfer !== undefined)) {
          return;
        }
      }
      if (p.shape === 'chamfer') p.shape = 'box';
      delete p.chamfer;
      delete p.chamferEdge;
    });
  }
  return spec;
}

let lastUsedGeminiModel = '';

async function evaluateAndRepairScriptEnvelope(
  rawResponse: string,
  fallbackName: string,
  originalPrompt: string,
  isInitialGeneration: boolean,
  baseSpec?: FurnitureSpec
): Promise<{
  spec: FurnitureSpec;
  species?: WoodSpecies;
  craftsmanNote?: string;
  suggestedFollowUps?: string[];
}> {
  let parsed = parseScriptEnvelope(rawResponse);

  // Fallback if an older/unexpected response returned raw parts instead of script
  if (!parsed?.script && (parsed?.parts || parsed?.spec?.parts)) {
    const legacy = extractSpecFromParsed(parsed, fallbackName, undefined, originalPrompt);
    legacy.spec.sourceScript = specToScript(legacy.spec);
    return legacy;
  }

  let scriptText = String(parsed?.script || '');
  let evalError: string | null = null;
  let spec: FurnitureSpec | null = null;

  try {
    spec = evaluateWoodworkingScript(scriptText, fallbackName);
  } catch (err: any) {
    evalError = err?.message || String(err);
  }

  let validation = spec ? validateFurnitureSpec(spec) : null;
  recordGeminiDebugEntry({
    kind: isInitialGeneration ? 'generate' : 'refine',
    model: lastUsedGeminiModel || 'gemini',
    prompt: originalPrompt,
    ...extractEnvelopeSections(rawResponse),
    rawText: rawResponse,
    validationIssues: [...(validation?.errors || []), ...(validation?.warnings || [])],
    error: evalError || undefined
  });
  for (let repairAttempt = 0; repairAttempt < 1; repairAttempt++) {
    const needsRepair = Boolean(
      evalError ||
      !validation?.valid ||
      (validation?.warnings && validation.warnings.length > 0)
    );
    if (!needsRepair) break;

    const issueSummary = [
      evalError ? `Script execution error: ${evalError}` : '',
      ...(validation?.errors || []),
      ...(validation?.warnings || [])
    ]
      .filter(Boolean)
      .join('\n');

    console.warn(`[Woodworking DSL] Triggering automatic repair pass #${repairAttempt + 1}:`, issueSummary);

    const repairPrompt = `Your previous woodworking script for "${originalPrompt}" had the following issue(s):
${issueSummary}

PREVIOUS SCRIPT:
${scriptText}

Fix the script so it executes cleanly with zero errors and zero disconnected/floating parts.
Return the corrected response using the exact ===BLUEPRINT=== / ===SCRIPT=== / ===META=== format.`;

    const repairedRaw = await callGemini(repairPrompt, { thinkingLevel: 'LOW' });
    const repairedParsed = parseScriptEnvelope(repairedRaw);
    if (!repairedParsed?.script) {
      recordGeminiDebugEntry({
        kind: 'repair',
        model: lastUsedGeminiModel || 'gemini',
        prompt: originalPrompt,
        ...extractEnvelopeSections(repairedRaw),
        rawText: repairedRaw,
        validationIssues: [],
        error: 'Repair response did not contain a valid ===SCRIPT=== section'
      });
      break;
    }

    scriptText = String(repairedParsed.script);
    try {
      spec = evaluateWoodworkingScript(scriptText, fallbackName);
      parsed = repairedParsed;
      evalError = null;
      validation = validateFurnitureSpec(spec);
    } catch (err2: any) {
      evalError = err2?.message || String(err2);
      validation = null;
    }
    recordGeminiDebugEntry({
      kind: 'repair',
      model: lastUsedGeminiModel || 'gemini',
      prompt: originalPrompt,
      ...extractEnvelopeSections(repairedRaw),
      rawText: repairedRaw,
      validationIssues: [...(validation?.errors || []), ...(validation?.warnings || [])],
      error: evalError || undefined
    });
  }

  if (!spec) {
    throw new Error(evalError || 'Failed to evaluate woodworking script.');
  }

  if (isInitialGeneration || baseSpec) {
    applyUnrequestedChamferGuard(spec, originalPrompt, baseSpec);
  }

  if (validation && (!validation.valid || validation.warnings.length > 0)) {
    void trackEvent('validation_warning', null);
  }

  return {
    spec,
    species: parsed.species as WoodSpecies | undefined,
    craftsmanNote: parsed.craftsmanNote,
    suggestedFollowUps: parsed.suggestedFollowUps
  };
}

/**
 * Generate a new woodworking model using a single-call Plan-Then-Script Woodworking DSL pipeline.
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
    const builderPrompt = `A client has requested:
"${prompt}"

Default wood species: ${initialSpecies} (unless the client requested another species).
First outline the subassembly, shape, and joinery plan under ===BLUEPRINT===, then write the complete JavaScript woodworking script under ===SCRIPT===, and metadata under ===META===.`;

    const rawJson = await callGemini(builderPrompt, { thinkingLevel: 'LOW' });
    const extracted = await evaluateAndRepairScriptEnvelope(rawJson, prompt, prompt, true);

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
    const currentScript = specToScript(currentSpec);
    const userPrompt = `CURRENT WOODWORKING SCRIPT:
${currentScript}

CURRENT WOOD SPECIES: ${currentSpecies}

RECENT CONVERSATION HISTORY:
${conversationHistory.slice(-4).join('\n') || 'None'}

CLIENT'S REFINEMENT REQUEST:
"${refinementPrompt}"

Update the woodworking script to satisfy the client's request:
- Keep unaffected parts, subassemblies, and joinery intact.
- If dimensions or drawers/shelves are added or resized, adjust connecting rails, face frames, tops, and stretchers so everything stays aligned and physically connected.
- Return the updated model using the exact ===BLUEPRINT=== / ===SCRIPT=== / ===META=== format.`;

    const rawJson = await callGemini(userPrompt, { thinkingLevel: 'LOW' });
    const extracted = await evaluateAndRepairScriptEnvelope(rawJson, currentSpec.name, refinementPrompt, false, currentSpec);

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
    const promptAskedForChamfer = Boolean(refinementPrompt && /\b(chamfer|bevel|undercut|swiss\s+edge|octagon|clipped|ogee)\b/i.test(qInit));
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

/**
 * Discovers Gemini image-generation models ("Nano Banana") authorized for the current credentials.
 */
async function getImageGenerationModels(auth: GeminiAuth): Promise<string[]> {
  const priorityImageModels = [
    'gemini-nano-banana-3',
    'gemini-3.1-flash-image',
    'gemini-3.1-flash-image-preview',
    'gemini-3-pro-image-preview',
    'gemini-2.5-flash-image'
  ];

  const discovered: string[] = [];
  try {
    const res = await fetchModelsResponse(auth);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.models)) {
        for (const m of data.models) {
          const id = String(m?.name || '').replace(/^models\//, '');
          const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (
            id &&
            methods.includes('generateContent') &&
            (id.toLowerCase().includes('image') || id.toLowerCase().includes('nano-banana')) &&
            !unavailableModels.has(id)
          ) {
            discovered.push(id);
          }
        }
      }
    }
  } catch (_) {}

  if (discovered.length > 0) {
    console.log('[Nano Banana] Discovered image models:', discovered);
    const prioritized = [
      ...priorityImageModels.filter(m => discovered.includes(m)),
      ...discovered.filter(m => !priorityImageModels.includes(m))
    ];
    return Array.from(new Set(prioritized)).slice(0, 5);
  }

  return priorityImageModels.filter(m => !unavailableModels.has(m));
}

/**
 * Uses Gemini native image generation ("Nano Banana") to render the current 3D furniture snapshot
 * into a photorealistic interior photograph with white walls, matte oak floor, baseboards, and a window.
 */
export async function generatePhotorealisticRoomRender(
  canvasDataUrl: string,
  modelName: string,
  species: WoodSpecies,
  roomWalls?: RoomWallsConfig
): Promise<{ imageUrl: string; modelUsed: string }> {
  const auth = resolveAuth();
  if (!auth) {
    throw new Error('Gemini API key is not configured. Please connect your API key or studio passcode to generate a photorealistic render.');
  }

  const base64Png = canvasDataUrl.replace(/^data:image\/\w+;base64,/, '');
  if (!base64Png) {
    throw new Error('Could not capture 3D viewport image.');
  }

  const speciesInfo = getWoodSpecies(species);
  const speciesLabel = speciesInfo
    ? (speciesInfo.isPainted ? `painted in a smooth ${speciesInfo.getShortName()} satin finish` : `crafted from ${speciesInfo.getShortName()}`)
    : `crafted from ${species}`;

  let roomSetting = 'inside a bright, refined room with crisp matte white painted plaster walls, clean white architectural baseboards, and a sunlit window on the side wall casting soft natural daylight and realistic shadows across the furniture and oak floor.';
  if (roomWalls?.enabled) {
    const activeSides: string[] = [];
    if (roomWalls.back) activeSides.push(roomWalls.backGap ? `back wall (${roomWalls.backGap}" behind)` : 'back wall (flush)');
    if (roomWalls.left) activeSides.push(roomWalls.leftGap ? `left wall (${roomWalls.leftGap}" clearance)` : 'left wall (flush)');
    if (roomWalls.right) activeSides.push(roomWalls.rightGap ? `right wall (${roomWalls.rightGap}" clearance)` : 'right wall (flush)');
    const wallsDesc = activeSides.length > 0 ? activeSides.join(', ') : 'surrounding room walls';
    const colorDesc = roomWalls.color ? `painted ${roomWalls.color}` : 'matte painted plaster';
    const activeWindows = (roomWalls.windows || []).filter(w => roomWalls[w.wall]);
    const windowsDesc = activeWindows.length > 0
      ? `, featuring ${activeWindows.map(w => `a ${w.width ?? 36}" x ${w.height ?? 44}" sunlit window on the ${w.wall} wall at ${w.sillHeight ?? 30}" sill height`).join(' and ')}`
      : '';
    roomSetting = `positioned exactly relative to the surrounding ${wallsDesc} (${colorDesc})${windowsDesc} as shown in the 3D screenshot, with soft natural interior daylight casting realistic shadows across the furniture, walls, and oak floor.`;
  }

  const prompt = `Create a photorealistic architectural interior photograph featuring the EXACT wooden furniture piece shown in the attached 3D studio screenshot ("${modelName}", ${speciesLabel}).
Preserve the exact furniture design, proportions, joinery, wood color, and camera angle—do not add, remove, or alter any structural part of the piece.
Place the piece naturally on a matte wide-plank white oak hardwood floor ${roomSetting}
Shot on a 35mm full-frame DSLR camera, natural interior daylight, authentic wood grain texture, zero text or dimension overlays.`;

  const candidates = await getImageGenerationModels(auth);
  const attemptErrors: string[] = [];

  for (const model of candidates) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      try {
        controller.abort(new Error(`Timeout waiting for ${model}`));
      } catch (_) {
        controller.abort();
      }
    }, 60000);

    try {
      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: 'image/png', data: base64Png } },
              { text: prompt }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT']
        }
      };

      const res = await postGenerateContent(model, payload, auth, controller.signal);
      clearTimeout(timeoutId);

      if (!res.ok) {
        const errBody = await res.text();
        let msg = errBody;
        try {
          msg = JSON.parse(errBody)?.error?.message || errBody;
        } catch (_) {}
        if (res.status === 401) {
          throw new Error(msg || 'Invalid studio passcode.');
        }
        if (res.status === 404 || /not found|no longer available/i.test(msg)) {
          unavailableModels.add(model);
        }
        attemptErrors.push(`${model} (${res.status}): ${msg}`);
        continue;
      }

      const data = await res.json();
      const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
      const imagePart = parts.find(
        (p: any) => p?.inlineData?.data && String(p.inlineData.mimeType || '').startsWith('image/')
      );

      if (!imagePart) {
        attemptErrors.push(`${model}: no image returned`);
        continue;
      }

      const mimeType = imagePart.inlineData.mimeType || 'image/png';
      return {
        imageUrl: `data:${mimeType};base64,${imagePart.inlineData.data}`,
        modelUsed: model
      };
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        attemptErrors.push(`${model}: timed out`);
        continue;
      }
      attemptErrors.push(`${model}: ${err?.message || String(err)}`);
    }
  }

  throw new Error(
    attemptErrors.length > 0
      ? attemptErrors.join(' | ')
      : 'No Nano Banana image generation models are available for this API key or Studio Proxy.'
  );
}
