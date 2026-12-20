import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FurnitureSpec, MaterialDef, WoodSpecies } from '../types/furniture';
import { PartMeshDef, SpecSceneBounds, RotationTransform } from './geometry/types';
import { applyWoodUVs, edgesGeometryCache, flipWindingOrder } from './geometry/geometryUtils';
import { createWoodBoxGeometry, resolveTaperConfig } from './geometry/boxGeometry';
import { createProfileOrSegmentsGeometry } from './geometry/profileGeometry';
import { buildOgeeCurveSamples, createChamferGeometry, createPerimeterChamferBoxGeometry, isAsymmetricPlanChamfer } from './geometry/chamferGeometry';
import { createBoardWithFeaturesGeometry } from './geometry/featureBoardGeometry';
import { createDovetailBoardGeometry } from './geometry/dovetailGeometry';
import { createHalfLapGeometry } from './geometry/halfLapGeometry';
import { createMortiseGeometry, createTenonGeometry } from './geometry/mortiseTenonGeometry';
import { preprocessPartsForSmartJoinery } from './joinery';

// Public API re-exports (keeps existing imports of '../engine/generator' working)
export type { PartMeshDef, SpecSceneBounds, RotationTransform } from './geometry/types';
export { createWoodBoxGeometry, resolveTaperConfig } from './geometry/boxGeometry';
export { createPerimeterChamferBoxGeometry } from './geometry/chamferGeometry';

/**
 * Converts a {@link FurnitureSpec} into centered, floor-grounded 3D part meshes and scene bounds.
 */
export function generateFurnitureGeometry(
  spec: FurnitureSpec,
  primarySpecies: WoodSpecies = 'white_oak'
): { parts: PartMeshDef[]; bounds: SpecSceneBounds } {
  const parts: PartMeshDef[] = [];
  const materialsMap = new Map<string, MaterialDef>();

  if (spec.material) {
    if (Array.isArray(spec.material)) {
      spec.material.forEach(m => materialsMap.set(m.name, m));
    } else {
      materialsMap.set(spec.material.name, spec.material);
    }
  }

  // Preprocess parts for through-holes and precision roof-to-wall gable joinery
  const activeParts = preprocessPartsForSmartJoinery(spec.parts);

  // Detect side wall height for fallback gable eave alignment
  let maxSideWallTopZ: number | undefined;
  activeParts.forEach(p => {
    if (p.role === 'side' || p.id.toLowerCase().includes('wall_left') || p.id.toLowerCase().includes('wall_right')) {
      const topZ = p.origin[2] + p.size[2];
      maxSideWallTopZ = maxSideWallTopZ !== undefined ? Math.max(maxSideWallTopZ, topZ) : topZ;
    }
  });

  // 1. Calculate overall bounding box in Spec coordinates to center the piece
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  activeParts.forEach(p => {
    const [ox, oy, oz] = p.origin;
    const [sx, sy, sz] = p.size;
    minX = Math.min(minX, ox);
    maxX = Math.max(maxX, ox + sx);
    minY = Math.min(minY, oy);
    maxY = Math.max(maxY, oy + sy);
    minZ = Math.min(minZ, oz);
    maxZ = Math.max(maxZ, oz + sz);
  });

  if (!isFinite(minX)) {
    minX = 0; maxX = 30;
    minY = 0; maxY = 30;
    minZ = 0; maxZ = 30;
  }

  const centerOffsetX = (minX + maxX) / 2;
  const centerOffsetZ = (minY + maxY) / 2;
  const floorOffsetY = minZ; // Bottom rests on ground floor at Three.js Y = 0

  const totalWidth = maxX - minX;
  const totalHeight = maxZ - minZ;
  const totalDepth = maxY - minY;

  // 2. Build 3D Part Meshes
  activeParts.forEach(part => {
    const [ox, oy, oz] = part.origin;
    const [sx, sy, sz] = part.size;

    const centerX = -(ox + sx / 2 - centerOffsetX);
    const centerY = oz + sz / 2 - floorOffsetY;
    const centerZ = oy + sy / 2 - centerOffsetZ;

    const dimWidth = sx;
    const dimHeight = sz;
    const dimDepth = sy;

    let geometry: THREE.BufferGeometry;

    if (part.shape === 'cylinder') {
      const hasRotation = Boolean(part.rotate);
      const taper = part.taper ?? 1.0;

      // Smart Cylinder Axis Detection:
      // 1. Horizontal cylinder along Y depth (e.g. front-to-back dowel [0.375, 2.5, 0.375])
      if (!hasRotation && sy > sx * 1.35 && sy > sz * 1.35 && Math.abs(sx - sz) <= Math.max(sx, sz) * 0.4) {
        const radius = Math.min(sx, sz) / 2;
        geometry = new THREE.CylinderGeometry(radius, radius, sy, 32);
        geometry.rotateX(Math.PI / 2);
      }
      // 2. Horizontal cylinder along X width (e.g. horizontal dowel rod or bar [18, 0.5, 0.5])
      else if (!hasRotation && sx > sy * 1.35 && sx > sz * 1.35 && Math.abs(sy - sz) <= Math.max(sy, sz) * 0.4) {
        const radius = Math.min(sy, sz) / 2;
        geometry = new THREE.CylinderGeometry(radius, radius, sx, 32);
        geometry.rotateZ(Math.PI / 2);
      }
      // 3. Standard vertical cylinder (round tabletop, turned leg, vertical post)
      else {
        const radius = Math.min(sx, sy) / 2;
        const isOgee = part.edgeProfile === 'ogee';
        const rawChamfer = typeof part.chamfer === 'number' ? part.chamfer : Array.isArray(part.chamfer) ? part.chamfer[0] : 0;
        if ((rawChamfer > 0.001 || isOgee) && !part.taper) {
          const edge = part.chamferEdge || 'top';
          const halfH = dimHeight / 2;
          const pts: THREE.Vector2[] = [new THREE.Vector2(0, -halfH)];
          if (isOgee) {
            const cVal = rawChamfer > 0.001 ? rawChamfer : 0.45;
            const hMax = edge === 'both'
              ? Math.min(dimHeight * 0.42, Math.max(0.28, cVal * 0.72))
              : Math.min(dimHeight * 0.68, Math.max(0.32, cVal * 0.92));
            const sMax = Math.min(radius * 0.45, Math.max(0.42, cVal * 1.15));
            const samples = buildOgeeCurveSamples(hMax, sMax);
            if (edge === 'bottom' || edge === 'both') {
              for (let i = samples.length - 1; i >= 0; i--) {
                const [ins, dyOff] = samples[i];
                pts.push(new THREE.Vector2(radius - ins, -halfH + hMax - dyOff));
              }
            } else {
              pts.push(new THREE.Vector2(radius, -halfH));
            }
            if (edge === 'top' || edge === 'both') {
              for (let i = 0; i < samples.length; i++) {
                const [ins, dyOff] = samples[i];
                pts.push(new THREE.Vector2(radius - ins, halfH - hMax + dyOff));
              }
            } else {
              pts.push(new THREE.Vector2(radius, halfH));
            }
          } else {
            const maxVert = edge === 'both' ? dimHeight * 0.45 : dimHeight * 0.85;
            const c = Math.max(0.02, Math.min(rawChamfer, radius * 0.45, maxVert));
            if (edge === 'bottom' || edge === 'both') {
              pts.push(new THREE.Vector2(radius - c, -halfH));
              pts.push(new THREE.Vector2(radius, -halfH + c));
            } else {
              pts.push(new THREE.Vector2(radius, -halfH));
            }
            if (edge === 'top' || edge === 'both') {
              pts.push(new THREE.Vector2(radius, halfH - c));
              pts.push(new THREE.Vector2(radius - c, halfH));
            } else {
              pts.push(new THREE.Vector2(radius, halfH));
            }
          }
          pts.push(new THREE.Vector2(0, halfH));
          geometry = new THREE.LatheGeometry(pts, 48);
        } else {
          const isVerticalLeg = sz > sx * 1.5;
          const taperCfg = resolveTaperConfig(part.taper, Math.min(sx, sy), part.taperEnd);
          const radiusTop = isVerticalLeg
            ? (taperCfg.hasTaper && taperCfg.end === 'top' ? radius * taperCfg.ratio : radius)
            : radius * taper;
          const radiusBottom = isVerticalLeg
            ? (taperCfg.hasTaper && taperCfg.end === 'bottom' ? radius * taperCfg.ratio : radius)
            : radius;
          geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, dimHeight, 36);
        }
      }
      applyWoodUVs(geometry);
    } else if (part.shape === 'sphere') {
      geometry = new THREE.SphereGeometry(0.5, 28, 20);
      geometry.scale(dimWidth, dimHeight, dimDepth);
      applyWoodUVs(geometry);
    } else if (part._halfLapCuts && part._halfLapCuts.length > 0) {
      geometry = createHalfLapGeometry(part, dimWidth, dimHeight, dimDepth);
    } else if (part._tenonJoints && part._tenonJoints.length > 0 && part.shape !== 'profile') {
      geometry = createTenonGeometry(part, sx, sy, sz);
    } else if (part._mortisePockets && part._mortisePockets.length > 0) {
      geometry = createMortiseGeometry(part, sx, sy, sz);
    } else if (part.shape === 'profile' || part.segments) {
      const extrudeDepth = part.extrudeAxis === 'x' ? sx : part.extrudeAxis === 'y' ? sy : sz;
      geometry = createProfileOrSegmentsGeometry(part, extrudeDepth);
    } else if (
      part._customPolygon ||
      part.shape === 'rounded' ||
      part.shape === 'gable' ||
      part.shape === 'arch' ||
      (part.cornerRadius !== undefined && part.cornerRadius > 0) ||
      (Array.isArray(part.holes) && part.holes.length > 0)
    ) {
      const inferredEave = maxSideWallTopZ !== undefined ? maxSideWallTopZ - oz : undefined;
      geometry = createBoardWithFeaturesGeometry(part, inferredEave);
    } else if (
      part.joinery === 'dovetail_tails' ||
      part.joinery === 'dovetail_pins' ||
      part.joinery === 'box_tails' ||
      part.joinery === 'box_pins'
    ) {
      geometry = createDovetailBoardGeometry(
        dimWidth,
        dimHeight,
        dimDepth,
        part.joinery,
        part.joineryDepth ?? 0.5,
        part._dovetailPinEnd ?? 'back',
        part._dovetailFrontDepth,
        part._dovetailBackDepth
      );
    } else if (part.shape === 'chamfer' && isAsymmetricPlanChamfer(part.chamfer)) {
      geometry = createChamferGeometry(sx, sy, sz, part.chamfer);
    } else if (part.shape === 'chamfer' || part.shape === 'ogee' || part.edgeProfile === 'ogee') {
      const profileKind = part.shape === 'ogee' || part.edgeProfile === 'ogee' ? 'ogee' : 'chamfer';
      geometry = createPerimeterChamferBoxGeometry(dimWidth, dimHeight, dimDepth, part.chamfer, part.taper, part.chamferEdge, part.taperEnd, profileKind);
    } else {
      geometry = createWoodBoxGeometry(dimWidth, dimHeight, dimDepth, part.taper, part.taperEnd, part.taperLength, part.taperFaces);
    }

    // Mirror X-asymmetric geometry so spec x=0 (left edge) maps to viewer-left (+X from -Z camera)
    const needsXMirror =
      Boolean(part._halfLapCuts && part._halfLapCuts.length > 0) ||
      Boolean(part._tenonJoints && part._tenonJoints.length > 0) ||
      Boolean(part._mortisePockets && part._mortisePockets.length > 0) ||
      part.shape === 'profile' ||
      Boolean(part.segments) ||
      Boolean(part._customPolygon) ||
      (Array.isArray(part.holes) && part.holes.length > 0) ||
      (part.shape === 'chamfer' && isAsymmetricPlanChamfer(part.chamfer));
    if (needsXMirror) {
      geometry = geometry.clone();
      geometry.scale(-1, 1, 1);
      flipWindingOrder(geometry);
      geometry.computeVertexNormals();
    }

    // Process rotations around pivot
    const rotations: RotationTransform[] = [];
    if (part.rotate) {
      const rotList = Array.isArray(part.rotate) ? part.rotate : [part.rotate];
      rotList.forEach(r => {
        const pX = -(r.pivot[0] - centerOffsetX);
        const pY = r.pivot[2] - floorOffsetY;
        const pZ = r.pivot[1] - centerOffsetZ;

        let threeAxis: 'x' | 'y' | 'z' = 'y';
        let angleRad = -(r.deg * Math.PI) / 180;

        if (r.axis === 'z') {
          threeAxis = 'y';
          angleRad = (r.deg * Math.PI) / 180;
        } else if (r.axis === 'x') {
          threeAxis = 'x';
        } else if (r.axis === 'y') {
          threeAxis = 'z';
          angleRad = (r.deg * Math.PI) / 180;
        }

        rotations.push({
          axis: threeAxis,
          angleRad,
          pivot: [pX, pY, pZ]
        });
      });
    }

    // Material & Hardware properties
    const matDef = part.material ? materialsMap.get(part.material) : undefined;
    const isGlazing =
      part.role === 'glazing' ||
      /\b(glass|acrylic|plexiglass|glazing)\b/i.test(part.material || '');
    const isHardware = part.kind === 'hardware' || matDef?.kind === 'hardware' || isGlazing;
    let hardwareColor: string | undefined;
    let opacity = 1.0;
    let transparent = false;
    let metalness = 0.05;
    let roughness = 0.55;

    if (isHardware) {
      if (isGlazing) {
        transparent = true;
        opacity = 0.38;
        roughness = 0.08;
        metalness = 0.12;
        if (matDef?.color) {
          const [r, g, b] = matDef.color;
          hardwareColor = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
        } else {
          hardwareColor = '#bfe3f0';
        }
      } else if (matDef?.color) {
        const [r, g, b] = matDef.color;
        hardwareColor = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
        metalness = 0.75;
        roughness = 0.3;
      } else {
        const matName = (matDef?.name || part.material || '').toLowerCase();
        if (matName.includes('brass')) {
          metalness = 0.85;
          roughness = 0.25;
          hardwareColor = '#d4af37';
        } else if (matName.includes('bronze') || matName.includes('copper')) {
          metalness = 0.82;
          roughness = 0.3;
          hardwareColor = matName.includes('copper') ? '#b87333' : '#7c5836';
        } else if (matName.includes('iron') || matName.includes('black')) {
          metalness = 0.7;
          roughness = 0.45;
          hardwareColor = '#2b2b2b';
        } else if (matName.includes('nickel') || matName.includes('steel') || matName.includes('chrome') || matName.includes('silver')) {
          metalness = 0.88;
          roughness = 0.22;
          hardwareColor = '#c4c9ce';
        }
      }
    }

    // Follow the model's material classification: sheet/plywood only when explicitly marked in the spec and <= 3/4" thick
    const minPartThickness = Math.min(part.size[0], part.size[1], part.size[2]);
    const isExplicitPlywood = part.kind === 'sheet' ||
                              (part.material && part.material.toLowerCase().includes('plywood')) || 
                              (part.role && part.role.toLowerCase().includes('plywood'));
    const isNonWood = isHardware || isGlazing || part.material === 'brass';
    const isPlywood = !isNonWood && Boolean(isExplicitPlywood) && minPartThickness <= 0.7501;

    // Precompute / cache edge outline geometry
    let edgesGeometry: THREE.BufferGeometry | undefined;
    if ((!isHardware || isGlazing) && part.shape !== 'sphere') {
      const isOgee = part.shape === 'ogee' || part.edgeProfile === 'ogee';
      const isDovetail =
        part.joinery === 'dovetail_tails' ||
        part.joinery === 'dovetail_pins' ||
        part.joinery === 'box_tails' ||
        part.joinery === 'box_pins';
      const isHalfLap = Boolean(part._halfLapCuts && part._halfLapCuts.length > 0);
      const isMortiseTenon =
        Boolean(part._tenonJoints && part._tenonJoints.length > 0) ||
        Boolean(part._mortisePockets && part._mortisePockets.length > 0);
      const isChamfered = part.shape === 'chamfer' || (part.shape === 'cylinder' && Boolean(part.chamfer)) || isOgee;
      const hasCustomFeatures =
        isHalfLap ||
        isMortiseTenon ||
        Boolean(part._customPolygon) ||
        isChamfered ||
        isDovetail ||
        part.shape === 'rounded' ||
        part.shape === 'gable' ||
        part.shape === 'arch' ||
        (part.cornerRadius !== undefined && part.cornerRadius > 0) ||
        (part.holes && part.holes.length > 0) ||
        part.taper !== undefined;
      const edgeKey = (!part.shape || part.shape === 'box') && !hasCustomFeatures
        ? `box_${dimWidth.toFixed(2)}_${dimHeight.toFixed(2)}_${dimDepth.toFixed(2)}`
        : `custom_${part.id}_${geometry.id}`;
      if (edgesGeometryCache.has(edgeKey)) {
        edgesGeometry = edgesGeometryCache.get(edgeKey)!;
      } else {
        if (isDovetail || isHalfLap || isMortiseTenon) {
          const cloned = geometry.clone();
          if (isHalfLap || isMortiseTenon) {
            cloned.deleteAttribute('normal');
            cloned.deleteAttribute('uv');
          }
          const welded = mergeVertices(cloned, 1e-4);
          edgesGeometry = new THREE.EdgesGeometry(welded, 25);
          welded.dispose();
        } else {
          edgesGeometry = new THREE.EdgesGeometry(geometry, isOgee ? 22 : isChamfered ? 12 : 25);
        }
        edgesGeometryCache.set(edgeKey, edgesGeometry);
      }
    }

    const cleanName = part.name
      ? part.name.trim()
      : part.id
          .replace(/_/g, ' ')
          .replace(/\b\w/g, c => c.toUpperCase());

    parts.push({
      id: part.id,
      name: cleanName,
      subassembly: part.subassembly,
      role: part.role || 'wood',
      position: [centerX, centerY, centerZ],
      dimensions: [dimWidth, dimHeight, dimDepth],
      geometry,
      edgesGeometry,
      rotations,
      isHardware,
      hardwareColor,
      materialName: part.material,
      opacity,
      transparent,
      metalness,
      roughness,
      species: part.species || primarySpecies,
      hasCustomSpecies: Boolean(part.species),
      isPlywood
    });
  });

  // 3. Compute true assembled world-space bounding box taking all rotations into account
  const tempRoot = new THREE.Group();

  parts.forEach(part => {
    const mesh = new THREE.Mesh(part.geometry);
    const partGroup = new THREE.Group();
    partGroup.position.set(part.position[0], part.position[1], part.position[2]);
    partGroup.add(mesh);

    let node: THREE.Object3D = partGroup;

    if (part.rotations && part.rotations.length > 0) {
      for (let i = 0; i < part.rotations.length; i++) {
        const r = part.rotations[i];
        const rotEuler = new THREE.Euler(
          r.axis === 'x' ? r.angleRad : 0,
          r.axis === 'y' ? r.angleRad : 0,
          r.axis === 'z' ? r.angleRad : 0
        );

        const gPivot = new THREE.Group();
        gPivot.position.set(r.pivot[0], r.pivot[1], r.pivot[2]);

        const gRot = new THREE.Group();
        gRot.rotation.copy(rotEuler);

        const gUnpivot = new THREE.Group();
        gUnpivot.position.set(-r.pivot[0], -r.pivot[1], -r.pivot[2]);

        gUnpivot.add(node);
        gRot.add(gUnpivot);
        gPivot.add(gRot);
        node = gPivot;
      }
    }

    tempRoot.add(node);
  });

  tempRoot.updateMatrixWorld(true);
  const worldBox = new THREE.Box3().setFromObject(tempRoot);

  if (!worldBox.isEmpty()) {
    const trueMinY = worldBox.min.y;
    const trueMaxY = worldBox.max.y;
    const trueCenterX = (worldBox.min.x + worldBox.max.x) / 2;
    const trueCenterZ = (worldBox.min.z + worldBox.max.z) / 2;

    parts.forEach(p => {
      p.position[0] -= trueCenterX;
      p.position[1] -= trueMinY;
      p.position[2] -= trueCenterZ;

      p.rotations.forEach(r => {
        r.pivot[0] -= trueCenterX;
        r.pivot[1] -= trueMinY;
        r.pivot[2] -= trueCenterZ;
      });
    });

    const trueW = worldBox.max.x - worldBox.min.x;
    const trueH = trueMaxY - trueMinY;
    const trueD = worldBox.max.z - worldBox.min.z;

    return {
      parts,
      bounds: {
        width: trueW,
        height: trueH,
        depth: trueD,
        centerY: trueH / 2
      }
    };
  }

  return {
    parts,
    bounds: {
      width: totalWidth,
      height: totalHeight,
      depth: totalDepth,
      centerY: totalHeight / 2
    }
  };
}
