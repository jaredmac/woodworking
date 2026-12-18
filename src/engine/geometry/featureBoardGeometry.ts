import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HoleDef } from '../../types/furniture';
import { InternalPartDef } from './types';
import { applyWoodUVs, flipWindingOrder } from './geometryUtils';

/** Appends a smooth rounded-rectangle contour (CCW for outer shapes, CW for holes) onto a THREE.Path. */
function addRoundedRectPath(
  path: THREE.Path,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  clockwise = false
) {
  const r = Math.max(0, Math.min(radius, w * 0.49, h * 0.49));
  if (r <= 0.01) {
    if (clockwise) {
      path.moveTo(x, y);
      path.lineTo(x, y + h);
      path.lineTo(x + w, y + h);
      path.lineTo(x + w, y);
    } else {
      path.moveTo(x, y);
      path.lineTo(x + w, y);
      path.lineTo(x + w, y + h);
      path.lineTo(x, y + h);
    }
    path.closePath();
    return;
  }

  if (clockwise) {
    // Clockwise winding for THREE.Shape.holes
    path.moveTo(x + r, y);
    path.absarc(x + r, y + r, r, -Math.PI / 2, Math.PI, true);
    path.lineTo(x, y + h - r);
    path.absarc(x + r, y + h - r, r, Math.PI, Math.PI / 2, true);
    path.lineTo(x + w - r, y + h);
    path.absarc(x + w - r, y + h - r, r, Math.PI / 2, 0, true);
    path.lineTo(x + w, y + r);
    path.absarc(x + w - r, y + r, r, 0, -Math.PI / 2, true);
    path.closePath();
  } else {
    // Counter-clockwise winding for outer THREE.Shape
    path.moveTo(x + r, y);
    path.lineTo(x + w - r, y);
    path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
    path.lineTo(x + w, y + h - r);
    path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
    path.lineTo(x + r, y + h);
    path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(x, y + r);
    path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
    path.closePath();
  }
}

/**
 * Creates a board geometry that supports:
 * - Precision roof-to-wall fitted contours (`part._customPolygon`)
 * - Rounded / curved corners and hollow curved-corner loops (`part.shape === 'rounded'`, `cornerRadius`, `wallThickness`)
 * - Through-holes / cutouts (`part.holes`: circular entry holes, rectangular/rounded_rect openings, arched cutouts)
 * - Gable pitched-roof walls (`part.shape === 'gable'`)
 * - Arched aprons/rails (`part.shape === 'arch'`)
 */
export function createBoardWithFeaturesGeometry(part: InternalPartDef, inferredEaveHeight?: number): THREE.BufferGeometry {
  const [ox, oy, oz] = part.origin;
  const [sx, sy, sz] = part.size;

  // Choose the 2D extrusion plane (explicit extrudeAxis overrides automatic thin-axis detection)
  let plane: 'xz' | 'yz' | 'xy' = 'xz';
  if (part._customPlane) {
    plane = part._customPlane;
  } else if (part.extrudeAxis === 'y') {
    plane = 'xz';
  } else if (part.extrudeAxis === 'x') {
    plane = 'yz';
  } else if (part.extrudeAxis === 'z') {
    plane = 'xy';
  } else if (part.shape === 'gable' || part.shape === 'arch') {
    plane = sx >= sy ? 'xz' : 'yz';
  } else if (sy <= sx && sy <= sz) {
    plane = 'xz';
  } else if (sx <= sy && sx <= sz) {
    plane = 'yz';
  } else {
    plane = 'xy';
  }

  const faceW = plane === 'xz' ? sx : (plane === 'yz' ? sy : sx);
  const faceH = plane === 'xz' ? sz : (plane === 'yz' ? sz : sy);
  const thickness = plane === 'xz' ? sy : (plane === 'yz' ? sx : sz);

  // Build the outer 2D board silhouette (custom roof-fitted polygon, gable, arched rail, or rectangle)
  const shape = new THREE.Shape();

  if (part._customPolygon && part._customPolygon.length >= 3) {
    const poly = part._customPolygon;
    shape.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) {
      shape.lineTo(poly[i][0], poly[i][1]);
    }
    shape.closePath();
  } else if (part.shape === 'gable') {
    const rawEave = part.eaveHeight !== undefined
      ? part.eaveHeight
      : (inferredEaveHeight !== undefined && inferredEaveHeight > 0.5 && inferredEaveHeight < faceH - 0.25
          ? inferredEaveHeight
          : faceH * 0.68);
    const eaveH = Math.max(0.25, Math.min(faceH - 0.25, rawEave));
    shape.moveTo(0, 0);
    shape.lineTo(faceW, 0);
    shape.lineTo(faceW, eaveH);
    shape.lineTo(faceW / 2, faceH);
    shape.lineTo(0, eaveH);
    shape.closePath();
  } else if (part.shape === 'arch') {
    const archMargin = Math.min(faceW * 0.15, 2.5);
    const archRise = Math.min(faceH * 0.55, faceH - 0.5);
    shape.moveTo(0, 0);
    shape.lineTo(archMargin, 0);
    shape.quadraticCurveTo(faceW / 2, archRise * 1.4, faceW - archMargin, 0);
    shape.lineTo(faceW, 0);
    shape.lineTo(faceW, faceH);
    shape.lineTo(0, faceH);
    shape.closePath();
  } else if (part.shape === 'rounded' || (part.cornerRadius !== undefined && part.cornerRadius > 0)) {
    const outerRadius = Math.min(
      Math.min(faceW, faceH) * 0.48,
      Math.max(0.25, part.cornerRadius ?? Math.min(faceW, faceH) * 0.18)
    );
    addRoundedRectPath(shape, 0, 0, faceW, faceH, outerRadius, false);

    // Optional hollow shell (e.g. open front/back bent-wood or waterfall side table loop)
    if (part.wallThickness !== undefined && part.wallThickness > 0) {
      const wt = Math.min(Math.min(faceW, faceH) * 0.4, Math.max(0.25, part.wallThickness));
      const innerW = faceW - wt * 2;
      const innerH = faceH - wt * 2;
      if (innerW > 0.25 && innerH > 0.25) {
        const innerHole = new THREE.Path();
        addRoundedRectPath(innerHole, wt, wt, innerW, innerH, Math.max(0.125, outerRadius - wt), true);
        shape.holes.push(innerHole);
      }
    }
  } else {
    shape.moveTo(0, 0);
    shape.lineTo(faceW, 0);
    shape.lineTo(faceW, faceH);
    shape.lineTo(0, faceH);
    shape.closePath();
  }

  // Punch through-holes in the 2D shape
  if (Array.isArray(part.holes) && part.holes.length > 0) {
    part.holes.forEach((h: HoleDef) => {
      if (!Array.isArray(h.center) || h.center.length < 2) return;

      // Resolve hole center into local 2D face coordinates [0..faceW, 0..faceH]
      let u = Number(h.center[0]) || faceW / 2;
      let v = Number(h.center[1]) || faceH / 2;

      if (h.center.length >= 3) {
        const [gx, gy, gz] = [Number(h.center[0]) || 0, Number(h.center[1]) || 0, Number(h.center[2]) || 0];
        if (plane === 'xz') {
          u = gx - ox;
          v = gz - oz;
        } else if (plane === 'yz') {
          u = gy - oy;
          v = gz - oz;
        } else {
          u = gx - ox;
          v = gy - oy;
        }
      } else {
        const originU = plane === 'yz' ? oy : ox;
        const originV = plane === 'xy' ? oy : oz;
        if ((u > faceW || u < 0) && u - originU >= 0 && u - originU <= faceW) {
          u = u - originU;
        }
        if ((v > faceH || v < 0) && v - originV >= 0 && v - originV <= faceH) {
          v = v - originV;
        }
      }

      // Clamp cutout bounds inside board margins and below any sloped roof ceiling
      const margin = 0.25;
      const maxTopAtU = part._roofCeilingFn ? part._roofCeilingFn(u) : faceH;

      if (h.shape === 'rect' || h.shape === 'arch' || h.shape === 'rounded_rect' || (h.size && !h.radius)) {
        const hw = Math.min(faceW - margin * 2, Math.max(0.375, Number(h.size?.[0]) || 1.5)) / 2;
        const hh = Math.min(maxTopAtU - margin * 2, Math.max(0.375, Number(h.size?.[1]) || 1.5)) / 2;
        const cu = Math.max(hw + margin, Math.min(faceW - hw - margin, u));
        const safeTop = part._roofCeilingFn
          ? Math.min(part._roofCeilingFn(cu - hw), part._roofCeilingFn(cu + hw))
          : faceH;
        const cv = Math.max(hh + margin, Math.min(safeTop - hh - margin, v));

        const holePath = new THREE.Path();
        if (h.shape === 'arch') {
          const rectTop = Math.max(cv - hh, cv + hh - hw);
          const archRy = Math.max(0.05, (cv + hh) - rectTop);
          holePath.moveTo(cu - hw, cv - hh);
          if (rectTop > cv - hh + 1e-4) {
            holePath.lineTo(cu - hw, rectTop);
          }
          holePath.absellipse(cu, rectTop, hw, archRy, Math.PI, 0, true, 0);
          holePath.lineTo(cu + hw, cv - hh);
          holePath.closePath();
        } else if (h.shape === 'rounded_rect') {
          const hr = Math.max(0.125, h.cornerRadius ?? Math.min(hw, hh) * 0.35);
          addRoundedRectPath(holePath, cu - hw, cv - hh, hw * 2, hh * 2, hr, true);
        } else {
          holePath.moveTo(cu - hw, cv - hh);
          holePath.lineTo(cu - hw, cv + hh);
          holePath.lineTo(cu + hw, cv + hh);
          holePath.lineTo(cu + hw, cv - hh);
          holePath.closePath();
        }
        shape.holes.push(holePath);
      } else {
        // Circular through-hole (default)
        const maxR = Math.min(faceW, maxTopAtU) * 0.44;
        const r = Math.min(maxR, Math.max(0.25, Number(h.radius) || (Array.isArray(h.size) ? Number(h.size[0]) / 2 : 0.75)));
        const cu = Math.max(r + margin, Math.min(faceW - r - margin, u));
        const safeTop = part._roofCeilingFn
          ? Math.min(part._roofCeilingFn(Math.max(0, cu - r)), part._roofCeilingFn(Math.min(faceW, cu + r)))
          : faceH;
        const cv = Math.max(r + margin, Math.min(safeTop - r - margin, v));

        const holePath = new THREE.Path();
        holePath.absarc(cu, cv, r, 0, Math.PI * 2, true);
        shape.holes.push(holePath);
      }
    });
  }

  // Extrude the 2D profile + holes into a 3D mesh and weld shared vertices
  let geom: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 32
  });
  geom = mergeVertices(geom);

  // Remap from ExtrudeGeometry's (u, v, depth) into Three.js (X=Spec.X, Y=Spec.Z, Z=Spec.Y)
  const pos = geom.attributes.position;
  if (plane === 'xz') {
    // u = Spec.X (Three.X), v = Spec.Z (Three.Y), depth = Spec.Y (Three.Z)
  } else if (plane === 'yz') {
    // u = Spec.Y (Three.Z), v = Spec.Z (Three.Y), depth = Spec.X (Three.X)
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const d = pos.getZ(i);
      pos.setXYZ(i, d, v, u);
    }
    pos.needsUpdate = true;
    flipWindingOrder(geom);
  } else {
    // 'xy': u = Spec.X (Three.X), v = Spec.Y (Three.Z), depth = Spec.Z (Three.Y)
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i);
      const v = pos.getY(i);
      const d = pos.getZ(i);
      pos.setXYZ(i, u, d, v);
    }
    pos.needsUpdate = true;
    flipWindingOrder(geom);
  }

  geom.center();
  geom.computeVertexNormals();
  applyWoodUVs(geom);
  return geom;
}
