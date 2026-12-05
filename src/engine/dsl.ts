import { FurnitureSpec, HoleDef, MaterialDef, PartDef, RotateDef, UnitType } from '../types/furniture';

export interface BoardOptions {
  subassembly?: string;
  shape?: PartDef['shape'];
  taper?: number;
  taperEnd?: 'bottom' | 'top';
  chamfer?: number | [number, number, number, number];
  chamferEdge?: 'top' | 'bottom' | 'both';
  cornerRadius?: number;
  wallThickness?: number;
  extrudeAxis?: 'x' | 'y' | 'z';
  eaveHeight?: number;
  profile?: [number, number][];
  holes?: HoleDef[];
  rotate?: RotateDef | RotateDef[];
  grain?: 'x' | 'y' | 'z';
  kind?: 'wood' | 'sheet' | 'hardware';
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
      material: opts.material,
      color: opts.color
    };

    if (opts.taper !== undefined) part.taper = Number(opts.taper);
    if (opts.taperEnd) part.taperEnd = opts.taperEnd;
    if (opts.chamfer !== undefined) part.chamfer = opts.chamfer;
    if (opts.chamferEdge) part.chamferEdge = opts.chamferEdge;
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

  const polygon = (
    name: string,
    pointsInput: [number, number][],
    zInput: number,
    heightInput: number,
    opts?: BoardOptions
  ) => {
    if (!Array.isArray(pointsInput) || pointsInput.length < 3) {
      throw new Error(`${name || 'polygon'} requires at least 3 [x, y] points.`);
    }
    const z = Number(zInput);
    const height = Number(heightInput);
    if (!Number.isFinite(z) || !Number.isFinite(height) || height <= 0.005) {
      throw new Error(`${name || 'polygon'} z and height must be finite numbers with height > 0.005.`);
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const pts: [number, number][] = pointsInput.map((pt, idx) => {
      if (!Array.isArray(pt) || pt.length < 2) {
        throw new Error(`${name || 'polygon'} point ${idx} must be [x, y].`);
      }
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error(`${name || 'polygon'} point ${idx} has non-finite coordinates.`);
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      return [x, y];
    });
    const sx = maxX - minX;
    const sy = maxY - minY;
    if (sx <= 0.005 || sy <= 0.005) {
      throw new Error(`${name || 'polygon'} 2D footprint must have positive width and depth.`);
    }
    const normalizedProfile: [number, number][] = pts.map(([x, y]) => [x - minX, y - minY]);
    addPart(
      'profile',
      name,
      [sx, sy, height],
      [minX, minY, z],
      { ...opts, shape: 'profile', profile: normalizedProfile }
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
      if (p.cornerRadius !== undefined) opts.cornerRadius = p.cornerRadius;
      if (p.wallThickness !== undefined) opts.wallThickness = p.wallThickness;
      if (p.extrudeAxis) opts.extrudeAxis = p.extrudeAxis;
      if (p.taper !== undefined) opts.taper = p.taper;
      if (p.taperEnd) opts.taperEnd = p.taperEnd;
      if (p.eaveHeight !== undefined) opts.eaveHeight = p.eaveHeight;
      if (p.holes && p.holes.length > 0) opts.holes = p.holes;
      if (p.rotate) opts.rotate = p.rotate;
      if (p.grain) opts.grain = p.grain;
      if (p.kind) opts.kind = p.kind;
      if (p.material) opts.material = p.material;

      const optStr = Object.keys(opts).length > 0 ? `, ${JSON.stringify(opts)}` : '';
      if (p.shape === 'profile' && Array.isArray(p.profile) && p.profile.length >= 3) {
        const worldPts = p.profile.map(([px, py]) => [
          fmtNum(px + p.origin[0]),
          fmtNum(py + p.origin[1])
        ]);
        lines.push(`  polygon(${JSON.stringify(displayName)}, ${JSON.stringify(worldPts)}, ${fmtNum(p.origin[2])}, ${fmtNum(p.size[2])}${optStr});`);
      } else {
        const fn = p.shape === 'cylinder' ? 'cylinder' : 'board';
        lines.push(`  ${fn}(${JSON.stringify(displayName)}, ${fmtVec(p.size)}, ${fmtVec(p.origin)}${optStr});`);
      }
    }
    lines.push('});');
    lines.push('');
  }

  return lines.join('\n').trim();
}
