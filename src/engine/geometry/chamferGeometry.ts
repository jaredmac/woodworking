import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyWoodUVs, remapExtrudeToThree } from './geometryUtils';
import { resolveTaperConfig } from './boxGeometry';

/**
 * Calculates ordered 2D polygon vertices for a rectangle [0, w] x [0, h]
 * with corner chamfers [Bottom-Left, Top-Left, Bottom-Right, Top-Right].
 */
export function buildChamferShape(w: number, h: number, chamfers: [number, number, number, number]): [number, number][] {
  const [cBL, cTL, cBR, cTR] = chamfers;
  if (cBR >= w && cTR >= w && cBL === 0 && cTL === 0) {
    return [[0, 0], [w, w], [w, h - w], [0, h]];
  }
  if (cBL >= w && cTL >= w && cBR === 0 && cTR === 0) {
    return [[w, 0], [w, h], [0, h - w], [0, w]];
  }
  const pts: [number, number][] = [];
  pts.push([cBL, 0]);
  if (cBR > 0) {
    pts.push([w - cBR, 0]);
    pts.push([w, cBR]);
  } else {
    pts.push([w, 0]);
  }
  if (cTR > 0) {
    pts.push([w, h - cTR]);
    pts.push([w - cTR, h]);
  } else {
    pts.push([w, h]);
  }
  if (cTL > 0) {
    pts.push([cTL, h]);
    pts.push([0, h - cTL]);
  } else {
    pts.push([0, h]);
  }
  if (cBL > 0) {
    pts.push([0, cBL]);
  }
  return pts;
}

/**
 * Creates 2D chamfered shelf / panel geometry (used for asymmetric corner-cut boards such as corner_shelf.json)
 */
export function createChamferGeometry(sizeX: number, sizeY: number, sizeZ: number, chamfers: [number, number, number, number]): THREE.BufferGeometry {
  const pts = buildChamferShape(sizeX, sizeY, chamfers);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  let geom: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: sizeZ,
    bevelEnabled: false
  });
  geom = mergeVertices(geom);
  remapExtrudeToThree(geom);
  geom.center();
  return geom;
}

/**
 * Checks whether a chamfer specification is an asymmetric 2D plan-view miter cut (like in corner_shelf.json)
 * vs. a 3D perimeter edge chamfer around a tabletop, shelf, base, or leg.
 */
export function isAsymmetricPlanChamfer(chamfer?: number | [number, number, number, number]): chamfer is [number, number, number, number] {
  if (!Array.isArray(chamfer) || chamfer.length < 4) return false;
  const minC = Math.min(chamfer[0], chamfer[1], chamfer[2], chamfer[3]);
  const maxC = Math.max(chamfer[0], chamfer[1], chamfer[2], chamfer[3]);
  return (maxC - minC > 0.05) || maxC > 2.0;
}

/**
 * Builds a true 3D perimeter-chamfered board or leg geometry with flat-shaded chamfer facets
 * and lengthwise wood-grain UVs.
 * - For horizontal boards/tabletops/shelves: supports:
 *   * 'top' (default): flat bottom surface, vertical lower rim, and 45° top perimeter chamfer.
 *   * 'bottom' (undercut / reverse / Swiss-edge bevel): full-width flat top surface, crisp upper vertical land,
 *     and inward-sloping bottom undercut bevel around all 4 underside edges.
 *   * 'both': beveled perimeter on both top and bottom edges with a central vertical land.
 * - For vertical legs/posts: chamfers the 4 vertical corners along the post length.
 */
/**
 * Generates (inset, dyOffset) samples for a classic Roman Ogee (cyma recta) edge profile
 * from the outer edge (inset=0, dyOffset=0) up to the inner flat face (inset=s, dyOffset=h).
 */
export function buildOgeeCurveSamples(h: number, s: number, steps = 10): [number, number][] {
  const pts: [number, number][] = [
    [0, 0],
    [s * 0.12, 0],
  ];
  for (let k = 0; k <= steps; k++) {
    const p = k / steps;
    const u = 0.12 + 0.88 * p;
    const t = 0.05 + 0.95 * (0.5 - 0.5 * Math.cos(Math.PI * p));
    pts.push([s * u, h * t]);
  }
  return pts;
}

export function createPerimeterChamferBoxGeometry(
  dx: number,
  dy: number,
  dz: number,
  chamferSpec?: number | [number, number, number, number],
  taper?: number,
  chamferEdge?: 'top' | 'bottom' | 'both',
  taperEnd?: 'bottom' | 'top',
  edgeProfile: 'chamfer' | 'ogee' = 'chamfer'
): THREE.BufferGeometry {
  const rawC = typeof chamferSpec === 'number'
    ? chamferSpec
    : (Array.isArray(chamferSpec) && chamferSpec.length > 0 ? Math.max(...chamferSpec) : 0.375);
  const resolvedEdge: 'top' | 'bottom' | 'both' =
    chamferEdge === 'bottom' || chamferEdge === 'both' || chamferEdge === 'top'
      ? chamferEdge
      : (typeof chamferSpec === 'number' && chamferSpec < 0 ? 'bottom' : 'top');
  const cVal = Math.max(0.18, Math.abs(rawC) || 0.375);
  const isVerticalPost = dy > dx * 1.5 && dy > dz * 1.5;
  const isVerticalFrontPanel = !isVerticalPost && dz < dx * 0.6 && dz < dy * 0.6;
  if (isVerticalFrontPanel) {
    const panelGeom = createPerimeterChamferBoxGeometry(dx, dz, dy, chamferSpec, undefined, chamferEdge, undefined, edgeProfile);
    panelGeom.rotateX(-Math.PI / 2);
    applyWoodUVs(panelGeom);
    return panelGeom;
  }

  const positions: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number]
  ) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  if (!isVerticalPost) {
    const minHoriz = Math.min(dx, dz);
    const makeRectRing = (halfW: number, halfD: number, y: number): [number, number, number][] => [
      [-halfW, y,  halfD], // 0: back-left (+Z)
      [ halfW, y,  halfD], // 1: back-right (+Z)
      [ halfW, y, -halfD], // 2: front-right (-Z)
      [-halfW, y, -halfD], // 3: front-left (-Z)
    ];

    let rings: [number, number, number][][] = [];

    if (edgeProfile === 'ogee') {
      const hMax = resolvedEdge === 'both'
        ? Math.min(dy * 0.42, Math.max(0.28, cVal * 0.72))
        : Math.min(dy * 0.68, Math.max(0.32, cVal * 0.92));
      const sMax = Math.min(minHoriz * 0.15, Math.max(0.42, cVal * 1.15));

      const botSamples = buildOgeeCurveSamples(hMax, sMax);
      const topSamples = buildOgeeCurveSamples(hMax, sMax);

      if (resolvedEdge === 'bottom') {
        for (let i = botSamples.length - 1; i >= 0; i--) {
          const [ins, dyOff] = botSamples[i];
          rings.push(makeRectRing(dx / 2 - ins, dz / 2 - ins, -dy / 2 + hMax - dyOff));
        }
        rings.push(makeRectRing(dx / 2, dz / 2, dy / 2));
      } else if (resolvedEdge === 'both') {
        for (let i = botSamples.length - 1; i >= 0; i--) {
          const [ins, dyOff] = botSamples[i];
          rings.push(makeRectRing(dx / 2 - ins, dz / 2 - ins, -dy / 2 + hMax - dyOff));
        }
        for (let i = 0; i < topSamples.length; i++) {
          const [ins, dyOff] = topSamples[i];
          rings.push(makeRectRing(dx / 2 - ins, dz / 2 - ins, dy / 2 - hMax + dyOff));
        }
      } else {
        rings.push(makeRectRing(dx / 2, dz / 2, -dy / 2));
        for (let i = 0; i < topSamples.length; i++) {
          const [ins, dyOff] = topSamples[i];
          rings.push(makeRectRing(dx / 2 - ins, dz / 2 - ins, dy / 2 - hMax + dyOff));
        }
      }
    } else if (resolvedEdge === 'bottom') {
      // Undercut / bottom perimeter chamfer:
      // Inset bottom flat surface, sloped undercut bevel facets, vertical upper land, and full-width flat top surface
      const bBot = Math.min(dy * 0.7, Math.max(0.35, cVal * 0.85));
      const sBot = Math.min(minHoriz * 0.15, Math.max(0.75, cVal * 1.5));
      rings = [
        makeRectRing(dx / 2 - sBot, dz / 2 - sBot, -dy / 2), // 0: inset bottom surface perimeter
        makeRectRing(dx / 2, dz / 2, -dy / 2 + bBot),        // 1: transition from undercut bevel to vertical upper rim
        makeRectRing(dx / 2, dz / 2, dy / 2),                // 2: full-width flat top surface perimeter
      ];
    } else if (resolvedEdge === 'both') {
      // Double chamfer on both top and bottom perimeter edges
      const bBoth = Math.min(dy * 0.36, Math.max(0.22, cVal * 0.6));
      const sBoth = Math.min(minHoriz * 0.12, Math.max(0.375, cVal));
      rings = [
        makeRectRing(dx / 2 - sBoth, dz / 2 - sBoth, -dy / 2),
        makeRectRing(dx / 2, dz / 2, -dy / 2 + bBoth),
        makeRectRing(dx / 2, dz / 2, dy / 2 - bBoth),
        makeRectRing(dx / 2 - sBoth, dz / 2 - sBoth, dy / 2),
      ];
    } else {
      // Top perimeter chamfer ('top'):
      // Full-width flat bottom surface, vertical lower rim, and 45° top perimeter chamfer
      const bTop = Math.min(dy * 0.5, Math.max(0.25, cVal * 0.75));
      const sTop = Math.min(minHoriz * 0.12, Math.max(0.375, cVal));
      rings = [
        makeRectRing(dx / 2, dz / 2, -dy / 2),               // 0: full-width flat bottom perimeter
        makeRectRing(dx / 2, dz / 2, dy / 2 - bTop),         // 1: top of vertical lower perimeter rim
        makeRectRing(dx / 2 - sTop, dz / 2 - sTop, dy / 2),  // 2: inset top surface perimeter
      ];
    }

    // Stitch each consecutive pair of rectangular rings into perimeter side and bevel quads
    for (let r = 0; r < rings.length - 1; r++) {
      const lower = rings[r];
      const upper = rings[r + 1];
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        pushQuad(lower[i], lower[next], upper[next], upper[i]);
      }
    }

    const topRing = rings[rings.length - 1];
    const botRing = rings[0];

    // Top flat surface (+Y normal)
    pushQuad(topRing[0], topRing[1], topRing[2], topRing[3]);

    // Bottom flat surface (-Y normal)
    pushQuad(botRing[0], botRing[3], botRing[2], botRing[1]);
  } else {
    // Vertical leg or post: chamfer the 4 vertical corners along the leg
    const minCross = Math.min(dx, dz);
    const cornerClip = Math.min(minCross * 0.25, Math.max(0.18, cVal));
    const taperCfg = resolveTaperConfig(taper, minCross, taperEnd);
    const botScale = taperCfg.hasTaper && taperCfg.end === 'bottom' ? taperCfg.ratio : 1.0;
    const topScale = taperCfg.hasTaper && taperCfg.end === 'top' ? taperCfg.ratio : 1.0;

    const makeOctRing = (halfW: number, halfD: number, clip: number, y: number, scaleXZ = 1.0): [number, number, number][] => {
      const hw = Math.max(0.05, halfW * scaleXZ);
      const hd = Math.max(0.05, halfD * scaleXZ);
      const c = Math.max(0.02, Math.min(clip * scaleXZ, hw * 0.45, hd * 0.45));
      return [
        [-hw + c, y,  hd],
        [ hw - c, y,  hd],
        [ hw,     y,  hd - c],
        [ hw,     y, -hd + c],
        [ hw - c, y, -hd],
        [-hw + c, y, -hd],
        [-hw,     y, -hd + c],
        [-hw,     y,  hd - c],
      ];
    };

    const ringBot = makeOctRing(dx / 2, dz / 2, cornerClip, -dy / 2, botScale);
    const ringTop = makeOctRing(dx / 2, dz / 2, cornerClip, dy / 2, topScale);

    // Stitch the 8 vertical/chamfered faces and fan-triangulate the top and bottom octagonal caps
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      pushQuad(ringBot[i], ringBot[next], ringTop[next], ringTop[i]);
    }
    for (let i = 1; i < 7; i++) {
      pushTri(ringTop[0], ringTop[i], ringTop[i + 1]);
      pushTri(ringBot[0], ringBot[i + 1], ringBot[i]);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  applyWoodUVs(geom);
  return geom;
}
