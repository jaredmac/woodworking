import * as THREE from 'three';

// Geometry cache for performance
/** Cache of reusable wood box BufferGeometries keyed by dimensions and taper. */
export const woodGeometryCache = new Map<string, THREE.BufferGeometry>();
/** Cache of reusable EdgesGeometry instances keyed by part dimensions or geometry id. */
export const edgesGeometryCache = new Map<string, THREE.BufferGeometry>();

/**
 * Applies lengthwise wood grain UV mapping to an arbitrary BufferGeometry
 * ensuring the grain aligns with the board's longest dimension.
 */
export function applyWoodUVs(geom: THREE.BufferGeometry) {
  geom.computeBoundingBox();
  const bbox = geom.boundingBox;
  if (!bbox) return;

  const dx = bbox.max.x - bbox.min.x;
  const dy = bbox.max.y - bbox.min.y;
  const dz = bbox.max.z - bbox.min.z;
  const maxDim = Math.max(dx, dy, dz);
  let grainAxis = 'x';
  if (dy === maxDim) grainAxis = 'y';
  else if (dz === maxDim) grainAxis = 'z';

  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const count = pos.count;
  const uvArray = new Float32Array(count * 2);

  const scaleAlong = 36.0;
  const scaleAcross = 16.0;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm ? norm.getX(i) : 0);
    const ny = Math.abs(norm ? norm.getY(i) : 0);
    const nz = Math.abs(norm ? norm.getZ(i) : 0);

    let u = 0, v = 0;
    if (grainAxis === 'x') {
      v = (x - bbox.min.x) / scaleAlong;
      u = ny >= nz ? (z - bbox.min.z) / scaleAcross : (y - bbox.min.y) / scaleAcross;
    } else if (grainAxis === 'y') {
      v = (y - bbox.min.y) / scaleAlong;
      u = nx >= nz ? (z - bbox.min.z) / scaleAcross : (x - bbox.min.x) / scaleAcross;
    } else {
      v = (z - bbox.min.z) / scaleAlong;
      u = nx >= ny ? (y - bbox.min.y) / scaleAcross : (x - bbox.min.x) / scaleAcross;
    }
    uvArray[i * 2] = u;
    uvArray[i * 2 + 1] = v;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
}

/** Reverses triangle winding order on a BufferGeometry after axis swaps that invert handedness. */
export function flipWindingOrder(geom: THREE.BufferGeometry) {
  const pos = geom.attributes.position;
  if (geom.index) {
    const arr = geom.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    geom.index.needsUpdate = true;
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
      pos.setXYZ(i + 1, x2, y2, z2);
      pos.setXYZ(i + 2, x1, y1, z1);
    }
    pos.needsUpdate = true;
  }
}

/** Remaps ExtrudeGeometry coordinates from Spec space (Z up) to Three.js space (Y up) with wood UVs. */
export function remapExtrudeToThree(geom: THREE.BufferGeometry) {
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Spec X -> Three.js X
    // Spec Y -> Three.js Z
    // Spec Z -> Three.js Y
    pos.setXYZ(i, x, z, y);
  }
  pos.needsUpdate = true;
  flipWindingOrder(geom);
  geom.computeVertexNormals();
  applyWoodUVs(geom);
}
