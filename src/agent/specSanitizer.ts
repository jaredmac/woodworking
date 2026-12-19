/**
 * LLM response parsing and FurnitureSpec schema sanitization.
 * Pure functions with no network or UI dependencies, so they are directly unit-testable.
 */
import { FurnitureSpec, PartDef } from '../types/furniture';

/**
 * Clean up markdown code blocks and parse JSON safely, tolerating leading/trailing chat text.
 */
export function cleanAndParseJSON(raw: string): any {
  let cleaned = raw.trim();
  const codeBlockMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (codeBlockMatch) {
    cleaned = codeBlockMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch (initialErr) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
      } catch (_) {}
    }
    throw initialErr;
  }
}

/**
 * Validate and sanitize returned spec structure, preserving profiles/segments/rotations from baseSpec when applicable.
 */
export function validateAndSanitizeSpec(spec: any, baseSpec?: FurnitureSpec): void {
  if (!spec || typeof spec !== 'object') {
    throw new Error('Invalid spec: must be an object');
  }
  if (!spec.name || typeof spec.name !== 'string') {
    spec.name = "Custom Furniture Piece";
  }
  spec.units = "in";

  if (!Array.isArray(spec.parts) || spec.parts.length === 0) {
    throw new Error('Spec parts must be a non-empty array');
  }

  const basePartsMap = new Map<string, PartDef>();
  if (baseSpec && Array.isArray(baseSpec.parts)) {
    baseSpec.parts.forEach(bp => {
      if (bp.id) basePartsMap.set(bp.id, bp);
    });
  }

  spec.parts = spec.parts.map((p: any, idx: number) => {
    const id = p.id || `part_${idx + 1}`;
    const basePart = basePartsMap.get(id);
    const role = p.role || basePart?.role || 'wood';
    const origin: [number, number, number] = Array.isArray(p.origin) && p.origin.length >= 3
      ? [Number(p.origin[0]) || 0, Number(p.origin[1]) || 0, Number(p.origin[2]) || 0]
      : (basePart ? [...basePart.origin] : [0, 0, 0]);
    const size: [number, number, number] = Array.isArray(p.size) && p.size.length >= 3
      ? [Math.max(0.125, Number(p.size[0]) || 1), Math.max(0.125, Number(p.size[1]) || 1), Math.max(0.125, Number(p.size[2]) || 1)]
      : (basePart ? [...basePart.size] : [1, 1, 1]);

    const rawShape = p.shape || basePart?.shape;
    const validShapes = ['box', 'cylinder', 'sphere', 'chamfer', 'rounded', 'profile', 'gable', 'arch'];
    const isLegPart = role === 'leg' || id.toLowerCase().includes('leg');
    const resolvedShape = validShapes.includes(rawShape) ? rawShape : 'box';
    const part: PartDef = {
      id,
      role,
      origin,
      size,
      shape: isLegPart && resolvedShape === 'gable' ? 'box' : resolvedShape
    };

    const rawTaper = p.taper !== undefined ? p.taper : basePart?.taper;
    if (rawTaper !== undefined && rawTaper !== null && Number(rawTaper) > 0 && Math.abs(Number(rawTaper) - 1.0) > 0.01) {
      let tVal = Number(rawTaper);
      const minCross = Math.min(size[0], size[1]);
      if (tVal > 1.0) {
        tVal = minCross > 0 && tVal < minCross ? tVal / minCross : 1.0 / tVal;
      }
      part.taper = Math.max(0.35, Math.min(0.85, tVal));
      const rawTaperEnd = p.taperEnd || basePart?.taperEnd;
      part.taperEnd = rawTaperEnd === 'top' ? 'top' : 'bottom';
      const rawTaperLen = p.taperLength !== undefined ? p.taperLength : basePart?.taperLength;
      if (rawTaperLen !== undefined && Number.isFinite(Number(rawTaperLen)) && Number(rawTaperLen) > 0) {
        part.taperLength = Number(rawTaperLen);
      }
      const rawTaperFaces = Array.isArray(p.taperFaces) ? p.taperFaces : basePart?.taperFaces;
      if (Array.isArray(rawTaperFaces) && rawTaperFaces.length > 0) {
        const cleaned = rawTaperFaces.filter((f: any) => f === '+x' || f === '-x' || f === '+y' || f === '-y');
        if (cleaned.length > 0) part.taperFaces = cleaned;
      }
    }

    if (p.eaveHeight !== undefined) part.eaveHeight = Number(p.eaveHeight);
    else if (basePart?.eaveHeight !== undefined) part.eaveHeight = basePart.eaveHeight;

    const rawHoles = Array.isArray(p.holes) ? p.holes : (Array.isArray(p.cutouts) ? p.cutouts : basePart?.holes);
    if (Array.isArray(rawHoles) && rawHoles.length > 0) {
      part.holes = rawHoles
        .filter((h: any) => h && Array.isArray(h.center) && h.center.length >= 2)
        .map((h: any) => ({
          shape: h.shape === 'rect' || h.shape === 'arch' || h.shape === 'rounded_rect' ? h.shape : 'circle',
          center: h.center.map((v: any) => Number(v) || 0) as [number, number] | [number, number, number],
          radius: h.radius !== undefined ? Number(h.radius) : (h.diameter !== undefined ? Number(h.diameter) / 2 : undefined),
          size: Array.isArray(h.size) && h.size.length >= 2 ? [Number(h.size[0]) || 1, Number(h.size[1]) || 1] : undefined,
          cornerRadius: h.cornerRadius !== undefined ? Math.max(0.125, Number(h.cornerRadius) || 0) : undefined
        }));
    }

    const rawEdgeProfile = p.edgeProfile || (part.shape === 'ogee' ? 'ogee' : undefined) || basePart?.edgeProfile;
    if (rawEdgeProfile === 'ogee' || rawEdgeProfile === 'chamfer') {
      part.edgeProfile = rawEdgeProfile;
    }

    const rawJoinery = p.joinery || basePart?.joinery;
    if (
      rawJoinery === 'dovetail_tails' ||
      rawJoinery === 'dovetail_pins' ||
      rawJoinery === 'box_tails' ||
      rawJoinery === 'box_pins' ||
      rawJoinery === 'mortise' ||
      rawJoinery === 'tenon'
    ) {
      part.joinery = rawJoinery;
    }
    const rawJoineryDepth = p.joineryDepth ?? basePart?.joineryDepth;
    if (rawJoineryDepth !== undefined && Number(rawJoineryDepth) > 0) {
      part.joineryDepth = Number(rawJoineryDepth);
    }

    if (part.shape === 'chamfer' || part.shape === 'ogee' || part.edgeProfile === 'ogee') {
      if (typeof p.chamfer === 'number' && p.chamfer !== 0) part.chamfer = Math.abs(Number(p.chamfer));
      else if (Array.isArray(p.chamfer)) part.chamfer = p.chamfer;
      else if (basePart?.chamfer !== undefined) part.chamfer = basePart.chamfer;
      else part.chamfer = part.shape === 'ogee' || part.edgeProfile === 'ogee' ? 0.45 : 0.375;

      const rawEdge = p.chamferEdge || (typeof p.chamfer === 'number' && p.chamfer < 0 ? 'bottom' : undefined) || basePart?.chamferEdge;
      if (rawEdge === 'top' || rawEdge === 'bottom' || rawEdge === 'both') {
        part.chamferEdge = rawEdge;
      }
    }

    const rawCornerRadius = p.cornerRadius ?? p.fillet ?? basePart?.cornerRadius;
    if (rawCornerRadius !== undefined && Number(rawCornerRadius) > 0) {
      part.cornerRadius = Math.max(0.125, Number(rawCornerRadius));
      if (part.shape === 'box') part.shape = 'rounded';
    }

    const rawWallThickness = p.wallThickness ?? basePart?.wallThickness;
    if (rawWallThickness !== undefined && Number(rawWallThickness) > 0) {
      part.wallThickness = Math.max(0.25, Number(rawWallThickness));
    }

    const rawExtrudeAxis = p.extrudeAxis || basePart?.extrudeAxis;
    if (rawExtrudeAxis === 'x' || rawExtrudeAxis === 'y' || rawExtrudeAxis === 'z') {
      part.extrudeAxis = rawExtrudeAxis;
    }

    if (p.material) part.material = String(p.material);
    else if (basePart?.material) part.material = basePart.material;

    if (p.rotate) part.rotate = p.rotate;
    else if (basePart?.rotate) part.rotate = basePart.rotate;

    if (Array.isArray(p.profile)) part.profile = p.profile;
    else if (basePart?.profile) part.profile = basePart.profile;

    if (Array.isArray(p.segments)) part.segments = p.segments;
    else if (basePart?.segments) part.segments = basePart.segments;

    return part;
  });
}
