import { FurnitureSpec, HalfLapSide, HoleDef, MaterialDef, PartDef, RotateDef, TaperFace, UnitType, WoodSpecies } from '../types/furniture';

const VALID_TAPER_FACES = new Set<TaperFace>(['+x', '-x', '+y', '-y']);

export interface BoardOptions {
  subassembly?: string;
  shape?: PartDef['shape'];
  taper?: number;
  taperEnd?: 'bottom' | 'top';
  taperLength?: number;
  taperFaces?: TaperFace[];
  chamfer?: number | [number, number, number, number];
  chamferEdge?: 'top' | 'bottom' | 'both';
  edgeProfile?: 'chamfer' | 'ogee';
  bevelFront?: number;
  joinery?: 'dovetail_tails' | 'dovetail_pins' | 'box_tails' | 'box_pins' | 'mortise' | 'tenon';
  joineryDepth?: number;
  halfLap?: HalfLapSide;
  cornerRadius?: number;
  wallThickness?: number;
  extrudeAxis?: 'x' | 'y' | 'z';
  eaveHeight?: number;
  profile?: [number, number][];
  cutouts?: [number, number][][];
  holes?: HoleDef[];
  rotate?: RotateDef | RotateDef[];
  grain?: 'x' | 'y' | 'z';
  kind?: 'wood' | 'sheet' | 'hardware';
  species?: WoodSpecies;
  material?: string;
  color?: [number, number, number];
  role?: string;
}

const MAX_PARTS = 500;

/** Strip markdown code fences if the LLM wrapped the script. */
export function cleanWoodworkingScript(raw: string): string {
  let s = raw.trim();
  const fenceMatch = s.match(/^```(?:js|javascript|ts|typescript|wood)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  s = s.replace(/^```(?:js|javascript|ts|typescript|wood)?\s*\r?\n?/i, '');
  s = s.replace(/\r?\n?```\s*$/i, '');
  return s.trim();
}

function assertVec3(v: unknown, label: string): [number, number, number] {
  if (!Array.isArray(v) || v.length !== 3) {
    throw new Error(`${label} must be a [x, y, z] 3-number array`);
  }
  const [a, b, c] = v.map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    throw new Error(`${label} contains non-finite numbers: [${v.join(', ')}]`);
  }
  return [a, b, c];
}

function sanitizeId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'part';
}

/**
 * Safely evaluate a woodworking builder script in a restricted sandbox
 * and produce a validated {@link FurnitureSpec}.
 */
export function evaluateWoodworkingScript(
  rawScript: string,
  fallbackName = 'Custom Woodwork'
): FurnitureSpec {
  const script = cleanWoodworkingScript(rawScript);
  if (!script) {
    throw new Error('Woodworking script is empty.');
  }

  let projectName = fallbackName;
  let projectUnits: UnitType = 'in';
  const parts: PartDef[] = [];
  const usedIds = new Map<string, number>();
  const materialsMap = new Map<string, MaterialDef>();

  const subassemblyStack: string[] = [];
  const offsetStack: [number, number, number][] = [[0, 0, 0]];

  const currentOffset = (): [number, number, number] =>
    offsetStack[offsetStack.length - 1];

  const currentSubassembly = (): string | undefined =>
    subassemblyStack.length > 0 ? subassemblyStack[subassemblyStack.length - 1] : undefined;

  const nextPartId = (name: string, sub?: string): string => {
    const base = sanitizeId(sub ? `${sub}_${name}` : name);
    const count = usedIds.get(base) || 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  };

  const project = (name: string, units: UnitType = 'in') => {
    if (typeof name === 'string' && name.trim()) {
      projectName = name.trim();
    }
    if (units === 'in' || units === 'mm' || units === 'cm') {
      projectUnits = units;
    }
  };

  const material = (name: string, def: Omit<MaterialDef, 'name'> = {}) => {
    if (typeof name === 'string' && name.trim()) {
      materialsMap.set(name.trim(), { name: name.trim(), ...def });
    }
  };

  const group = (
    name: string,
    offsetOrFn: [number, number, number] | (() => void),
    maybeFn?: () => void
  ) => {
    let localOffset: [number, number, number] = [0, 0, 0];
    let fn: (() => void) | undefined;

    if (typeof offsetOrFn === 'function') {
      fn = offsetOrFn;
    } else {
      localOffset = assertVec3(offsetOrFn, `group("${name}") offset`);
      fn = maybeFn;
    }

    if (typeof fn !== 'function') {
      throw new Error(`group("${name}") requires a callback function.`);
    }

    const prev = currentOffset();
    offsetStack.push([
      prev[0] + localOffset[0],
      prev[1] + localOffset[1],
      prev[2] + localOffset[2]
    ]);
    if (typeof name === 'string' && name.trim()) {
      subassemblyStack.push(name.trim());
    }

    try {
      fn();
    } finally {
      if (typeof name === 'string' && name.trim()) {
        subassemblyStack.pop();
      }
      offsetStack.pop();
    }
  };

  const addPart = (
    defaultShape: PartDef['shape'],
    name: string,
    sizeInput: [number, number, number],
    originInput: [number, number, number],
    opts: BoardOptions = {}
  ) => {
    if (parts.length >= MAX_PARTS) {
      throw new Error(`Part limit (${MAX_PARTS}) exceeded — possible infinite loop.`);
    }
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('Every board/cylinder must have a non-empty name.');
    }

    const size = assertVec3(sizeInput, `${name} size`);
    if (size[0] <= 0.005 || size[1] <= 0.005 || size[2] <= 0.005) {
      throw new Error(`${name} size must have positive dimensions > 0.005, got [${size.join(', ')}]`);
    }

    const rawOrigin = assertVec3(originInput, `${name} origin`);
    const off = currentOffset();
    const origin: [number, number, number] = [
      rawOrigin[0] + off[0],
      rawOrigin[1] + off[1],
      rawOrigin[2] + off[2]
    ];

    const subassembly = opts.subassembly || currentSubassembly();
    const id = nextPartId(name.trim(), subassembly);

    let rotate: PartDef['rotate'] = opts.rotate;
    if (rotate) {
      const shiftRotate = (r: RotateDef): RotateDef => ({
        ...r,
        pivot: [
          Number(r.pivot[0]) + off[0],
          Number(r.pivot[1]) + off[1],
          Number(r.pivot[2]) + off[2]
        ]
      });
      rotate = Array.isArray(rotate) ? rotate.map(shiftRotate) : shiftRotate(rotate);
    }

    const part: PartDef = {
      id,
      name: name.trim(),
      subassembly,
      role: opts.role,
      origin,
      size,
      shape: opts.shape || defaultShape,
      grain: opts.grain,
      kind: opts.kind,
      species: opts.species,
      material: opts.material,
      color: opts.color
    };

    if (opts.taper !== undefined) part.taper = Number(opts.taper);
    if (opts.taperEnd) part.taperEnd = opts.taperEnd;
    if (opts.taperLength !== undefined && Number.isFinite(Number(opts.taperLength)) && Number(opts.taperLength) > 0) {
      part.taperLength = Number(opts.taperLength);
    }
    if (Array.isArray(opts.taperFaces) && opts.taperFaces.length > 0) {
      const cleaned = opts.taperFaces.filter((f): f is TaperFace => VALID_TAPER_FACES.has(f));
      if (cleaned.length > 0) part.taperFaces = cleaned;
    }
    if (opts.chamfer !== undefined) part.chamfer = opts.chamfer;
    if (opts.chamferEdge) part.chamferEdge = opts.chamferEdge;
    if (opts.edgeProfile) part.edgeProfile = opts.edgeProfile;
    if (opts.bevelFront !== undefined && Number.isFinite(Number(opts.bevelFront)) && Number(opts.bevelFront) > 0) {
      part.bevelFront = Number(opts.bevelFront);
    }
    if (opts.joinery) part.joinery = opts.joinery;
    if (opts.joineryDepth !== undefined) part.joineryDepth = Number(opts.joineryDepth);
    if (opts.halfLap) part.halfLap = opts.halfLap;
    if (opts.cornerRadius !== undefined) part.cornerRadius = Number(opts.cornerRadius);
    if (opts.wallThickness !== undefined) part.wallThickness = Number(opts.wallThickness);
    if (opts.extrudeAxis) part.extrudeAxis = opts.extrudeAxis;
    if (opts.eaveHeight !== undefined) part.eaveHeight = Number(opts.eaveHeight);
    if (opts.profile && Array.isArray(opts.profile)) part.profile = opts.profile;
    if (opts.holes && Array.isArray(opts.holes)) part.holes = opts.holes;
    if (rotate) part.rotate = rotate;

    parts.push(part);
  };

  const board = (
    name: string,
    size: [number, number, number],
    origin: [number, number, number],
    opts?: BoardOptions
  ) => addPart('box', name, size, origin, opts);

  const box = board;

  const cylinder = (
    name: string,
    size: [number, number, number],
    origin: [number, number, number],
    opts?: BoardOptions
  ) => addPart('cylinder', name, size, origin, { ...opts, shape: 'cylinder' });

  const dowel = cylinder;

  const sphere = (
    name: string,
    size: [number, number, number],
    origin: [number, number, number],
    opts?: BoardOptions
  ) => addPart('sphere', name, size, origin, { ...opts, shape: 'sphere' });

  const polygon = (
    name: string,
    pointsInput: [number, number][],
    depthStartInput: number,
    thicknessInput: number,
    opts: BoardOptions = {}
  ) => {
    if (!Array.isArray(pointsInput) || pointsInput.length < 3) {
      throw new Error(`${name || 'polygon'} requires at least 3 2D points.`);
    }
    const axis = opts.extrudeAxis || 'z';
    const depthStart = Number(depthStartInput);
    const thickness = Number(thicknessInput);
    if (!Number.isFinite(depthStart) || !Number.isFinite(thickness) || thickness <= 0.005) {
      throw new Error(`${name || 'polygon'} start and thickness must be finite numbers with thickness > 0.005.`);
    }
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    const pts: [number, number][] = pointsInput.map((pt, idx) => {
      if (!Array.isArray(pt) || pt.length < 2) {
        throw new Error(`${name || 'polygon'} point ${idx} must be [u, v].`);
      }
      const u = Number(pt[0]);
      const v = Number(pt[1]);
      if (!Number.isFinite(u) || !Number.isFinite(v)) {
        throw new Error(`${name || 'polygon'} point ${idx} has non-finite coordinates.`);
      }
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      return [u, v];
    });
    const su = maxU - minU;
    const sv = maxV - minV;
    if (su <= 0.005 || sv <= 0.005) {
      throw new Error(`${name || 'polygon'} 2D footprint must have positive span in both axes.`);
    }
    const normalizedProfile: [number, number][] = pts.map(([u, v]) => [u - minU, v - minV]);

    // Optional inner polygon cutouts (e.g. open triangles, A-frames)
    const polygonHoles: HoleDef[] = [];
    if (Array.isArray(opts.cutouts)) {
      for (const cutout of opts.cutouts) {
        if (Array.isArray(cutout) && cutout.length >= 3) {
          polygonHoles.push({
            shape: 'polygon',
            center: [0, 0],
            points: cutout.map(([cu, cv]) => [Number(cu) - minU, Number(cv) - minV])
          });
        }
      }
    }
    const mergedHoles = [
      ...(Array.isArray(opts.holes) ? opts.holes : []),
      ...polygonHoles
    ];

    let size: [number, number, number];
    let origin: [number, number, number];
    if (axis === 'y') {
      size = [su, thickness, sv];
      origin = [minU, depthStart, minV];
    } else if (axis === 'x') {
      size = [thickness, su, sv];
      origin = [depthStart, minU, minV];
    } else {
      size = [su, sv, thickness];
      origin = [minU, minV, depthStart];
    }

    const { cutouts: _dropCutouts, ...restOpts } = opts;
    addPart(
      'profile',
      name,
      size,
      origin,
      {
        ...restOpts,
        shape: 'profile',
        profile: normalizedProfile,
        holes: mergedHoles.length > 0 ? mergedHoles : undefined
      }
    );
  };

  // Execute in a restricted sandbox shadowing browser globals
  const sandboxedFn = new Function(
    'project',
    'group',
    'board',
    'box',
    'cylinder',
    'dowel',
    'sphere',
    'polygon',
    'material',
    'window',
    'document',
    'globalThis',
    'self',
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'navigator',
    'location',
    'Function',
    `"use strict";\n${script}`
  );

  sandboxedFn(
    project,
    group,
    board,
    box,
    cylinder,
    dowel,
    sphere,
    polygon,
    material,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined
  );

  if (parts.length === 0) {
    throw new Error('Woodworking script produced 0 parts. Call board(...) or cylinder(...) to build the piece.');
  }

  return {
    name: projectName,
    units: projectUnits,
    material: materialsMap.size > 0 ? Array.from(materialsMap.values()) : [{ name: 'hardwood', thickness: 0.75 }],
    parts,
    sourceScript: script
  };
}

function fmtNum(n: number): number {
  return Number(n.toFixed(4));
}

function fmtVec(v: [number, number, number]): string {
  return `[${fmtNum(v[0])}, ${fmtNum(v[1])}, ${fmtNum(v[2])}]`;
}

/**
 * Convert any {@link FurnitureSpec} (including legacy JSON specs) into a readable
 * woodworking builder script for refinement or textual blueprint export.
 */
export function specToScript(spec: FurnitureSpec): string {
  if (spec.sourceScript && spec.sourceScript.trim()) {
    return spec.sourceScript.trim();
  }

  const lines: string[] = [];
  lines.push(`project(${JSON.stringify(spec.name)}, ${JSON.stringify(spec.units || 'in')});`);

  if (Array.isArray(spec.material)) {
    for (const m of spec.material) {
      if (m.kind === 'hardware' || m.color) {
        const def: Record<string, unknown> = {};
        if (m.thickness !== undefined) def.thickness = m.thickness;
        if (m.kind) def.kind = m.kind;
        if (m.color) def.color = m.color;
        lines.push(`material(${JSON.stringify(m.name)}, ${JSON.stringify(def)});`);
      }
    }
  }
  lines.push('');

  const bySub = new Map<string, PartDef[]>();
  for (const p of spec.parts) {
    const sub = p.subassembly || p.role || 'General';
    if (!bySub.has(sub)) bySub.set(sub, []);
    bySub.get(sub)!.push(p);
  }

  for (const [sub, subParts] of bySub.entries()) {
    lines.push(`group(${JSON.stringify(sub)}, () => {`);
    for (const p of subParts) {
      const displayName = p.name || p.id.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      const opts: Record<string, unknown> = {};
      if (p.shape && p.shape !== 'box' && p.shape !== 'cylinder' && p.shape !== 'profile') opts.shape = p.shape;
      if (p.chamfer !== undefined) opts.chamfer = p.chamfer;
      if (p.chamferEdge) opts.chamferEdge = p.chamferEdge;
      if (p.edgeProfile) opts.edgeProfile = p.edgeProfile;
      if (p.bevelFront !== undefined) opts.bevelFront = p.bevelFront;
      if (p.joinery) opts.joinery = p.joinery;
      if (p.joineryDepth !== undefined) opts.joineryDepth = p.joineryDepth;
      if (p.halfLap) opts.halfLap = p.halfLap;
      if (p.cornerRadius !== undefined) opts.cornerRadius = p.cornerRadius;
      if (p.wallThickness !== undefined) opts.wallThickness = p.wallThickness;
      if (p.extrudeAxis) opts.extrudeAxis = p.extrudeAxis;
      if (p.taper !== undefined) opts.taper = p.taper;
      if (p.taperEnd) opts.taperEnd = p.taperEnd;
      if (p.taperLength !== undefined) opts.taperLength = p.taperLength;
      if (Array.isArray(p.taperFaces) && p.taperFaces.length > 0) opts.taperFaces = p.taperFaces;
      if (p.eaveHeight !== undefined) opts.eaveHeight = p.eaveHeight;
      if (p.holes && p.holes.length > 0) opts.holes = p.holes;
      if (p.rotate) opts.rotate = p.rotate;
      if (p.grain) opts.grain = p.grain;
      if (p.kind) opts.kind = p.kind;
      if (p.species) opts.species = p.species;
      if (p.material) opts.material = p.material;

      const optStr = Object.keys(opts).length > 0 ? `, ${JSON.stringify(opts)}` : '';
      if (p.shape === 'profile' && Array.isArray(p.profile) && p.profile.length >= 3) {
        const axis = p.extrudeAxis || 'z';
        const uOff = axis === 'x' ? p.origin[1] : p.origin[0];
        const vOff = axis === 'z' ? p.origin[1] : p.origin[2];
        const depthStart = axis === 'x' ? p.origin[0] : axis === 'y' ? p.origin[1] : p.origin[2];
        const thickness = axis === 'x' ? p.size[0] : axis === 'y' ? p.size[1] : p.size[2];
        const worldPts = p.profile.map(([pu, pv]) => [fmtNum(pu + uOff), fmtNum(pv + vOff)]);

        const polyHoles = (p.holes || []).filter(h => h.shape === 'polygon' && Array.isArray(h.points));
        const otherHoles = (p.holes || []).filter(h => h.shape !== 'polygon');
        const polyOpts: Record<string, unknown> = { ...opts };
        if (polyHoles.length > 0) {
          polyOpts.cutouts = polyHoles.map(h =>
            h.points!.map(([hu, hv]) => [fmtNum(hu + uOff), fmtNum(hv + vOff)])
          );
          if (otherHoles.length > 0) polyOpts.holes = otherHoles;
          else delete polyOpts.holes;
        }
        const polyOptStr = Object.keys(polyOpts).length > 0 ? `, ${JSON.stringify(polyOpts)}` : '';
        lines.push(`  polygon(${JSON.stringify(displayName)}, ${JSON.stringify(worldPts)}, ${fmtNum(depthStart)}, ${fmtNum(thickness)}${polyOptStr});`);
      } else {
        const fn = p.shape === 'cylinder' ? 'cylinder' : p.shape === 'sphere' ? 'sphere' : 'board';
        lines.push(`  ${fn}(${JSON.stringify(displayName)}, ${fmtVec(p.size)}, ${fmtVec(p.origin)}${optStr});`);
      }
    }
    lines.push('});');
    lines.push('');
  }

  return lines.join('\n').trim();
}
