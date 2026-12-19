import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { InternalPartDef } from './types';
import { applyWoodUVs, flipWindingOrder, remapExtrudeToThree } from './geometryUtils';

type Pt2 = [number, number];

function signedArea(poly: Pt2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function ensureCCW(poly: Pt2[]): Pt2[] {
  return signedArea(poly) < 0 ? [...poly].reverse() : poly;
}

function clipConvexHalfPlane(poly: Pt2[], a: Pt2, b: Pt2, keepLeft: boolean): Pt2[] {
  if (poly.length < 3) return [];
  const sign = keepLeft ? 1 : -1;
  const cross = (p: Pt2) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  const eps = 1e-6;
  const out: Pt2[] = [];

  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % poly.length];
    const dCur = cross(cur);
    const dNxt = cross(nxt);
    const inCur = dCur >= -eps;
    const inNxt = dNxt >= -eps;

    if (inCur && inNxt) {
      out.push(nxt);
    } else if (inCur && !inNxt) {
      const t = dCur / (dCur - dNxt);
      out.push([cur[0] + t * (nxt[0] - cur[0]), cur[1] + t * (nxt[1] - cur[1])]);
    } else if (!inCur && inNxt) {
      const t = dCur / (dCur - dNxt);
      out.push([cur[0] + t * (nxt[0] - cur[0]), cur[1] + t * (nxt[1] - cur[1])]);
      out.push(nxt);
    }
  }

  // Deduplicate near-identical consecutive vertices
  const deduped: Pt2[] = [];
  for (const pt of out) {
    if (
      deduped.length === 0 ||
      Math.hypot(pt[0] - deduped[deduped.length - 1][0], pt[1] - deduped[deduped.length - 1][1]) > 1e-5
    ) {
      deduped.push(pt);
    }
  }
  if (
    deduped.length >= 2 &&
    Math.hypot(deduped[0][0] - deduped[deduped.length - 1][0], deduped[0][1] - deduped[deduped.length - 1][1]) <= 1e-5
  ) {
    deduped.pop();
  }
  return deduped.length >= 3 && Math.abs(signedArea(deduped)) > 1e-4 ? deduped : [];
}

/**
 * Computes `subject \ clipper` as a list of disjoint convex 2D polygons.
 * Both `subject` and `clipper` are assumed convex.
 */
export function subtractConvex2D(subject: Pt2[], clipper: Pt2[]): Pt2[][] {
  if (subject.length < 3) return [];
  if (clipper.length < 3) return [subject];
  const clipCCW = ensureCCW(clipper);
  let remaining = ensureCCW(subject);
  const pieces: Pt2[][] = [];

  for (let i = 0; i < clipCCW.length; i++) {
    const a = clipCCW[i];
    const b = clipCCW[(i + 1) % clipCCW.length];
    const outside = clipConvexHalfPlane(remaining, a, b, false);
    if (outside.length >= 3) {
      pieces.push(outside);
    }
    remaining = clipConvexHalfPlane(remaining, a, b, true);
    if (remaining.length < 3) break;
  }

  return pieces;
}

function extrude2DPiece(
  pts: Pt2[],
  dStart: number,
  dLen: number,
  axis: 'x' | 'y' | 'z'
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: dLen,
    bevelEnabled: false
  });
  geom.translate(0, 0, dStart);

  if (axis === 'y') {
    geom.computeVertexNormals();
  } else if (axis === 'x') {
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const d = pos.getZ(i);
      pos.setXYZ(i, d, v, u);
    }
    pos.needsUpdate = true;
    flipWindingOrder(geom);
    geom.computeVertexNormals();
  } else {
    remapExtrudeToThree(geom);
    geom.deleteAttribute('uv');
  }
  return mergeVertices(geom, 1e-4);
}

function intersectConvex2D(subject: Pt2[], clipper: Pt2[]): Pt2[] {
  if (subject.length < 3 || clipper.length < 3) return [];
  const clipCCW = ensureCCW(clipper);
  let out = ensureCCW(subject);
  for (let i = 0; i < clipCCW.length; i++) {
    out = clipConvexHalfPlane(out, clipCCW[i], clipCCW[(i + 1) % clipCCW.length], true);
    if (out.length < 3) return [];
  }
  return out;
}

function isPointStrictlyInsideConvex(pt: Pt2, polyCCW: Pt2[], eps = 1e-4): boolean {
  for (let i = 0; i < polyCCW.length; i++) {
    const a = polyCCW[i];
    const b = polyCCW[(i + 1) % polyCCW.length];
    const cross = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]);
    if (cross <= eps) return false;
  }
  return true;
}

function clipSegmentToConvex(p0: Pt2, p1: Pt2, polyCCW: Pt2[]): [number, number] | null {
  let tMin = 0;
  let tMax = 1;
  const eps = 1e-6;
  for (let i = 0; i < polyCCW.length; i++) {
    const a = polyCCW[i];
    const b = polyCCW[(i + 1) % polyCCW.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const d0 = ex * (p0[1] - a[1]) - ey * (p0[0] - a[0]);
    const d1 = ex * (p1[1] - a[1]) - ey * (p1[0] - a[0]);
    if (d0 < -eps && d1 < -eps) return null;
    if (d0 >= -eps && d1 < -eps) {
      tMax = Math.min(tMax, d0 / (d0 - d1));
    } else if (d0 < -eps && d1 >= -eps) {
      tMin = Math.max(tMin, d0 / (d0 - d1));
    }
    if (tMax - tMin <= 1e-5) return null;
  }
  return tMax - tMin > 1e-5 ? [tMin, tMax] : null;
}

function mergeIntervals(intervals: [number, number][]): [number, number][] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    if (sorted[i][0] <= last[1] + 1e-5) {
      last[1] = Math.max(last[1], sorted[i][1]);
    } else {
      merged.push([sorted[i][0], sorted[i][1]]);
    }
  }
  return merged;
}

function subtractIntervals(base: [number, number], cuts: [number, number][]): [number, number][] {
  const merged = mergeIntervals(cuts);
  const out: [number, number][] = [];
  let cursor = base[0];
  for (const [c0, c1] of merged) {
    if (c1 <= cursor + 1e-5) continue;
    if (c0 >= base[1] - 1e-5) break;
    if (c0 > cursor + 1e-5) {
      out.push([cursor, Math.min(c0, base[1])]);
    }
    cursor = Math.max(cursor, c1);
  }
  if (cursor < base[1] - 1e-5) {
    out.push([cursor, base[1]]);
  }
  return out;
}

export function insertTJunctions(polys: Pt2[][]): Pt2[][] {
  if (polys.length <= 1) return polys;
  const allVerts: Pt2[] = [];
  for (const p of polys) {
    for (const v of p) allVerts.push(v);
  }
  return polys.map((poly) => {
    const out: Pt2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      out.push(a);
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-8) continue;
      const len = Math.sqrt(lenSq);
      const splits: { t: number; pt: Pt2 }[] = [];
      for (const v of allVerts) {
        const vx = v[0] - a[0];
        const vy = v[1] - a[1];
        const t = (vx * dx + vy * dy) / lenSq;
        if (t <= 1e-4 || t >= 1 - 1e-4) continue;
        const perpDist = Math.abs(vx * dy - vy * dx) / len;
        if (perpDist < 1e-4) {
          splits.push({ t, pt: [v[0], v[1]] });
        }
      }
      splits.sort((s1, s2) => s1.t - s2.t);
      for (const s of splits) {
        const prev = out[out.length - 1];
        if (Math.hypot(s.pt[0] - prev[0], s.pt[1] - prev[1]) > 1e-4) {
          out.push(s.pt);
        }
      }
    }
    return out;
  });
}

function buildExactHalfLapGeometry(
  basePoly: Pt2[],
  cuts: Pt2[][],
  planeDepth: number,
  keep: 'min' | 'max',
  planeAxis: 'x' | 'y' | 'z'
): THREE.BufferGeometry {
  const halfDepth = planeDepth / 2;
  const keepStart = keep === 'min' ? 0 : halfDepth;
  const keepEnd = keepStart + halfDepth;
  const cutStart = keep === 'min' ? halfDepth : 0;
  const cutEnd = cutStart + halfDepth;
  const keepOuterD = keep === 'min' ? 0 : planeDepth;
  const cutOuterD = keep === 'min' ? planeDepth : 0;

  let notchedPolys: Pt2[][] = [basePoly];
  for (const cut of cuts) {
    notchedPolys = notchedPolys.flatMap((poly) => subtractConvex2D(poly, cut));
  }
  notchedPolys = insertTJunctions(notchedPolys);

  const cutsCCW = cuts.map((c) => ensureCCW(c));
  let cutPolys: Pt2[][] = [];
  for (const cutCCW of cutsCCW) {
    const inter = intersectConvex2D(basePoly, cutCCW);
    if (inter.length >= 3) {
      let pieces = [inter];
      for (const existing of cutPolys) {
        pieces = pieces.flatMap((p) => subtractConvex2D(p, existing));
      }
      cutPolys.push(...pieces);
    }
  }
  cutPolys = insertTJunctions(cutPolys);

  const positions: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushCap = (poly: Pt2[], d: number, facePlusD: boolean) => {
    if (poly.length < 3) return;
    const vecs = poly.map(([u, v]) => new THREE.Vector2(u, v));
    const tris = THREE.ShapeUtils.triangulateShape(vecs, []);
    for (const [i0, i1, i2] of tris) {
      const p0: [number, number, number] = [poly[i0][0], poly[i0][1], d];
      const p1: [number, number, number] = [poly[i1][0], poly[i1][1], d];
      const p2: [number, number, number] = [poly[i2][0], poly[i2][1], d];
      if (facePlusD) {
        pushTri(p0, p1, p2);
      } else {
        pushTri(p0, p2, p1);
      }
    }
  };
  const pushWall = (a: Pt2, b: Pt2, d0: number, d1: number, outwardRight: boolean) => {
    if (d1 - d0 <= 1e-5 || Math.hypot(b[0] - a[0], b[1] - a[1]) <= 1e-5) return;
    const v0: [number, number, number] = [a[0], a[1], d0];
    const v1: [number, number, number] = [b[0], b[1], d0];
    const v2: [number, number, number] = [b[0], b[1], d1];
    const v3: [number, number, number] = [a[0], a[1], d1];
    if (outwardRight) {
      pushTri(v0, v1, v2);
      pushTri(v0, v2, v3);
    } else {
      pushTri(v0, v2, v1);
      pushTri(v0, v3, v2);
    }
  };

  // 1. Continuous outer cap on keep side
  pushCap(basePoly, keepOuterD, keep === 'max');

  // 2. Outer cap on cut side (un-notched regions)
  for (const poly of notchedPolys) {
    pushCap(poly, cutOuterD, keep === 'min');
  }

  // 3. Step cap at halfDepth (pocket bottoms)
  for (const poly of cutPolys) {
    pushCap(poly, halfDepth, keep === 'min');
  }

  // 4. Outer perimeter walls of basePoly partitioned by cuts
  const lerpPt = (a: Pt2, b: Pt2, t: number): Pt2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  for (let i = 0; i < basePoly.length; i++) {
    const a = basePoly[i];
    const b = basePoly[(i + 1) % basePoly.length];
    const cutIntervals: [number, number][] = [];
    for (const cutCCW of cutsCCW) {
      const seg = clipSegmentToConvex(a, b, cutCCW);
      if (seg) cutIntervals.push(seg);
    }
    const mergedCuts = mergeIntervals(cutIntervals);
    const fullIntervals = subtractIntervals([0, 1], mergedCuts);
    for (const [t0, t1] of fullIntervals) {
      const p0 = lerpPt(a, b, t0);
      const p1 = lerpPt(a, b, t1);
      pushWall(p0, p1, 0, halfDepth, true);
      pushWall(p0, p1, halfDepth, planeDepth, true);
    }
    for (const [t0, t1] of mergedCuts) {
      pushWall(lerpPt(a, b, t0), lerpPt(a, b, t1), keepStart, keepEnd, true);
    }
  }

  // 5. Interior pocket walls from cut edges inside basePoly
  for (let cIdx = 0; cIdx < cutsCCW.length; cIdx++) {
    const cutCCW = cutsCCW[cIdx];
    for (let i = 0; i < cutCCW.length; i++) {
      const a = cutCCW[i];
      const b = cutCCW[(i + 1) % cutCCW.length];
      const baseSeg = clipSegmentToConvex(a, b, basePoly);
      if (!baseSeg) continue;
      const otherCuts: [number, number][] = [];
      for (let j = 0; j < cutsCCW.length; j++) {
        if (j === cIdx) continue;
        const ov = clipSegmentToConvex(a, b, cutsCCW[j]);
        if (ov) otherCuts.push(ov);
      }
      const pocketSegs = subtractIntervals(baseSeg, otherCuts);
      for (const [t0, t1] of pocketSegs) {
        const p0 = lerpPt(a, b, t0);
        const p1 = lerpPt(a, b, t1);
        const mid: Pt2 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
        if (!isPointStrictlyInsideConvex(mid, basePoly)) continue;
        pushWall(p0, p1, cutStart, cutEnd, false);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  if (planeAxis === 'y') {
    geom.computeVertexNormals();
  } else if (planeAxis === 'x') {
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const d = pos.getZ(i);
      pos.setXYZ(i, d, v, u);
    }
    pos.needsUpdate = true;
    flipWindingOrder(geom);
    geom.computeVertexNormals();
  } else {
    remapExtrudeToThree(geom);
    geom.deleteAttribute('uv');
  }
  return mergeVertices(geom, 1e-4);
}

/**
 * Builds a single welded 3D BufferGeometry for a half-lapped board or polygon:
 * - When `planeAxis === axis` (standard half-lap), constructs the exact manifold boundary
 *   without internal split seams along the thickness plane.
 * - When `planeAxis !== axis` (cross-axis split), splits the 2D profile and subtracts cuts.
 */
export function createHalfLapGeometry(
  part: InternalPartDef,
  dimWidth: number,
  dimHeight: number,
  dimDepth: number
): THREE.BufferGeometry {
  const axis = part._halfLapAxis || 'y';
  const keep = part._halfLapKeep || 'min';
  const cuts = part._halfLapCuts || [];
  const planeAxis: 'x' | 'y' | 'z' =
    part.shape === 'profile' ? (part.extrudeAxis || 'z') : axis;

  const planeDepth = planeAxis === 'x' ? dimWidth : planeAxis === 'y' ? dimDepth : dimHeight;
  const su = planeAxis === 'x' ? dimDepth : dimWidth;
  const sv = planeAxis === 'z' ? dimDepth : dimHeight;

  const basePoly: Pt2[] = ensureCCW(
    part.shape === 'profile' && Array.isArray(part.profile) && part.profile.length >= 3
      ? part.profile
      : [
          [0, 0],
          [su, 0],
          [su, sv],
          [0, sv]
        ]
  );

  let finalGeom: THREE.BufferGeometry;

  if (planeAxis === axis) {
    finalGeom = buildExactHalfLapGeometry(basePoly, cuts, planeDepth, keep, planeAxis);
  } else {
    const geoms: THREE.BufferGeometry[] = [];
    const splitOnU =
      (planeAxis === 'x' && axis === 'y') ||
      (planeAxis === 'y' && axis === 'x') ||
      (planeAxis === 'z' && axis === 'x');
    const mid = (splitOnU ? su : sv) / 2;
    const span = Math.max(su, sv) * 2 + 10;

    const aMin: Pt2 = splitOnU ? [mid, -span] : [-span, mid];
    const bMin: Pt2 = splitOnU ? [mid, span] : [span, mid];
    const keepHalf = clipConvexHalfPlane(
      basePoly,
      aMin,
      bMin,
      splitOnU ? keep === 'min' : keep === 'max'
    );
    const cutHalf = clipConvexHalfPlane(
      basePoly,
      aMin,
      bMin,
      splitOnU ? keep === 'max' : keep === 'min'
    );

    if (keepHalf.length >= 3) {
      geoms.push(extrude2DPiece(keepHalf, 0, planeDepth, planeAxis));
    }
    let notchedPolys: Pt2[][] = cutHalf.length >= 3 ? [cutHalf] : [];
    for (const cut of cuts) {
      notchedPolys = notchedPolys.flatMap((poly) => subtractConvex2D(poly, cut));
    }
    for (const poly of notchedPolys) {
      geoms.push(extrude2DPiece(poly, 0, planeDepth, planeAxis));
    }

    const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
    finalGeom = merged ? mergeVertices(merged) : geoms[0];
    finalGeom.computeVertexNormals();
  }

  applyWoodUVs(finalGeom);
  finalGeom.center();
  return finalGeom;
}
