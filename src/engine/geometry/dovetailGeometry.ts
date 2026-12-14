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

/**
 * Computes equal-width interlocking finger bands across height H for a 90° box (finger) joint.
 * Uses an odd segment count so outer top/bottom edges belong to the complementary pin board.
 */
function computeBoxFingerBands(H: number): [number, number][] {
  const nSegments = H < 3.5 ? 5 : H < 7 ? 7 : 9;
  const fingerH = H / nSegments;
  const bands: [number, number][] = [];
  for (let i = 1; i < nSegments; i += 2) {
    bands.push([i * fingerH, (i + 1) * fingerH]);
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
 * Builds centered 3D geometry for a board with 1:6 through-dovetail tails/pins or 90° box-joint fingers.
 */
export function createDovetailBoardGeometry(
  dimWidth: number,
  dimHeight: number,
  dimDepth: number,
  joinery: 'dovetail_tails' | 'dovetail_pins' | 'box_tails' | 'box_pins',
  mateThickness = 0.5,
  pinEnd: 'front' | 'back' = 'back',
  frontDepthOverride?: number,
  backDepthOverride?: number
): THREE.BufferGeometry {
  const isBoxJoint = joinery === 'box_tails' || joinery === 'box_pins';
  const isTails = joinery === 'dovetail_tails' || joinery === 'box_tails';

  if (isTails) {
    const frontMate = Math.min(dimDepth * 0.28, Math.max(0.25, frontDepthOverride ?? mateThickness));
    const backMate = Math.min(dimDepth * 0.28, Math.max(0.25, backDepthOverride ?? mateThickness));
    const frontFlare = isBoxJoint ? 0 : frontMate / 6;
    const backFlare = isBoxJoint ? 0 : backMate / 6;
    const halfD = dimDepth / 2;
    const frontInnerZ = halfD - frontMate;
    const backInnerZ = halfD - backMate;
    const bands = isBoxJoint
      ? computeBoxFingerBands(dimHeight)
      : computeTailBands(dimHeight, Math.max(frontFlare, backFlare));

    const shape = new THREE.Shape();
    shape.moveTo(-backInnerZ, 0);
    for (const [yBot, yTop] of bands) {
      shape.lineTo(-backInnerZ, yBot + backFlare);
      shape.lineTo(-halfD, yBot - backFlare);
      shape.lineTo(-halfD, yTop + backFlare);
      shape.lineTo(-backInnerZ, yTop - backFlare);
    }
    shape.lineTo(-backInnerZ, dimHeight);
    shape.lineTo(frontInnerZ, dimHeight);
    for (let i = bands.length - 1; i >= 0; i--) {
      const [yBot, yTop] = bands[i];
      shape.lineTo(frontInnerZ, yTop - frontFlare);
      shape.lineTo(halfD, yTop + frontFlare);
      shape.lineTo(halfD, yBot - frontFlare);
      shape.lineTo(frontInnerZ, yBot + frontFlare);
    }
    shape.lineTo(frontInnerZ, 0);
    shape.closePath();

    const geo = extrudeZY(shape, dimWidth);
    geo.translate(-dimWidth / 2, -dimHeight / 2, 0);
    applyWoodUVs(geo);
    return geo;
  }

  // dovetail_pins / box_pins: front or back board (width = dimWidth along X, height = dimHeight along Y, thickness = dimDepth along Z)
  const mate = Math.min(dimWidth * 0.25, Math.max(0.25, mateThickness));
  const flare = isBoxJoint ? 0 : dimDepth / 6;
  const halfD = dimDepth / 2;
  const bands = isBoxJoint ? computeBoxFingerBands(dimHeight) : computeTailBands(dimHeight, flare);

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
    // shapeX = -z. For 'back', outer face is +halfD (shapeX = -halfD) and inner shoulder is -halfD (shapeX = +halfD).
    // For 'front', outer face is -halfD (shapeX = +halfD) and inner shoulder is +halfD (shapeX = -halfD).
    const sxShoulder = pinEnd === 'front' ? -halfD : halfD;
    const sxTip = pinEnd === 'front' ? halfD : -halfD;
    for (const [yBS, yBT, yTT, yTS] of pinIntervals) {
      const s = new THREE.Shape();
      s.moveTo(sxShoulder, yBS);
      s.lineTo(sxTip, yBT);
      s.lineTo(sxTip, yTT);
      s.lineTo(sxShoulder, yTS);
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
