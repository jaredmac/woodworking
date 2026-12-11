import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyWoodUVs } from './geometryUtils';

/**
 * Computes symmetric [yBot, yTop] dovetail tail intervals across height H.
 */
function computeTailBands(H: number, flare: number): [number, number][] {
  const count = H < 4.5 ? 2 : H < 8.5 ? 3 : 4;
  // Half-pins on outer edges (~12% of H, clamped), remaining divided among tails + pins
  const outerHalfPin = Math.max(flare * 2.2, H * 0.11);
  const innerSpan = Math.max(0.5, H - 2 * outerHalfPin);
  // Ratio: tail width = 2.0 units, pin width = 1.0 unit -> count * 2 + (count - 1) * 1
  const unit = innerSpan / (count * 2 + (count - 1));
  const tailW = unit * 2;
  const pinW = Math.max(flare * 2.4, unit);

  const bands: [number, number][] = [];
  let cursor = outerHalfPin;
  for (let i = 0; i < count; i++) {
    const y0 = cursor;
    const y1 = Math.min(H - outerHalfPin, y0 + tailW);
    bands.push([y0, y1]);
    cursor = y1 + pinW;
  }
  return bands;
}

function extrudeZY(shape: THREE.Shape, thicknessX: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessX,
    bevelEnabled: false,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds centered 3D geometry for a board with 1:6 through-dovetail tails on its front/back ends
 * or complementary dovetail pins on its left/right ends.
 */
export function createDovetailBoardGeometry(
  dimWidth: number,
  dimHeight: number,
  dimDepth: number,
  joinery: 'dovetail_tails' | 'dovetail_pins',
  mateThickness = 0.5
): THREE.BufferGeometry {
  if (joinery === 'dovetail_tails') {
    const mate = Math.min(dimDepth * 0.28, Math.max(0.25, mateThickness));
    const flare = mate / 6;
    const halfD = dimDepth / 2;
    const innerZ = halfD - mate;
    const bands = computeTailBands(dimHeight, flare);

    const shape = new THREE.Shape();
    shape.moveTo(-innerZ, 0);
    for (const [yBot, yTop] of bands) {
      shape.lineTo(-innerZ, yBot + flare);
      shape.lineTo(-halfD, yBot - flare);
      shape.lineTo(-halfD, yTop + flare);
      shape.lineTo(-innerZ, yTop - flare);
    }
    shape.lineTo(-innerZ, dimHeight);
    shape.lineTo(innerZ, dimHeight);
    for (let i = bands.length - 1; i >= 0; i--) {
      const [yBot, yTop] = bands[i];
      shape.lineTo(innerZ, yTop - flare);
      shape.lineTo(halfD, yTop + flare);
      shape.lineTo(halfD, yBot - flare);
      shape.lineTo(innerZ, yBot + flare);
    }
    shape.lineTo(innerZ, 0);
    shape.closePath();

    const geo = extrudeZY(shape, dimWidth);
    geo.translate(-dimWidth / 2, -dimHeight / 2, 0);
    applyWoodUVs(geo);
    return geo;
  }

  // dovetail_pins: front or back board (width = dimWidth along X, height = dimHeight along Y, thickness = dimDepth along Z)
  const mate = Math.min(dimWidth * 0.25, Math.max(0.25, mateThickness));
  const flare = dimDepth / 6;
  const halfD = dimDepth / 2;
  const bands = computeTailBands(dimHeight, flare);

  const pinIntervals: [number, number, number, number][] = [];
  pinIntervals.push([0, 0, bands[0][0] - flare, bands[0][0] + flare]);
  for (let i = 0; i < bands.length - 1; i++) {
    pinIntervals.push([
      bands[i][1] - flare,
      bands[i][1] + flare,
      bands[i + 1][0] - flare,
      bands[i + 1][0] + flare,
    ]);
  }
  const last = bands[bands.length - 1];
  pinIntervals.push([last[1] - flare, last[1] + flare, dimHeight, dimHeight]);

  const parts: THREE.BufferGeometry[] = [];
  const centerSpan = Math.max(0.1, dimWidth - 2 * mate);
  const centerGeo = new THREE.BoxGeometry(centerSpan, dimHeight, dimDepth);
  parts.push(centerGeo.toNonIndexed());
  centerGeo.dispose();

  const addCornerPins = (xPos: number) => {
    for (const [yBS, yBT, yTT, yTS] of pinIntervals) {
      const s = new THREE.Shape();
      s.moveTo(-(-halfD), yBS);
      s.lineTo(-(halfD), yBT);
      s.lineTo(-(halfD), yTT);
      s.lineTo(-(-halfD), yTS);
      s.closePath();
      const g = extrudeZY(s, mate);
      g.translate(xPos, -dimHeight / 2, 0);
      parts.push(g);
    }
  };

  addCornerPins(-dimWidth / 2);
  addCornerPins(dimWidth / 2 - mate);

  parts.forEach((p) => p.deleteAttribute('uv'));
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  applyWoodUVs(merged);
  return merged;
}
