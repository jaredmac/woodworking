/**
 * Shared deterministic refinement rules.
 *
 * Both the Gemini agent (as a post-processing safeguard on LLM output) and the offline
 * local woodworker use these pure functions so chamfer and leg-taper behavior is identical
 * regardless of which engine handled the prompt.
 *
 * Each rule is split into:
 *  - detect*Intent(prompt, parts): pure parsing of the user's request against the current model
 *  - apply*Intent(parts, intent):  in-place mutation of a parts array, returning a craftsman note
 */
import { PartDef } from '../types/furniture';

/** Target horizontal board edge(s) for a perimeter chamfer. */
export type ChamferEdge = 'top' | 'bottom' | 'both';
/** Which end of a vertical leg or post is tapered inward. */
export type TaperEnd = 'bottom' | 'top';

/** Outcome returned by applying a deterministic refinement rule to a spec's parts. */
export interface RuleResult {
  applied: boolean;
  note?: string;
  followUps?: string[];
}

// ---------------------------------------------------------------------------
// Part classification helpers
// ---------------------------------------------------------------------------

const NON_TOP_ROLES = new Set(['rail', 'apron', 'stretcher', 'leg', 'side', 'back', 'front', 'bottom', 'shelf', 'roof', 'divider']);

/**
 * True for the tabletop / top panel. Matches by role first; falls back to an id like "top" or
 * "table_top" only when the role is not another structural member (so trestle rails named
 * "frame1_top" are NOT treated as the tabletop).
 */
export const isTopPart = (p: Pick<PartDef, 'id' | 'role'>): boolean => {
  if (p.role === 'top') return true;
  if (p.role && NON_TOP_ROLES.has(p.role)) return false;
  return /(^|_)(table_?)?top($|_)|tabletop/.test(String(p.id || '').toLowerCase());
};

/** True for leg or upright post parts. */
export const isLegPart = (p: Pick<PartDef, 'id' | 'role'>): boolean => {
  const id = String(p.id || '').toLowerCase();
  return p.role === 'leg' || id.includes('leg') || id.includes('post');
};

/** True if any part in the list currently has a chamfer applied. */
export const hasChamfer = (parts: PartDef[]): boolean =>
  parts.some(p => p.shape === 'chamfer' || p.chamfer !== undefined);

/** True if any part in the list currently has a non-identity taper applied. */
export const hasTaper = (parts: PartDef[]): boolean =>
  parts.some(p => p.taper !== undefined && p.taper !== null && p.taper > 0 && Math.abs(p.taper - 1.0) > 0.01);

/** Prompts that also change overall structure; rules then patch the LLM output instead of replacing it. */
export const isStructuralChange = (prompt: string): boolean =>
  /\b(wider|taller|shorter|narrower|deeper|shelf|drawer|door|trestle)\b/i.test(prompt);

// ---------------------------------------------------------------------------
// Chamfer rules (top / bottom undercut / both / remove)
// ---------------------------------------------------------------------------

const REMOVE_WORDS = /\b(eliminate|remove|delete|no|without|rid of|square|flat|plain|straight|undo)\b/i;
const CHAMFER_WORDS = /\b(chamfer|bevel|undercut)\b/i;
const BOTTOM_SIDE = /\b(bottom|underside|underneath|undercut|reverse|swiss|lower\s+edge|under\s+edge|under\s+the\s+(top|tabletop|table))\b/i;
const TOP_SIDE = /\b(top\s+(edge|surface|side|perimeter)|upper\s+(edge|surface|perimeter)|on\s+(the\s+)?top)\b/i;
const BOTH_SIDES = /\b(both\s+(top\s+and\s+bottom|bottom\s+and\s+top|sides|surfaces|edges)|top\s+and\s+bottom|bottom\s+and\s+top|double\s+(chamfer|bevel))\b/i;

/** Resolves which face of a horizontal board a chamfer request refers to. */
export function resolveChamferEdge(prompt: string): ChamferEdge {
  if (!/\b(not|instead\s+of)\b/i.test(prompt) && BOTH_SIDES.test(prompt)) return 'both';
  if (BOTTOM_SIDE.test(prompt)) return 'bottom';
  return 'top';
}

/** Parsed user intent for adding, moving, or removing a perimeter chamfer. */
export type ChamferIntent =
  | { kind: 'none' }
  | { kind: 'remove' }
  | { kind: 'add'; edge: ChamferEdge; size: number; legsOnly: boolean; movedToTop: boolean };

/** Parses a natural-language refinement prompt into a {@link ChamferIntent}. */
export function detectChamferIntent(prompt: string, parts: PartDef[]): ChamferIntent {
  const q = prompt.toLowerCase();
  const existing = hasChamfer(parts);
  const isRemove = REMOVE_WORDS.test(q);

  if (isRemove && (CHAMFER_WORDS.test(q) || (existing && /\b(edge|it|them)\b/i.test(q)))) {
    return { kind: 'remove' };
  }

  const edge = resolveChamferEdge(q);
  const mentionsSide = BOTTOM_SIDE.test(q) || TOP_SIDE.test(q) || BOTH_SIDES.test(q);
  const isAddOrMove = !isRemove && (/\b(chamfer|bevel|undercut|swiss\s+edge)\b/i.test(q) || (existing && mentionsSide));
  if (!isAddOrMove) return { kind: 'none' };

  const sizeMatch = q.match(/(\d+(\.\d+)?)\s*(inch|inches|in|")/);
  const size = sizeMatch ? Math.min(1.5, Math.max(0.2, parseFloat(sizeMatch[1]))) : 0.375;
  const legsOnly = /\b(leg|legs|post|posts)\b/i.test(q) && !/\b(top|table|perimeter|edge)\b/i.test(q) && !BOTTOM_SIDE.test(q);
  const movedToTop = edge === 'top' && existing && TOP_SIDE.test(q);

  return { kind: 'add', edge, size, legsOnly, movedToTop };
}

/** Mutates `parts` in place to satisfy a {@link ChamferIntent} and returns a craftsman note. */
export function applyChamferIntent(parts: PartDef[], intent: ChamferIntent): RuleResult {
  if (intent.kind === 'none') return { applied: false };

  if (intent.kind === 'remove') {
    let removed = 0;
    parts.forEach(p => {
      if (p.shape === 'chamfer' || p.chamfer !== undefined) {
        p.shape = 'box';
        delete p.chamfer;
        delete p.chamferEdge;
        removed++;
      }
    });
    return {
      applied: true,
      note: removed > 0
        ? `Restored crisp 90° square edges along the perimeter, eliminating the chamfer.`
        : `The edges are already crisp 90° square edges; there was no chamfer to remove.`,
      followUps: ["Add an undercut bevel on the bottom", "Make it 6 inches wider", "Taper the legs", "Change wood to Walnut"]
    };
  }

  let count = 0;
  parts.forEach(p => {
    if (intent.legsOnly ? isLegPart(p) : isTopPart(p)) {
      p.shape = 'chamfer';
      p.chamfer = intent.legsOnly ? 0.25 : intent.size;
      if (!intent.legsOnly) p.chamferEdge = intent.edge;
      count++;
    }
  });

  if (count === 0 && parts.length > 0 && !intent.legsOnly) {
    parts[0].shape = 'chamfer';
    parts[0].chamfer = intent.size;
    parts[0].chamferEdge = intent.edge;
  }

  let note: string;
  if (intent.legsOnly) {
    note = `Planed a 45° craftsman chamfer along all ${count} leg posts.`;
  } else if (intent.edge === 'bottom') {
    note = `Planed an undercut bevel around the bottom perimeter of the tabletop, keeping the top surface full-width and crisp while lightening the visual profile.`;
  } else if (intent.edge === 'both') {
    note = `Planed 45° perimeter chamfers along both the top and bottom edges of the tabletop.`;
  } else if (intent.movedToTop) {
    note = `Moved the 45° perimeter chamfer to the top edge of the tabletop while keeping the underside flush.`;
  } else {
    note = `Planed a 45° top perimeter edge chamfer around the upper rim of the tabletop while keeping the underside flush.`;
  }

  return {
    applied: true,
    note,
    followUps: [
      intent.edge === 'bottom' ? "Move chamfer to the top edge" : "Put the chamfer on the bottom instead",
      "Eliminate the chamfer",
      "Make it 6 inches wider",
      "Change wood to Walnut"
    ]
  };
}

// ---------------------------------------------------------------------------
// Leg taper rules (taper down / taper up / flip / remove)
// ---------------------------------------------------------------------------

/** Default inward scale ratio applied when tapering legs without an explicit ratio. */
export const DEFAULT_TAPER_RATIO = 0.55;

const UNTAPER = /\b(untaper|remove\s+(the\s+)?taper|eliminate\s+(the\s+)?taper|no\s+taper|without\s+taper|straight\s+legs?|square\s+legs?)\b/i;
const FLIP_WORDS = /\b(reverse|flip|invert|other\s+direction|opposite\s+direction|other\s+way|opposite\s+way|upside\s+down|backwards|wrong\s+way)\b/i;
const DIRECTION_CHANGE = /\b(upside\s+down|wrong\s+way|wrong\s+direction|backwards|other\s+direction|opposite\s+direction|other\s+way|reverse|flip|invert|(smaller|narrower|thinner|larger|wider|bigger|thicker)\s+(end\s+)?(at|towards?|near|on)\s+(the\s+)?(bottom|top|floor|foot|base))\b/i;
const NEGATION = /\b(not|no|don't|dont|wrong|upside\s+down|backwards|incorrect|fix|correct|instead\s+of)\b/i;
const SMALLER_AT_TOP = /\b((smaller|narrower|thinner|skinnier)\s+(end\s+)?(at|towards?|near|on)\s+(the\s+)?top|(larger|wider|bigger|thicker|heavier|broader)\s+(end\s+)?(at|towards?|near|on)\s+(the\s+)?(bottom|floor|base|foot)|taper(ed|s|ing)?\s+(the\s+)?(legs?\s+)?(up|upward|upwards|towards?\s+(the\s+)?top|to\s+(the\s+)?top))\b/i;
const SMALLER_AT_BOTTOM = /\b((smaller|narrower|thinner|skinnier)\s+(end\s+)?(at|towards?|near|on)\s+(the\s+)?(bottom|floor|base|foot)|(larger|wider|bigger|thicker|heavier|broader)\s+(end\s+)?(at|towards?|near|on)\s+(the\s+)?top|taper(ed|s|ing)?\s+(the\s+)?(legs?\s+)?(down|downward|downwards|towards?\s+(the\s+)?(bottom|floor|foot|base)|to\s+(the\s+)?(bottom|floor|foot|base)))\b/i;

/** Parsed user intent for tapering legs downward, upward, flipping direction, or removing taper. */
export type TaperIntent =
  | { kind: 'none' }
  | { kind: 'remove' }
  | { kind: 'add'; end: TaperEnd };

/** Parses a natural-language refinement prompt into a {@link TaperIntent}. */
export function detectTaperIntent(prompt: string, parts: PartDef[]): TaperIntent {
  const q = prompt.toLowerCase();
  if (UNTAPER.test(q)) return { kind: 'remove' };

  const existing = hasTaper(parts);
  const directionChange = existing && DIRECTION_CHANGE.test(q) && !/\b(chamfer|bevel|tabletop)\b/i.test(q);
  if (!/\b(taper|tapered|tapering)\b/i.test(q) && !directionChange) return { kind: 'none' };

  const currentlyLargerAtBottom = parts.some(
    p => isLegPart(p) && (p.taperEnd === 'top' || (p.taper !== undefined && p.taper > 1.0))
  );
  const negated = NEGATION.test(q);

  let end: TaperEnd = 'bottom';
  if (SMALLER_AT_BOTTOM.test(q)) end = 'bottom';
  else if (SMALLER_AT_TOP.test(q)) end = negated ? 'bottom' : 'top';
  else if (FLIP_WORDS.test(q)) end = currentlyLargerAtBottom ? 'bottom' : 'top';

  return { kind: 'add', end };
}

/**
 * Applies a taper intent to leg parts.
 * Removal writes `taper = 0` (an explicit "no taper" sentinel) so the spec sanitizer does not
 * re-inherit the previous taper from the base spec; callers may delete it afterwards.
 */
export function applyTaperIntent(parts: PartDef[], intent: TaperIntent): RuleResult {
  if (intent.kind === 'none') return { applied: false };

  const legs = parts.filter(isLegPart);

  if (intent.kind === 'remove') {
    legs.forEach(p => {
      p.taper = 0;
      delete p.taperEnd;
      delete p.taperLength;
      delete p.taperFaces;
      if (p.shape === 'gable') p.shape = 'box';
    });
    return {
      applied: true,
      note: `Restored the legs to straight, untapered full-width craftsman posts.`,
      followUps: ["Taper the legs", "Make it 6 inches wider", "Change wood to Walnut"]
    };
  }

  legs.forEach(p => {
    p.taper = DEFAULT_TAPER_RATIO;
    p.taperEnd = intent.end;
    if (p.shape === 'gable') p.shape = 'box';
  });

  if (legs.length === 0) return { applied: false };

  return {
    applied: true,
    note: intent.end === 'top'
      ? `Tapered all ${legs.length} legs upward so the wider base sits at the floor and narrows toward the top.`
      : `Tapered all ${legs.length} legs downward from full stock width at the top joinery down to a slim 55% foot at the floor.`,
    followUps: [
      intent.end === 'top' ? "Taper legs with smaller end at the bottom" : "Taper legs in the other direction",
      "Remove the leg taper",
      "Make it 6 inches wider",
      "Change wood to Cherry"
    ]
  };
}

/** Removes the `taper = 0` sentinel left by applyTaperIntent for specs that skip sanitization. */
export function stripTaperSentinels(parts: PartDef[]): void {
  parts.forEach(p => {
    if (p.taper === 0) delete p.taper;
  });
}
