import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { InternalPartDef, MortisePocket } from './types';
import { applyWoodUVs } from './geometryUtils';
import { insertTJunctions, subtractConvex2D } from './halfLapGeometry';

type Vec3 = [number, number, number];
type Pt2 = [number, number];

function pushTriWithNormal(positions: number[], a: Vec3, b: Vec3, c: Vec3, n: Vec3) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  // Skip zero-area degenerate triangles so EdgesGeometry never sees phantom 90-degree seams
  if (cx * cx + cy * cy + cz * cz < 1e-12) return;
  if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  } else {
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
  }
}

function pushQuadWithNormal(positions: number[], a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3) {
  pushTriWithNormal(positions, a, b, c, n);
  pushTriWithNormal(positions, a, c, d, n);
}

function axisMapping(axis: 'x' | 'y' | 'z', sx: number, sy: number, sz: number) {
  const len = axis === 'x' ? sx : axis === 'y' ? sy : sz;
  const su = axis === 'x' ? sy : sx;
  const sv = axis === 'z' ? sy : sz;
  // Map (u, v, d) in spec coords to Three.js (x_spec, z_spec, y_spec)
  const toXYZ = (u: number, v: number, d: number): Vec3 => {
    if (axis === 'x') return [d, v, u];
    if (axis === 'y') return [u, v, d];
    return [u, d, v];
  };
  return { len, su, sv, toXYZ };
}

/**
 * Builds a single manifold BufferGeometry for a rail/stretcher with integral tenon(s).
 */
export function createTenonGeometry(
  part: InternalPartDef,
  sx: number,
  sy: number,
  sz: number
): THREE.BufferGeometry {
  const joints = part._tenonJoints || [];
  if (joints.length === 0) {
    const fallback = new THREE.BoxGeometry(sx, sz, sy);
    applyWoodUVs(fallback);
    return fallback;
  }

  const axis = joints[0].axis;
  const { len, su, sv, toXYZ } = axisMapping(axis, sx, sy, sz);
  const minJoint = joints.find((j) => j.end === 'min' && j.axis === axis);
  const maxJoint = joints.find((j) => j.end === 'max' && j.axis === axis);

  const shoulderMin = minJoint ? Math.max(0.05, Math.min(len * 0.45, minJoint.length)) : 0;
  const shoulderMax = maxJoint ? len - Math.max(0.05, Math.min(len * 0.45, maxJoint.length)) : len;

  const positions: number[] = [];

  // Main rail body side walls over [shoulderMin, shoulderMax]
  if (shoulderMax - shoulderMin > 1e-4) {
    pushQuadWithNormal(
      positions,
      toXYZ(0, 0, shoulderMin),
      toXYZ(0, sv, shoulderMin),
      toXYZ(0, sv, shoulderMax),
      toXYZ(0, 0, shoulderMax),
      toXYZ(-1, 0, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(su, 0, shoulderMin),
      toXYZ(su, 0, shoulderMax),
      toXYZ(su, sv, shoulderMax),
      toXYZ(su, sv, shoulderMin),
      toXYZ(1, 0, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(0, 0, shoulderMin),
      toXYZ(su, 0, shoulderMin),
      toXYZ(su, 0, shoulderMax),
      toXYZ(0, 0, shoulderMax),
      toXYZ(0, -1, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(0, sv, shoulderMin),
      toXYZ(0, sv, shoulderMax),
      toXYZ(su, sv, shoulderMax),
      toXYZ(su, sv, shoulderMin),
      toXYZ(0, 1, 0)
    );
  }

  const emitTenonEnd = (
    j: typeof joints[number] | undefined,
    dEnd: number,
    dShoulder: number,
    dTipNormal: number
  ) => {
    const nVec = toXYZ(0, 0, dTipNormal);
    if (!j) {
      pushQuadWithNormal(
        positions,
        toXYZ(0, 0, dEnd),
        toXYZ(su, 0, dEnd),
        toXYZ(su, sv, dEnd),
        toXYZ(0, sv, dEnd),
        nVec
      );
      return;
    }

    const uMin = Math.max(0, Math.min(su - 0.1, j.uMin));
    const uMax = Math.max(uMin + 0.1, Math.min(su, j.uMax));
    const vMin = Math.max(0, Math.min(sv - 0.1, j.vMin));
    const vMax = Math.max(vMin + 0.1, Math.min(sv, j.vMax));

    // Shoulder ring (3x3 grid without center cell, zero T-junctions)
    const uBreaks = [0, uMin, uMax, su];
    const vBreaks = [0, vMin, vMax, sv];
    for (let iu = 0; iu < 3; iu++) {
      const ua = uBreaks[iu], ub = uBreaks[iu + 1];
      if (ub - ua <= 1e-5) continue;
      for (let iv = 0; iv < 3; iv++) {
        if (iu === 1 && iv === 1) continue;
        const va = vBreaks[iv], vb = vBreaks[iv + 1];
        if (vb - va <= 1e-5) continue;
        pushQuadWithNormal(
          positions,
          toXYZ(ua, va, dShoulder),
          toXYZ(ub, va, dShoulder),
          toXYZ(ub, vb, dShoulder),
          toXYZ(ua, vb, dShoulder),
          nVec
        );
      }
    }

    // Tenon 4 side walls
    const d0 = Math.min(dEnd, dShoulder);
    const d1 = Math.max(dEnd, dShoulder);
    pushQuadWithNormal(
      positions,
      toXYZ(uMin, vMin, d0),
      toXYZ(uMin, vMax, d0),
      toXYZ(uMin, vMax, d1),
      toXYZ(uMin, vMin, d1),
      toXYZ(-1, 0, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(uMax, vMin, d0),
      toXYZ(uMax, vMin, d1),
      toXYZ(uMax, vMax, d1),
      toXYZ(uMax, vMax, d0),
      toXYZ(1, 0, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(uMin, vMin, d0),
      toXYZ(uMax, vMin, d0),
      toXYZ(uMax, vMin, d1),
      toXYZ(uMin, vMin, d1),
      toXYZ(0, -1, 0)
    );
    pushQuadWithNormal(
      positions,
      toXYZ(uMin, vMax, d0),
      toXYZ(uMin, vMax, d1),
      toXYZ(uMax, vMax, d1),
      toXYZ(uMax, vMax, d0),
      toXYZ(0, 1, 0)
    );

    // Tenon tip cap
    pushQuadWithNormal(
      positions,
      toXYZ(uMin, vMin, dEnd),
      toXYZ(uMax, vMin, dEnd),
      toXYZ(uMax, vMax, dEnd),
      toXYZ(uMin, vMax, dEnd),
      nVec
    );
  };

  emitTenonEnd(minJoint, 0, shoulderMin, -1);
  emitTenonEnd(maxJoint, len, shoulderMax, 1);

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.computeVertexNormals();
  const geom = mergeVertices(raw, 1e-4);
  applyWoodUVs(geom);
  geom.center();
  return geom;
}

/**
 * Builds a single manifold BufferGeometry for a post/leg/stile with recessed mortise pocket(s).
 */
export function createMortiseGeometry(
  part: InternalPartDef,
  sx: number,
  sy: number,
  sz: number
): THREE.BufferGeometry {
  const pockets = part._mortisePockets || [];
  if (pockets.length === 0) {
    const fallback = new THREE.BoxGeometry(sx, sz, sy);
    applyWoodUVs(fallback);
    return fallback;
  }

  const positions: number[] = [];

  // If this mortised part is a custom 2D profile (e.g. trapezoidal trestle mid-rail),
  // preserve its profile contour on the extruded end faces and side walls while carving pockets.
  if (part.shape === 'profile' && Array.isArray(part.profile) && part.profile.length >= 3) {
    const exAxis = part.extrudeAxis || 'z';
    const { len, toXYZ } = axisMapping(exAxis, sx, sy, sz);
    const poly: Pt2[] = part.profile.map(([u, v]) => [u, v]);

    // Ensure CCW winding in (u, v)
    let area2 = 0;
    for (let i = 0; i < poly.length; i++) {
      const [u0, v0] = poly[i];
      const [u1, v1] = poly[(i + 1) % poly.length];
      area2 += u0 * v1 - u1 * v0;
    }
    if (area2 < 0) poly.reverse();

    const pointInPoly = (pt: Pt2): boolean => {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        const intersect = ((yi > pt[1]) !== (yj > pt[1])) &&
          (pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    };

    const endFaces: { id: MortisePocket['face']; dFace: number; sign: 1 | -1 }[] = [
      { id: `+${exAxis}` as MortisePocket['face'], dFace: len, sign: 1 },
      { id: `-${exAxis}` as MortisePocket['face'], dFace: 0, sign: -1 }
    ];

    for (const ef of endFaces) {
      const nVec = toXYZ(0, 0, ef.sign);
      const facePockets = pockets.filter((p) => p.face === ef.id);
      if (facePockets.length === 0) {
        const baseVecs = poly.map(([u, v]) => new THREE.Vector2(u, v));
        const tris = THREE.ShapeUtils.triangulateShape(baseVecs, []);
        for (const [i0, i1, i2] of tris) {
          pushTriWithNormal(
            positions,
            toXYZ(poly[i0][0], poly[i0][1], ef.dFace),
            toXYZ(poly[i1][0], poly[i1][1], ef.dFace),
            toXYZ(poly[i2][0], poly[i2][1], ef.dFace),
            nVec
          );
        }
        continue;
      }

      const allInside = facePockets.every((p) =>
        pointInPoly([p.uMin + 1e-3, p.vMin + 1e-3]) &&
        pointInPoly([p.uMax - 1e-3, p.vMin + 1e-3]) &&
        pointInPoly([p.uMax - 1e-3, p.vMax - 1e-3]) &&
        pointInPoly([p.uMin + 1e-3, p.vMax - 1e-3])
      );

      if (allInside) {
        const baseVecs = poly.map(([u, v]) => new THREE.Vector2(u, v));
        const holePolys: Pt2[][] = facePockets.map((p) => [
          [p.uMin, p.vMin],
          [p.uMin, p.vMax],
          [p.uMax, p.vMax],
          [p.uMax, p.vMin]
        ]);
        const holeVecs = holePolys.map((hp) => hp.map(([u, v]) => new THREE.Vector2(u, v)));
        const allPts: Pt2[] = [...poly, ...holePolys.flat()];
        const tris = THREE.ShapeUtils.triangulateShape(baseVecs, holeVecs);
        for (const [i0, i1, i2] of tris) {
          pushTriWithNormal(
            positions,
            toXYZ(allPts[i0][0], allPts[i0][1], ef.dFace),
            toXYZ(allPts[i1][0], allPts[i1][1], ef.dFace),
            toXYZ(allPts[i2][0], allPts[i2][1], ef.dFace),
            nVec
          );
        }
      } else {
        let facePolys: Pt2[][] = [poly];
        for (const p of facePockets) {
          const cutRect: Pt2[] = [
            [p.uMin, p.vMin],
            [p.uMax, p.vMin],
            [p.uMax, p.vMax],
            [p.uMin, p.vMax]
          ];
          facePolys = facePolys.flatMap((fp) => subtractConvex2D(fp, cutRect));
        }
        facePolys = insertTJunctions(facePolys);
        for (const fp of facePolys) {
          const vecs = fp.map(([u, v]) => new THREE.Vector2(u, v));
          const tris = THREE.ShapeUtils.triangulateShape(vecs, []);
          for (const [i0, i1, i2] of tris) {
            pushTriWithNormal(
              positions,
              toXYZ(fp[i0][0], fp[i0][1], ef.dFace),
              toXYZ(fp[i1][0], fp[i1][1], ef.dFace),
              toXYZ(fp[i2][0], fp[i2][1], ef.dFace),
              nVec
            );
          }
        }
      }

      for (const p of facePockets) {
        const depth = Math.max(0.1, Math.min(len - 0.1, p.depth));
        const dInner = ef.sign === 1 ? ef.dFace - depth : ef.dFace + depth;
        const d0 = Math.min(ef.dFace, dInner);
        const d1 = Math.max(ef.dFace, dInner);

        pushQuadWithNormal(positions, toXYZ(p.uMin, p.vMin, d0), toXYZ(p.uMin, p.vMax, d0), toXYZ(p.uMin, p.vMax, d1), toXYZ(p.uMin, p.vMin, d1), toXYZ(1, 0, 0));
        pushQuadWithNormal(positions, toXYZ(p.uMax, p.vMin, d0), toXYZ(p.uMax, p.vMin, d1), toXYZ(p.uMax, p.vMax, d1), toXYZ(p.uMax, p.vMax, d0), toXYZ(-1, 0, 0));
        pushQuadWithNormal(positions, toXYZ(p.uMin, p.vMin, d0), toXYZ(p.uMax, p.vMin, d0), toXYZ(p.uMax, p.vMin, d1), toXYZ(p.uMin, p.vMin, d1), toXYZ(0, 1, 0));
        pushQuadWithNormal(positions, toXYZ(p.uMin, p.vMax, d0), toXYZ(p.uMin, p.vMax, d1), toXYZ(p.uMax, p.vMax, d1), toXYZ(p.uMax, p.vMax, d0), toXYZ(0, -1, 0));
        pushQuadWithNormal(positions, toXYZ(p.uMin, p.vMin, dInner), toXYZ(p.uMax, p.vMin, dInner), toXYZ(p.uMax, p.vMax, dInner), toXYZ(p.uMin, p.vMax, dInner), nVec);
      }
    }

    // Perimeter side walls along the profile contour
    for (let i = 0; i < poly.length; i++) {
      const [u0, v0] = poly[i];
      const [u1, v1] = poly[(i + 1) % poly.length];
      const edgeN = toXYZ(v1 - v0, -(u1 - u0), 0);
      pushQuadWithNormal(
        positions,
        toXYZ(u0, v0, 0),
        toXYZ(u1, v1, 0),
        toXYZ(u1, v1, len),
        toXYZ(u0, v0, len),
        edgeN
      );
    }

    const raw = new THREE.BufferGeometry();
    raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    raw.computeVertexNormals();
    const geom = mergeVertices(raw, 1e-4);
    applyWoodUVs(geom);
    geom.center();
    return geom;
  }

  const faces: {
    id: MortisePocket['face'];
    axis: 'x' | 'y' | 'z';
    dFace: number;
    sign: 1 | -1;
  }[] = [
    { id: '+x', axis: 'x', dFace: sx, sign: 1 },
    { id: '-x', axis: 'x', dFace: 0, sign: -1 },
    { id: '+y', axis: 'y', dFace: sy, sign: 1 },
    { id: '-y', axis: 'y', dFace: 0, sign: -1 },
    { id: '+z', axis: 'z', dFace: sz, sign: 1 },
    { id: '-z', axis: 'z', dFace: 0, sign: -1 }
  ];

  for (const f of faces) {
    const { len, su, sv, toXYZ } = axisMapping(f.axis, sx, sy, sz);
    const nVec = toXYZ(0, 0, f.sign);
    const facePockets = pockets.filter((p) => p.face === f.id);

    if (facePockets.length === 0) {
      pushQuadWithNormal(
        positions,
        toXYZ(0, 0, f.dFace),
        toXYZ(su, 0, f.dFace),
        toXYZ(su, sv, f.dFace),
        toXYZ(0, sv, f.dFace),
        nVec
      );
      continue;
    }

    const baseRect: Pt2[] = [
      [0, 0],
      [su, 0],
      [su, sv],
      [0, sv]
    ];

    const allStrictlyInterior = facePockets.every(
      (p) => p.uMin > 1e-4 && p.uMax < su - 1e-4 && p.vMin > 1e-4 && p.vMax < sv - 1e-4
    );
    let pocketsDisjoint = true;
    for (let i = 0; i < facePockets.length && pocketsDisjoint; i++) {
      for (let j = i + 1; j < facePockets.length; j++) {
        const a = facePockets[i], b = facePockets[j];
        if (a.uMin < b.uMax + 1e-4 && a.uMax > b.uMin - 1e-4 && a.vMin < b.vMax + 1e-4 && a.vMax > b.vMin - 1e-4) {
          pocketsDisjoint = false;
          break;
        }
      }
    }

    if (allStrictlyInterior && pocketsDisjoint) {
      const baseVecs = baseRect.map(([u, v]) => new THREE.Vector2(u, v));
      const holePolys: Pt2[][] = facePockets.map((p) => [
        [p.uMin, p.vMin],
        [p.uMin, p.vMax],
        [p.uMax, p.vMax],
        [p.uMax, p.vMin]
      ]);
      const holeVecs = holePolys.map((hp) => hp.map(([u, v]) => new THREE.Vector2(u, v)));
      const allPts: Pt2[] = [...baseRect, ...holePolys.flat()];
      const tris = THREE.ShapeUtils.triangulateShape(baseVecs, holeVecs);
      for (const [i0, i1, i2] of tris) {
        pushTriWithNormal(
          positions,
          toXYZ(allPts[i0][0], allPts[i0][1], f.dFace),
          toXYZ(allPts[i1][0], allPts[i1][1], f.dFace),
          toXYZ(allPts[i2][0], allPts[i2][1], f.dFace),
          nVec
        );
      }
    } else {
      let facePolys: Pt2[][] = [baseRect];
      for (const p of facePockets) {
        const cutRect: Pt2[] = [
          [p.uMin, p.vMin],
          [p.uMax, p.vMin],
          [p.uMax, p.vMax],
          [p.uMin, p.vMax]
        ];
        facePolys = facePolys.flatMap((fp) => subtractConvex2D(fp, cutRect));
      }
      facePolys = insertTJunctions(facePolys);

      for (const fp of facePolys) {
        const vecs = fp.map(([u, v]) => new THREE.Vector2(u, v));
        const tris = THREE.ShapeUtils.triangulateShape(vecs, []);
        for (const [i0, i1, i2] of tris) {
          pushTriWithNormal(
            positions,
            toXYZ(fp[i0][0], fp[i0][1], f.dFace),
            toXYZ(fp[i1][0], fp[i1][1], f.dFace),
            toXYZ(fp[i2][0], fp[i2][1], f.dFace),
            nVec
          );
        }
      }
    }

    // Pocket interior walls and bottom cap
    for (const p of facePockets) {
      const depth = Math.max(0.1, Math.min(len - 0.1, p.depth));
      const dInner = f.sign === 1 ? f.dFace - depth : f.dFace + depth;
      const d0 = Math.min(f.dFace, dInner);
      const d1 = Math.max(f.dFace, dInner);

      // 4 interior walls (normals face INTO the pocket)
      pushQuadWithNormal(
        positions,
        toXYZ(p.uMin, p.vMin, d0),
        toXYZ(p.uMin, p.vMax, d0),
        toXYZ(p.uMin, p.vMax, d1),
        toXYZ(p.uMin, p.vMin, d1),
        toXYZ(1, 0, 0)
      );
      pushQuadWithNormal(
        positions,
        toXYZ(p.uMax, vMinClamp(p.vMin), d0),
        toXYZ(p.uMax, vMinClamp(p.vMin), d1),
        toXYZ(p.uMax, p.vMax, d1),
        toXYZ(p.uMax, p.vMax, d0),
        toXYZ(-1, 0, 0)
      );
      pushQuadWithNormal(
        positions,
        toXYZ(p.uMin, p.vMin, d0),
        toXYZ(p.uMax, p.vMin, d0),
        toXYZ(p.uMax, p.vMin, d1),
        toXYZ(p.uMin, p.vMin, d1),
        toXYZ(0, 1, 0)
      );
      pushQuadWithNormal(
        positions,
        toXYZ(p.uMin, p.vMax, d0),
        toXYZ(p.uMin, p.vMax, d1),
        toXYZ(p.uMax, p.vMax, d1),
        toXYZ(p.uMax, p.vMax, d0),
        toXYZ(0, -1, 0)
      );

      // Pocket bottom cap (normal faces out of pocket)
      pushQuadWithNormal(
        positions,
        toXYZ(p.uMin, p.vMin, dInner),
        toXYZ(p.uMax, p.vMin, dInner),
        toXYZ(p.uMax, p.vMax, dInner),
        toXYZ(p.uMin, p.vMax, dInner),
        nVec
      );
    }
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.computeVertexNormals();
  const geom = mergeVertices(raw, 1e-4);
  applyWoodUVs(geom);
  geom.center();
  return geom;
}

function vMinClamp(v: number): number {
  return v;
}
