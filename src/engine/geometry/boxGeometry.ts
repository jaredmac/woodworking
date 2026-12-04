import * as THREE from 'three';
import { woodGeometryCache } from './geometryUtils';

/**
 * Normalizes a taper specification into a strict inward scale ratio (< 1.0) and direction ('bottom' | 'top').
 * - Protects against LLMs specifying a foot width in inches (e.g. taper: 1.5 on a 2.5" leg) instead of a ratio (0.6),
 *   which previously multiplied the bottom vertices by > 1.0 and made the bottom of the leg wider than the top.
 * - 'bottom' (default): narrower at the bottom/floor (y < 0), full width at the top (y > 0).
 * - 'top' (reverse taper): narrower at the top (y > 0), full width at the bottom/floor (y < 0).
 */
export function resolveTaperConfig(
  taper: number | undefined,
  minCrossDim: number,
  taperEnd?: 'bottom' | 'top'
): { hasTaper: boolean; ratio: number; end: 'bottom' | 'top' } {
  const end: 'bottom' | 'top' = taperEnd === 'top' ? 'top' : 'bottom';
  if (taper === undefined || taper <= 0 || Math.abs(taper - 1.0) < 0.01) {
    return { hasTaper: false, ratio: 1.0, end };
  }
  let ratio = taper;
  if (ratio > 1.0) {
    // Convert inch dimension (e.g. 1.5" foot on a 2.5" or 3.0" leg) or inverted scale into an inward ratio < 1.0
    if (minCrossDim > 0 && ratio < minCrossDim) {
      ratio = ratio / minCrossDim;
    } else {
      ratio = 1.0 / ratio;
    }
  }
  ratio = Math.max(0.35, Math.min(0.85, ratio));
  return { hasTaper: true, ratio, end };
}

/**
 * Creates oriented box geometry where UVs ensure the wood grain
 * ALWAYS runs lengthwise relative to the individual piece (the primary woodworking grain rule).
 */
export function createWoodBoxGeometry(
  dx: number,
  dy: number,
  dz: number,
  taper?: number,
  taperEnd?: 'bottom' | 'top'
): THREE.BufferGeometry {
  const taperCfg = resolveTaperConfig(taper, Math.min(dx, dz), taperEnd);
  const key = taperCfg.hasTaper
    ? `${dx.toFixed(2)}_${dy.toFixed(2)}_${dz.toFixed(2)}_t${taperCfg.ratio.toFixed(2)}_${taperCfg.end}`
    : `${dx.toFixed(2)}_${dy.toFixed(2)}_${dz.toFixed(2)}`;
  if (woodGeometryCache.has(key)) {
    return woodGeometryCache.get(key)!;
  }

  const geom = new THREE.BoxGeometry(dx, dy, dz, 1, 1, 1);
  const posAttr = geom.attributes.position;
  const uvAttr = geom.attributes.uv;

  // Apply inward taper at either the bottom ('bottom', default) or top ('top') of the leg
  if (taperCfg.hasTaper) {
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const shouldScale = taperCfg.end === 'top' ? y > 0 : y < 0;
      if (shouldScale) {
        posAttr.setX(i, posAttr.getX(i) * taperCfg.ratio);
        posAttr.setZ(i, posAttr.getZ(i) * taperCfg.ratio);
      }
    }
    posAttr.needsUpdate = true;
    geom.computeVertexNormals();
  }

  // WOODWORKING RULE:
  // Grain always runs along the LONGEST dimension of the rectangular piece (the board length).
  let grainAxis: 'x' | 'y' | 'z' = 'x';
  const maxDim = Math.max(dx, dy, dz);
  if (dy === maxDim) {
    grainAxis = 'y';
  } else if (dz === maxDim) {
    grainAxis = 'z';
  } else {
    grainAxis = 'x';
  }

  // Real-world texture mapping scale (in inches)
  const scaleAlong = 36.0;  // Repeat cycle along length
  const scaleAcross = 16.0; // Repeat cycle across width

  for (let face = 0; face < 6; face++) {
    for (let v = 0; v < 4; v++) {
      const idx = face * 4 + v;
      const x = posAttr.getX(idx);
      const y = posAttr.getY(idx);
      const z = posAttr.getZ(idx);

      let u = 0;
      let vCoord = 0;

      if (grainAxis === 'x') {
        if (face === 2 || face === 3) {
          vCoord = (x + dx / 2) / scaleAlong;
          u = (z + dz / 2) / scaleAcross;
        } else if (face === 4 || face === 5) {
          vCoord = (x + dx / 2) / scaleAlong;
          u = (y + dy / 2) / scaleAcross;
        } else {
          u = (z + dz / 2) / scaleAcross;
          vCoord = (y + dy / 2) / scaleAcross;
        }
      } else if (grainAxis === 'y') {
        if (face === 4 || face === 5) {
          vCoord = (y + dy / 2) / scaleAlong;
          u = (x + dx / 2) / scaleAcross;
        } else if (face === 0 || face === 1) {
          vCoord = (y + dy / 2) / scaleAlong;
          u = (z + dz / 2) / scaleAcross;
        } else {
          u = (x + dx / 2) / scaleAcross;
          vCoord = (z + dz / 2) / scaleAcross;
        }
      } else {
        if (face === 2 || face === 3) {
          vCoord = (z + dz / 2) / scaleAlong;
          u = (x + dx / 2) / scaleAcross;
        } else if (face === 0 || face === 1) {
          vCoord = (z + dz / 2) / scaleAlong;
          u = (y + dy / 2) / scaleAcross;
        } else {
          u = (x + dx / 2) / scaleAcross;
          vCoord = (y + dy / 2) / scaleAcross;
        }
      }

      uvAttr.setXY(idx, u, vCoord);
    }
  }

  uvAttr.needsUpdate = true;
  woodGeometryCache.set(key, geom);
  return geom;
}
