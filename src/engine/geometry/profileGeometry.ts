import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartDef } from '../../types/furniture';
import { remapExtrudeToThree } from './geometryUtils';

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

    let extrudeGeom: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: dimDepth,
      bevelEnabled: false
    });
    extrudeGeom = mergeVertices(extrudeGeom);
    remapExtrudeToThree(extrudeGeom);
    extrudeGeom.center();
    return extrudeGeom;
  }

  return new THREE.BoxGeometry(part.size[0], part.size[2], part.size[1]);
}
