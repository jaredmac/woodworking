import { PartMeshDef } from '../engine/generator';

export type ArticulationTransform =
  | { groupKey: string; category: 'drawer'; kind: 'drawer'; slideZ: number; anchor: [number, number, number] }
  | { groupKey: string; category: 'door'; kind: 'door_hinged'; hingeX: number; hingeZ: number; swingRad: number; anchor: [number, number, number] }
  | { groupKey: string; category: 'door'; kind: 'door_sliding'; slideX: number; anchor: [number, number, number] }
  | { groupKey: string; category: 'lid'; kind: 'lid_hinged'; hingeY: number; hingeZ: number; swingRad: number; anchor: [number, number, number] };

const NON_ARTICULATED_RE = /\b(rail|divider|stile|frame|carcase|cabinet|opening|bay|guide|runner|slide_rail|cleat|support|apron|leg|post|top|tabletop|desktop|shelf|back_panel)\b/i;

function isDrawerPart(p: { name?: string; subassembly?: string; role?: string }): boolean {
  const sub = p.subassembly || '';
  const name = p.name || '';
  if (NON_ARTICULATED_RE.test(name) && !/\bdrawer\b.*\b(front|side|back|bottom|box|pull|knob|handle)\b/i.test(name)) {
    return false;
  }
  return /\bdrawer\b/i.test(sub) || /\bdrawer\b/i.test(name) || p.role === 'drawer_front';
}

function isDoorPart(p: { name?: string; subassembly?: string; role?: string }): boolean {
  const sub = p.subassembly || '';
  const name = p.name || '';
  if (NON_ARTICULATED_RE.test(name) && !/\bdoor\b/i.test(name)) {
    return false;
  }
  return /\bdoor\b/i.test(sub) || /\bdoor\b/i.test(name);
}

function isLidPart(p: { name?: string; subassembly?: string; role?: string }): boolean {
  const sub = p.subassembly || '';
  const name = p.name || '';
  if (NON_ARTICULATED_RE.test(name) && !/\blid\b/i.test(name)) {
    return false;
  }
  return /\blid\b/i.test(sub) || /\blid\b/i.test(name);
}

function isHardwarePull(p: PartMeshDef): boolean {
  return p.isHardware || /\b(pull|knob|handle|bar|post)\b/i.test(p.name) || p.role === 'pull';
}

/**
 * Returns true if the parts contain any drawers or doors that can open/close.
 */
export function hasArticulatedParts(parts: { name?: string; subassembly?: string; role?: string }[]): boolean {
  return parts.some((p) => isDrawerPart(p) || isDoorPart(p) || isLidPart(p));
}

/**
 * Groups drawers, doors, and their attached hardware pulls, returning per-part
 * articulation transforms (slideZ for drawers, hinge pivot + angle for hinged doors,
 * slideX for sliding doors).
 */
export function computePartArticulations(parts: PartMeshDef[]): Map<string, ArticulationTransform> {
  const result = new Map<string, ArticulationTransform>();
  if (parts.length === 0) return result;

  type GroupEntry = {
    key: string;
    kind: 'drawer' | 'door' | 'lid';
    isSliding: boolean;
    parts: PartMeshDef[];
  };

  const groups = new Map<string, GroupEntry>();
  const assignedIds = new Set<string>();

  // 1. Group explicit drawer and door structural parts (skip hardware pulls/knobs so they don't skew door/drawer bounds)
  parts.forEach((p) => {
    if (isHardwarePull(p)) return;
    const drawer = isDrawerPart(p);
    const door = !drawer && isDoorPart(p);
    const lid = !drawer && !door && isLidPart(p);
    if (!drawer && !door && !lid) return;

    const kind = drawer ? 'drawer' : door ? 'door' : 'lid';
    const sub = p.subassembly?.trim();
    const key = sub ? `sub:${kind}:${sub}` : `part:${kind}:${p.id}`;
    const isSliding = kind === 'door' && /\bslid(ing|e)\b/i.test(`${sub || ''} ${p.name} ${p.role}`);

    if (!groups.has(key)) {
      groups.set(key, { key, kind, isSliding, parts: [] });
    }
    const g = groups.get(key)!;
    if (isSliding) g.isSliding = true;
    g.parts.push(p);
    assignedIds.add(p.id);
  });

  if (groups.size === 0) return result;

  // Compute group bounds for pull/knob matching and hinge/slide geometry
  const computeBounds = (list: PartMeshDef[]) => {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const p of list) {
      const [px, py, pz] = p.position;
      const [dx, dy, dz] = p.dimensions;
      minX = Math.min(minX, px - dx / 2);
      maxX = Math.max(maxX, px + dx / 2);
      minY = Math.min(minY, py - dy / 2);
      maxY = Math.max(maxY, py + dy / 2);
      minZ = Math.min(minZ, pz - dz / 2);
      maxZ = Math.max(maxZ, pz + dz / 2);
    }
    return {
      minX, maxX, minY, maxY, minZ, maxZ,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      cz: (minZ + maxZ) / 2,
      w: maxX - minX,
      h: maxY - minY,
      d: maxZ - minZ,
    };
  };

  const groupEntries = Array.from(groups.values());
  const groupBounds = groupEntries.map((g) => computeBounds(g.parts));

  // 2. Attach standalone hardware pulls/knobs to the closest overlapping drawer or door
  parts.forEach((p) => {
    if (assignedIds.has(p.id) || !isHardwarePull(p)) return;
    const [px, py, pz] = p.position;
    let bestIdx = -1;
    let bestDist = Infinity;

    groupBounds.forEach((b, idx) => {
      const inX = px >= b.minX - 1.5 && px <= b.maxX + 1.5;
      const inY = py >= b.minY - 1.5 && py <= b.maxY + 1.5;
      const nearFrontZ = Math.abs(pz - b.minZ) <= 2.5;
      if (inX && inY && nearFrontZ) {
        const dist = Math.hypot(px - b.cx, py - b.cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
    });

    if (bestIdx !== -1) {
      groupEntries[bestIdx].parts.push(p);
      assignedIds.add(p.id);
    }
  });

  // 3. Assign articulation transforms per group
  groupEntries.forEach((g, idx) => {
    const b = groupBounds[idx];
    let spec: ArticulationTransform;

    const anchor: [number, number, number] = [b.cx, b.cy, b.minZ - 0.8];

    if (g.kind === 'drawer') {
      const slideDist = b.d > 3 ? Math.min(Math.max(b.d * 0.68, 5), 14) : 8.5;
      spec = { groupKey: g.key, category: 'drawer', kind: 'drawer', slideZ: -slideDist, anchor };
    } else if (g.kind === 'lid') {
      spec = {
        groupKey: g.key,
        category: 'lid',
        kind: 'lid_hinged',
        hingeY: b.minY,
        hingeZ: b.maxZ,
        swingRad: 1.45,
        anchor,
      };
    } else if (g.isSliding) {
      // Viewer's left is +X, viewer's right is -X
      const dir = b.cx >= 0 ? -1 : 1;
      spec = { groupKey: g.key, category: 'door', kind: 'door_sliding', slideX: dir * Math.max(b.w * 0.65, 6), anchor };
    } else {
      // Hinged door: viewer's left (+X) hinges on maxX and swings -Y; viewer's right (-X) hinges on minX and swings +Y
      const isLeftDoor = b.cx >= -0.25;
      spec = {
        groupKey: g.key,
        category: 'door',
        kind: 'door_hinged',
        hingeX: isLeftDoor ? b.maxX : b.minX,
        hingeZ: b.minZ,
        swingRad: isLeftDoor ? -1.35 : 1.35,
        anchor,
      };
    }

    for (const p of g.parts) {
      result.set(p.id, spec);
    }
  });

  return result;
}
