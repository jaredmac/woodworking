import * as THREE from 'three';
import { FurnitureSpec, PartDef, RotateDef } from '../types/furniture';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

interface AABB {
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
}

function getPartAABB(part: PartDef): AABB {
  const [ox, oy, oz] = part.origin;
  const [sx, sy, sz] = part.size;

  if (!part.rotate) {
    return {
      minX: ox, maxX: ox + sx,
      minY: oy, maxY: oy + sy,
      minZ: oz, maxZ: oz + sz
    };
  }

  // Transform the 8 corners of the box using the spec rotation(s)
  const corners: THREE.Vector3[] = [];
  for (let ix = 0; ix <= 1; ix++) {
    for (let iy = 0; iy <= 1; iy++) {
      for (let iz = 0; iz <= 1; iz++) {
        corners.push(new THREE.Vector3(ox + ix * sx, oy + iy * sy, oz + iz * sz));
      }
    }
  }

  const rots: RotateDef[] = Array.isArray(part.rotate) ? part.rotate : [part.rotate];
  for (const r of rots) {
    const rad = (r.deg * Math.PI) / 180;
    const pivot = new THREE.Vector3(r.pivot[0], r.pivot[1], r.pivot[2]);
    const axis = new THREE.Vector3(
      r.axis === 'x' ? 1 : 0,
      r.axis === 'y' ? 1 : 0,
      r.axis === 'z' ? 1 : 0
    );
    for (const c of corners) {
      c.sub(pivot).applyAxisAngle(axis, rad).add(pivot);
    }
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
    if (c.z < minZ) minZ = c.z;
    if (c.z > maxZ) maxZ = c.z;
  }

  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function boxesTouch(a: AABB, b: AABB, tol: number): boolean {
  return (
    a.minX <= b.maxX + tol && a.maxX >= b.minX - tol &&
    a.minY <= b.maxY + tol && a.maxY >= b.minY - tol &&
    a.minZ <= b.maxZ + tol && a.maxZ >= b.minZ - tol
  );
}

/**
 * Domain-agnostic structural validator checking dimension sanity and
 * physical connectivity between parts (catching floating/disconnected boards).
 */
export function validateFurnitureSpec(spec: FurnitureSpec): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!spec.parts || spec.parts.length === 0) {
    return { valid: false, errors: ['Model has no parts.'], warnings };
  }

  const boxes: AABB[] = [];
  for (const p of spec.parts) {
    const label = p.name || p.id;
    const vals = [...p.origin, ...p.size];
    if (vals.some(v => !Number.isFinite(v))) {
      errors.push(`Part "${label}" has non-finite coordinates or size.`);
      continue;
    }
    if (p.size.some(s => s <= 0.005)) {
      errors.push(`Part "${label}" has zero or negative size [${p.size.join(', ')}].`);
      continue;
    }
    boxes.push(getPartAABB(p));
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  // Check connectivity using BFS over bounding boxes (0.5" tolerance bridges normal drawer/door reveals)
  if (boxes.length > 1) {
    const visited = new Set<number>([0]);
    const queue: number[] = [0];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (let j = 0; j < boxes.length; j++) {
        if (!visited.has(j) && boxesTouch(boxes[curr], boxes[j], 0.5)) {
          visited.add(j);
          queue.push(j);
        }
      }
    }

    if (visited.size < boxes.length) {
      const disconnected = spec.parts
        .filter((_, idx) => !visited.has(idx))
        .slice(0, 5)
        .map(p => p.name || p.id);
      warnings.push(
        `Disconnected/floating part(s) detected (${boxes.length - visited.size} not touching main assembly): ${disconnected.join(', ')}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}
