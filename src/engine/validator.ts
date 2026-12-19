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

function getRotatedBoxCornersXY(part: PartDef): [number, number][] {
  const [ox, oy, oz] = part.origin;
  const [sx, sy, sz] = part.size;
  const corners = [
    new THREE.Vector3(ox, oy, oz + sz / 2),
    new THREE.Vector3(ox + sx, oy, oz + sz / 2),
    new THREE.Vector3(ox + sx, oy + sy, oz + sz / 2),
    new THREE.Vector3(ox, oy + sy, oz + sz / 2)
  ];
  if (part.rotate) {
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
  }
  return corners.map(c => [c.x, c.y]);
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
    const neighbors: number[][] = Array.from({ length: boxes.length }, () => []);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (boxesTouch(boxes[i], boxes[j], 0.5)) {
          neighbors[i].push(j);
          neighbors[j].push(i);
        }
      }
    }

    const visited = new Set<number>([0]);
    const queue: number[] = [0];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const nxt of neighbors[curr]) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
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

    // Catch corner braces/gussets that fail to bridge at least two non-leg frame/apron/wall members
    // with a full mitered edge (>= 2 vertices on each apron, using actual polygon or rotated corners).
    spec.parts.forEach((p, idx) => {
      const label = p.name || p.id || '';
      const isBraceOrGusset = /\b(brace|corner_block|corner block|gusset|corner_brace|corner brace)\b/i.test(label);
      if (!isBraceOrGusset) return;

      const bBrace = boxes[idx];
      const worldPts: [number, number][] =
        p.shape === 'profile' && Array.isArray(p.profile) && p.profile.length >= 3
          ? p.profile.map(([px, py]) => [p.origin[0] + px, p.origin[1] + py])
          : getRotatedBoxCornersXY(p);

      const touchedFrameMembers = spec.parts.filter((other, nIdx) => {
        if (nIdx === idx) return false;
        const nLabel = other.name || other.id || '';
        if (/\b(top|tabletop|desktop|seat|roof|leg|post)\b/i.test(nLabel)) return false;
        const bOther = boxes[nIdx];
        if (bBrace.minZ > bOther.maxZ + 0.25 || bBrace.maxZ < bOther.minZ - 0.25) return false;

        // Require at least 2 vertices of the brace to sit flush on/against this apron/rail
        const touchingVerts = worldPts.filter(([vx, vy]) =>
          vx >= bOther.minX - 0.25 &&
          vx <= bOther.maxX + 0.25 &&
          vy >= bOther.minY - 0.25 &&
          vy <= bOther.maxY + 0.25
        );
        return touchingVerts.length >= 2;
      });

      if (touchedFrameMembers.length < 2) {
        const names = touchedFrameMembers.map(m => m.name || m.id).join(', ') || 'none';
        warnings.push(
          `Corner brace "${label}" only has a full flush edge against ${touchedFrameMembers.length} apron/rail member(s) (${names}). Model each corner brace as a 4-point 45° trapezoid via polygon(...) with 2 vertices flush on Apron A and 2 vertices flush on Apron B.`
        );
      }
    });

    // Catch horizontal rails/supports/cleats hanging solely from a single board (e.g. underside of tabletop)
    // without connecting to aprons, legs, or side panels at their ends.
    spec.parts.forEach((p, idx) => {
      if (p.kind === 'hardware') return;
      const label = p.name || p.id || '';
      if (/\b(pull|knob|handle|perch|dowel|top|seat|roof|tabletop|desktop)\b/i.test(label)) return;
      const [sx, sy, sz] = p.size;
      const maxPlan = Math.max(sx, sy);
      const b = boxes[idx];
      const isElevatedHorizontalBar = b.minZ > 0.5 && maxPlan >= 8 && sz < maxPlan * 0.6;
      if (isElevatedHorizontalBar && neighbors[idx].length === 1) {
        const onlyNeighbor = spec.parts[neighbors[idx][0]];
        warnings.push(
          `Unsupported hanging structural part "${label}" only touches "${onlyNeighbor.name || onlyNeighbor.id}". Horizontal rails, stretchers, and supports must span between and connect to supporting aprons, legs, or frames.`
        );
      }
    });
  }

  // Check that interior rotated braces/blocks do not protrude outside the non-rotated frame footprint
  const nonRotatedBoxes = boxes.filter((_, i) => !spec.parts[i].rotate);
  if (nonRotatedBoxes.length > 0) {
    let frameMinX = Infinity, frameMaxX = -Infinity;
    let frameMinY = Infinity, frameMaxY = -Infinity;
    for (const b of nonRotatedBoxes) {
      if (b.minX < frameMinX) frameMinX = b.minX;
      if (b.maxX > frameMaxX) frameMaxX = b.maxX;
      if (b.minY < frameMinY) frameMinY = b.minY;
      if (b.maxY > frameMaxY) frameMaxY = b.maxY;
    }

    spec.parts.forEach((p, idx) => {
      if (!p.rotate) return;
      const label = (p.name || p.id || '').toLowerCase();
      const isInteriorBrace = /\b(brace|corner_block|corner block|gusset|cleat)\b/i.test(label);
      if (!isInteriorBrace) return;
      const b = boxes[idx];
      if (
        b.minX < frameMinX - 0.1 ||
        b.maxX > frameMaxX + 0.1 ||
        b.minY < frameMinY - 0.1 ||
        b.maxY > frameMaxY + 0.1
      ) {
        warnings.push(
          `Rotated interior brace "${p.name || p.id}" protrudes outside the main frame footprint ([${frameMinX.toFixed(1)}..${frameMaxX.toFixed(1)}, ${frameMinY.toFixed(1)}..${frameMaxY.toFixed(1)}]). Inset it completely inside the aprons.`
        );
      }
    });

    // Catch drawer fronts that lack a real drawer box (left side, right side, back, bottom)
    spec.parts.forEach((p, idx) => {
      if (p.kind === 'hardware') return;
      const label = p.name || p.id || '';
      const isDrawerFront =
        /\bdrawer\b.*\bfront\b|\bdrawer_front\b/i.test(label) ||
        (/\bdrawer\s*\d*\b/i.test(label) &&
          !/\b(side|back|bottom|rail|divider|runner|slide|pull|knob|handle|box|frame|carcase|cabinet|pedestal)\b/i.test(label));
      if (!isDrawerFront) return;

      const bFront = boxes[idx];
      const xSize = bFront.maxX - bFront.minX;
      const ySize = bFront.maxY - bFront.minY;
      const facesY = ySize <= xSize;
      const thickness = facesY ? ySize : xSize;
      if (thickness > 2.5) return; // Already a full-depth box/assembly rather than a front slab

      const boxPartsBehind = spec.parts.filter((other, oIdx) => {
        if (oIdx === idx || other.kind === 'hardware') return false;
        const bOther = boxes[oIdx];
        // Must stay within this single drawer's vertical (Z) envelope so cabinet walls/stiles aren't counted
        if (bOther.minZ < bFront.minZ - 0.75 || bOther.maxZ > bFront.maxZ + 0.75) return false;
        // Must overlap within the drawer's width envelope and sit in/behind the front plane
        if (facesY) {
          const overlapsX = bOther.maxX >= bFront.minX - 0.5 && bOther.minX <= bFront.maxX + 0.5;
          const depthY = bOther.maxY - bOther.minY;
          const nearOrBehindY = bOther.maxY >= bFront.minY - 1.5 && bOther.minY <= bFront.maxY + 1.5;
          const isBackPanel = bOther.minY > bFront.maxY + 1.5 && depthY <= 2.0;
          return overlapsX && (isBackPanel || (nearOrBehindY && depthY >= 3.0));
        } else {
          const overlapsY = bOther.maxY >= bFront.minY - 0.5 && bOther.minY <= bFront.maxY + 0.5;
          const depthX = bOther.maxX - bOther.minX;
          const nearOrBehindX = bOther.maxX >= bFront.minX - 1.5 && bOther.minX <= bFront.maxX + 1.5;
          const isBackPanel = bOther.minX > bFront.maxX + 1.5 && depthX <= 2.0;
          return overlapsY && (isBackPanel || (nearOrBehindX && depthX >= 3.0));
        }
      });

      if (boxPartsBehind.length < 3) {
        warnings.push(
          `Drawer "${label}" only has a front slab without a complete 5-part drawer box (only ${boxPartsBehind.length} box part(s) found behind it). Build every drawer with all 5 parts (front, left side, right side, back, and bottom) inside an enclosed carcase (side panels and back panel).`
        );
      }
    });

    const areHalfLapMates = (a: PartDef, b: PartDef): boolean =>
      Boolean(a.halfLap && b.halfLap && a.halfLap !== b.halfLap);
    const areMortiseTenonMates = (a: PartDef, b: PartDef): boolean =>
      (a.joinery === 'mortise' && b.joinery === 'tenon') ||
      (a.joinery === 'tenon' && b.joinery === 'mortise');

    // Catch deep solid-body intersections between non-hardware, non-rotated box/cylinder parts
    // (threshold > 0.45" ignores shallow rabbets/dadoes/grooves while catching crossing rails/columns/legs).
    const DEEP_OVERLAP_IN = 0.45;
    for (let i = 0; i < spec.parts.length; i++) {
      const pA = spec.parts[i];
      if (pA.kind === 'hardware' || pA.rotate || pA.shape === 'profile' || pA.shape === 'sphere') continue;
      const bA = boxes[i];
      for (let j = i + 1; j < spec.parts.length; j++) {
        const pB = spec.parts[j];
        if (pB.kind === 'hardware' || pB.rotate || pB.shape === 'profile' || pB.shape === 'sphere') continue;
        if (areHalfLapMates(pA, pB) || areMortiseTenonMates(pA, pB)) continue;
        const bB = boxes[j];
        const ovX = Math.min(bA.maxX, bB.maxX) - Math.max(bA.minX, bB.minX);
        const ovY = Math.min(bA.maxY, bB.maxY) - Math.max(bA.minY, bB.minY);
        const ovZ = Math.min(bA.maxZ, bB.maxZ) - Math.max(bA.minZ, bB.minZ);
        if (ovX > DEEP_OVERLAP_IN && ovY > DEEP_OVERLAP_IN && ovZ > DEEP_OVERLAP_IN) {
          warnings.push(
            `Solid parts "${pA.name || pA.id}" and "${pB.name || pB.id}" deeply intersect (${ovX.toFixed(2)}" x ${ovY.toFixed(2)}" x ${ovZ.toFixed(2)}"). Split crossing rails/stretchers around columns/legs and keep drawer boxes clear of dividers and base aprons.`
          );
        }
      }
    }

    // Catch square-ended horizontal boards spanning into angled/splayed legs or sloped uprights
    // (a square end cannot mate flush with an angled face: it partially intersects and partially gaps).
    const isSlopedLegOrPost = (p: PartDef): boolean => {
      const label = (p.name || p.id || '').toLowerCase();
      if (!/\b(leg|post|upright|trestle|splay|a-frame|a_frame)\b/i.test(label) && p.role !== 'leg') return false;
      if (p.rotate) {
        const rots = Array.isArray(p.rotate) ? p.rotate : [p.rotate];
        if (rots.some(r => (r.axis === 'x' || r.axis === 'y') && Math.abs(r.deg) > 2)) return true;
      }
      if (p.shape === 'profile' && Array.isArray(p.profile) && p.profile.length >= 4 && (p.extrudeAxis === 'x' || p.extrudeAxis === 'y')) {
        const vs = p.profile.map(pt => pt[1]);
        const minV = Math.min(...vs), maxV = Math.max(...vs);
        const topUs = p.profile.filter(pt => Math.abs(pt[1] - maxV) < 0.05).map(pt => pt[0]);
        const botUs = p.profile.filter(pt => Math.abs(pt[1] - minV) < 0.05).map(pt => pt[0]);
        if (topUs.length > 0 && botUs.length > 0) {
          const topCenter = (Math.min(...topUs) + Math.max(...topUs)) / 2;
          const botCenter = (Math.min(...botUs) + Math.max(...botUs)) / 2;
          if (Math.abs(topCenter - botCenter) > 0.35) return true;
        }
      }
      return false;
    };

    spec.parts.forEach((pBar, bIdx) => {
      if (pBar.kind === 'hardware' || pBar.rotate || (pBar.shape && pBar.shape !== 'box')) return;
      const [sx, sy, sz] = pBar.size;
      const isHorizontalBar = Math.max(sx, sy) > sz * 1.2 && Math.min(sx, sy) < Math.max(sx, sy) * 0.6;
      if (!isHorizontalBar) return;
      const bBar = boxes[bIdx];

      spec.parts.forEach((pLeg, lIdx) => {
        if (lIdx === bIdx || !isSlopedLegOrPost(pLeg) || areHalfLapMates(pBar, pLeg)) return;
        const bLeg = boxes[lIdx];
        const ovX = Math.min(bBar.maxX, bLeg.maxX) - Math.max(bBar.minX, bLeg.minX);
        const ovY = Math.min(bBar.maxY, bLeg.maxY) - Math.max(bBar.minY, bLeg.minY);
        const ovZ = Math.min(bBar.maxZ, bLeg.maxZ) - Math.max(bBar.minZ, bLeg.minZ);
        if (ovX > 0.1 && ovY > 0.1 && ovZ > 0.25) {
          warnings.push(
            `Horizontal "${pBar.name || pBar.id}" has square ends that intersect angled "${pLeg.name || pLeg.id}" instead of mating flush. Model "${pBar.name || pBar.id}" as a 4-point trapezoid via polygon(..., { extrudeAxis }) with its end vertices computed along the inner face of "${pLeg.name || pLeg.id}" at bottom Z and top Z.`
          );
        }
      });
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}
