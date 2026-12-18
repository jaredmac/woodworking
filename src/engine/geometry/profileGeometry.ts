import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartDef } from '../../types/furniture';
import { applyWoodUVs, flipWindingOrder, remapExtrudeToThree } from './geometryUtils';

/**
 * Creates custom 2D polygon profile geometry extruded along depth/thickness,
 * with support for multi-segment extrusions.
 */
export function createProfileOrSegmentsGeometry(part: PartDef, dimDepth: number): THREE.BufferGeometry {
  if (part.segments && part.segments.length > 0) {
    const geometries: THREE.BufferGeometry[] = [];
    let currentZ = 0;

    for (const seg of part.segments) {
      const shape = new THREE.Shape();
      shape.moveTo(seg.profile[0][0], seg.profile[0][1]);
      for (let i = 1; i < seg.profile.length; i++) {
        shape.lineTo(seg.profile[i][0], seg.profile[i][1]);
      }
      shape.closePath();

      const segGeom = new THREE.ExtrudeGeometry(shape, {
        depth: seg.length,
        bevelEnabled: false
      });
      segGeom.translate(0, 0, currentZ);
      currentZ += seg.length;
      geometries.push(segGeom);
    }

    const merged = mergeGeometries(geometries, false);
    if (merged) {
      const welded = mergeVertices(merged);
      remapExtrudeToThree(welded);
      welded.center();
      return welded;
    }
  }

  if (part.profile && part.profile.length > 0) {
    const shape = new THREE.Shape();
    shape.moveTo(part.profile[0][0], part.profile[0][1]);
    for (let i = 1; i < part.profile.length; i++) {
      shape.lineTo(part.profile[i][0], part.profile[i][1]);
    }
    shape.closePath();

    // Support polygon inner cutouts (e.g. open triangles, A-frames, hollow brackets)
    if (Array.isArray(part.holes)) {
      for (const h of part.holes) {
        if (h.shape === 'polygon' && Array.isArray(h.points) && h.points.length >= 3) {
          const holePath = new THREE.Path();
          holePath.moveTo(h.points[0][0], h.points[0][1]);
          for (let i = 1; i < h.points.length; i++) {
            holePath.lineTo(h.points[i][0], h.points[i][1]);
          }
          holePath.closePath();
          shape.holes.push(holePath);
        }
      }
    }

    let extrudeGeom: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: dimDepth,
      bevelEnabled: false
    });
    extrudeGeom = mergeVertices(extrudeGeom);

    const axis = part.extrudeAxis || 'z';
    if (axis === 'y') {
      // Optional front-edge bevel for mitered case panels: slope the front face (z=0) back to bevelFront on the inner edge
      if (part.bevelFront && part.bevelFront > 0.01 && part.profile.length === 4) {
        const bevelDepth = Math.min(dimDepth * 0.45, part.bevelFront);
        const pts = part.profile;
        const edgeLen = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
        const isParallel = (a: [number, number], b: [number, number], c: [number, number], d: [number, number]) => {
          const l1 = edgeLen(a, b);
          const l2 = edgeLen(c, d);
          if (l1 < 1e-4 || l2 < 1e-4) return false;
          const dot = ((b[0] - a[0]) / l1) * ((d[0] - c[0]) / l2) + ((b[1] - a[1]) / l1) * ((d[1] - c[1]) / l2);
          return Math.abs(dot) > 0.99;
        };
        let innerPts: [number, number][] = [];
        if (isParallel(pts[0], pts[1], pts[2], pts[3])) {
          innerPts = edgeLen(pts[0], pts[1]) < edgeLen(pts[2], pts[3]) ? [pts[0], pts[1]] : [pts[2], pts[3]];
        } else if (isParallel(pts[1], pts[2], pts[3], pts[0])) {
          innerPts = edgeLen(pts[1], pts[2]) < edgeLen(pts[3], pts[0]) ? [pts[1], pts[2]] : [pts[3], pts[0]];
        }
        if (innerPts.length === 2) {
          const pos = extrudeGeom.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            if (Math.abs(pos.getZ(i)) < 0.005) {
              const vx = pos.getX(i);
              const vy = pos.getY(i);
              const isInner = innerPts.some(([iu, iv]) => Math.hypot(vx - iu, vy - iv) < 0.01);
              if (isInner) {
                pos.setZ(i, bevelDepth);
              }
            }
          }
          pos.needsUpdate = true;
        }
      }
      // [u, v] = [Spec X, Spec Z], extrude depth = Spec Y -> Three (X, Y, Z) = (u, v, depth)
      extrudeGeom.computeVertexNormals();
      applyWoodUVs(extrudeGeom);
    } else if (axis === 'x') {
      // [u, v] = [Spec Y, Spec Z], extrude depth = Spec X -> Three (X, Y, Z) = (depth, v, u)
      const pos = extrudeGeom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i);
        const v = pos.getY(i);
        const d = pos.getZ(i);
        pos.setXYZ(i, d, v, u);
      }
      pos.needsUpdate = true;
      flipWindingOrder(extrudeGeom);
      extrudeGeom.computeVertexNormals();
      applyWoodUVs(extrudeGeom);
    } else {
      remapExtrudeToThree(extrudeGeom);
    }

    extrudeGeom.center();
    return extrudeGeom;
  }

  return new THREE.BoxGeometry(part.size[0], part.size[2], part.size[1]);
}
