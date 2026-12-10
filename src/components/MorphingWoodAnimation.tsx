import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WoodSpecies } from '../types/woodSpecies';
import { createWoodTexture } from '../engine/materials';

interface MorphingWoodAnimationProps {
  species?: WoodSpecies;
}

/** Smooth cubic ease-in-out on [0, 1]. */
function easeInOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Maps UVs on a box/extruded board so wood grain (V) runs horizontally along `grainAxis` ('x' or 'z').
 */
function applyHorizontalGrainUVs(geom: THREE.BufferGeometry, grainAxis: 'x' | 'z') {
  geom.computeBoundingBox();
  const bbox = geom.boundingBox;
  if (!bbox) return;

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

    let u = 0;
    let v = 0;
    if (grainAxis === 'x') {
      v = (x - bbox.min.x) / scaleAlong;
      u = ny >= nz ? (z - bbox.min.z) / scaleAcross : (y - bbox.min.y) / scaleAcross;
    } else {
      v = (z - bbox.min.z) / scaleAlong;
      u = ny >= nx ? (x - bbox.min.x) / scaleAcross : (y - bbox.min.y) / scaleAcross;
    }
    uvArray[i * 2] = u;
    uvArray[i * 2 + 1] = v;
  }

  geom.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
  geom.attributes.uv.needsUpdate = true;
}

/**
 * Merges multiple sub-geometries into a single board mesh and generates clean outer edges
 * with coplanar internal seams welded away.
 */
function mergeBoardParts(parts: THREE.BufferGeometry[], grainAxis: 'x' | 'z'): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(nonIndexed, false);
  nonIndexed.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  applyHorizontalGrainUVs(merged, grainAxis);
  return merged;
}

function createCleanEdges(geom: THREE.BufferGeometry): THREE.EdgesGeometry {
  const welded = mergeVertices(geom.clone(), 1e-4);
  const edges = new THREE.EdgesGeometry(welded, 28);
  welded.dispose();
  return edges;
}

/**
 * Extrudes a 2D (z, y) shape along +X (width = thickness).
 * After rotateY(PI/2), shape(sx, sy) maps to world (0, sy, -sx), so pass sx = -z, sy = y.
 */
function extrudeZYShape(shape: THREE.Shape, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a 4-walled dovetailed ring (left/right tail walls + front/back pin walls)
 * with horizontal wood grain wrapping all 4 sides and welded coplanar seams.
 */
function createDovetailedRingGeometries(
  W: number,
  D: number,
  H: number,
  T: number,
  tailBands: [number, number][]
): THREE.BufferGeometry[] {
  const flare = T / 6; // 1:6 hardwood dovetail slope
  const halfD = D / 2;
  const innerZ = halfD - T;

  // 1. Tail Walls (Left & Right, grain along Z)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-innerZ, 0);

  for (const [yBot, yTop] of tailBands) {
    tailShape.lineTo(-innerZ, yBot + flare);
    tailShape.lineTo(-halfD, yBot - flare);
    tailShape.lineTo(-halfD, yTop + flare);
    tailShape.lineTo(-innerZ, yTop - flare);
  }
  tailShape.lineTo(-innerZ, H);
  tailShape.lineTo(innerZ, H);

  for (let i = tailBands.length - 1; i >= 0; i--) {
    const [yBot, yTop] = tailBands[i];
    tailShape.lineTo(innerZ, yTop - flare);
    tailShape.lineTo(halfD, yTop + flare);
    tailShape.lineTo(halfD, yBot - flare);
    tailShape.lineTo(innerZ, yBot + flare);
  }
  tailShape.lineTo(innerZ, 0);
  tailShape.closePath();

  const leftWallGeo = extrudeZYShape(tailShape, T);
  leftWallGeo.translate(-W / 2, 0, 0);
  applyHorizontalGrainUVs(leftWallGeo, 'z');

  const rightWallGeo = extrudeZYShape(tailShape, T);
  rightWallGeo.translate(W / 2 - T, 0, 0);
  applyHorizontalGrainUVs(rightWallGeo, 'z');

  // 2. Pin Walls (Front & Back merged as single seamless boards, grain along X)
  const pinIntervals: [number, number, number, number][] = [];
  pinIntervals.push([0, 0, tailBands[0][0] - flare, tailBands[0][0] + flare]);
  for (let i = 0; i < tailBands.length - 1; i++) {
    pinIntervals.push([
      tailBands[i][1] - flare,
      tailBands[i][1] + flare,
      tailBands[i + 1][0] - flare,
      tailBands[i + 1][0] + flare,
    ]);
  }
  const last = tailBands[tailBands.length - 1];
  pinIntervals.push([last[1] - flare, last[1] + flare, H, H]);

  const makeCornerPins = (zShoulder: number, zTip: number, xPos: number) =>
    pinIntervals.map(([yBS, yBT, yTT, yTS]) => {
      const s = new THREE.Shape();
      s.moveTo(-zShoulder, yBS);
      s.lineTo(-zTip, yBT);
      s.lineTo(-zTip, yTT);
      s.lineTo(-zShoulder, yTS);
      s.closePath();
      const g = extrudeZYShape(s, T);
      g.translate(xPos, 0, 0);
      return g;
    });

  const frontCenter = new THREE.BoxGeometry(W - 2 * T, H, T);
  frontCenter.translate(0, H / 2, halfD - T / 2);
  const frontBoard = mergeBoardParts(
    [
      frontCenter,
      ...makeCornerPins(innerZ, halfD, -W / 2),
      ...makeCornerPins(innerZ, halfD, W / 2 - T),
    ],
    'x'
  );

  const backCenter = new THREE.BoxGeometry(W - 2 * T, H, T);
  backCenter.translate(0, H / 2, -halfD + T / 2);
  const backBoard = mergeBoardParts(
    [
      backCenter,
      ...makeCornerPins(-innerZ, -halfD, -W / 2),
      ...makeCornerPins(-innerZ, -halfD, W / 2 - T),
    ],
    'x'
  );

  return [leftWallGeo, rightWallGeo, frontBoard, backBoard];
}

/**
 * Builds a single-species white oak sawn-lid dovetailed keepsake box:
 * - Lower body (2 dovetails per corner + recessed bottom panel)
 * - Upper lid cut from the same sides (1 centered dovetail per corner + recessed top panel)
 */
function createSawnLidDovetailedBoxGeometries() {
  const W = 9.2;
  const D = 6.4;
  const T = 0.54;
  const HBody = 3.35;
  const HLid = 1.25;

  // Lower body: 2 tails + 3 pins
  const bodyGeos = createDovetailedRingGeometries(W, D, HBody, T, [
    [0.48, 1.38],
    [1.97, 2.87],
  ]);

  const bottomGeo = new THREE.BoxGeometry(W - 2 * T, 0.36, D - 2 * T);
  bottomGeo.translate(0, 0.28, 0);
  applyHorizontalGrainUVs(bottomGeo, 'x');
  bodyGeos.push(bottomGeo);

  // Upper lid: 1 centered dovetail + 2 half-pins, shifted so back edge sits at local z = 0 (hinge axis)
  const lidGeos = createDovetailedRingGeometries(W, D, HLid, T, [[0.30, 0.95]]);

  const topPanelGeo = new THREE.BoxGeometry(W - 2 * T, 0.34, D - 2 * T);
  topPanelGeo.translate(0, HLid - 0.17 - 0.14, 0);
  applyHorizontalGrainUVs(topPanelGeo, 'x');
  lidGeos.push(topPanelGeo);

  lidGeos.forEach((g) => g.translate(0, 0, D / 2));

  return { W, D, HBody, bodyGeos, lidGeos };
}

/**
 * Spinning white oak sawn-lid dovetailed keepsake box whose upper dovetailed lid
 * smoothly opens and closes while Gemini generates a woodworking model.
 */
export const MorphingWoodAnimation: React.FC<MorphingWoodAnimationProps> = () => {
  const orbitRef = useRef<THREE.Group>(null);
  const lidPivotRef = useRef<THREE.Group>(null);

  const oakTex = useMemo(() => createWoodTexture('white_oak'), []);

  useEffect(() => {
    return () => {
      oakTex.diffuse.dispose();
      oakTex.bump.dispose();
      oakTex.roughness.dispose();
      oakTex.plywoodDiffuse.dispose();
      oakTex.plywoodBump.dispose();
      oakTex.plywoodRoughness.dispose();
    };
  }, [oakTex]);

  const { W, D, HBody, bodyGeos, lidGeos, bodyEdges, lidEdges } = useMemo(() => {
    const geom = createSawnLidDovetailedBoxGeometries();
    const bodyEdges = geom.bodyGeos.map((g) => createCleanEdges(g));
    const lidEdges = geom.lidGeos.map((g) => createCleanEdges(g));
    return { ...geom, bodyEdges, lidEdges };
  }, []);

  useEffect(() => {
    return () => {
      bodyGeos.forEach((g) => g.dispose());
      bodyEdges.forEach((e) => e.dispose());
      lidGeos.forEach((g) => g.dispose());
      lidEdges.forEach((e) => e.dispose());
    };
  }, [bodyGeos, bodyEdges, lidGeos, lidEdges]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (orbitRef.current) {
      orbitRef.current.rotation.y = 0.55 + t * 0.58;
    }
    if (lidPivotRef.current) {
      // 4.8s cycle: closed pause -> smooth open -> hold open -> smooth close
      const phase = (t % 4.8) / 4.8;
      let openAmount = 0;
      if (phase < 0.12) {
        openAmount = 0;
      } else if (phase < 0.42) {
        openAmount = easeInOutCubic((phase - 0.12) / 0.30);
      } else if (phase < 0.65) {
        openAmount = 1;
      } else if (phase < 0.92) {
        openAmount = 1 - easeInOutCubic((phase - 0.65) / 0.27);
      } else {
        openAmount = 0;
      }
      lidPivotRef.current.rotation.x = -openAmount * 0.85;
    }
  });

  return (
    <>
      <group ref={orbitRef} position={[0, 2.2, 0]}>
        {/* Lower Box Body */}
        {bodyGeos.map((geo, idx) => (
          <mesh key={`body-${idx}`} geometry={geo} castShadow receiveShadow>
            <meshStandardMaterial
              map={oakTex.diffuse}
              bumpMap={oakTex.bump}
              bumpScale={0.0028}
              roughnessMap={oakTex.roughness}
              roughness={0.62}
              metalness={0.02}
            />
            <lineSegments geometry={bodyEdges[idx]}>
              <lineBasicMaterial color="#262320" opacity={0.22} transparent />
            </lineSegments>
          </mesh>
        ))}

        {/* Brass Barrel Hinges along the Back Saw Line */}
        {[-W * 0.28, W * 0.28].map((hx, idx) => (
          <mesh key={`hinge-${idx}`} position={[hx, HBody, -D / 2]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 0.68, 12]} />
            <meshStandardMaterial color="#cfa94c" metalness={0.85} roughness={0.25} />
          </mesh>
        ))}

        {/* Integrated Sawn-Lid Upper Section (pivots along back edge [0, HBody, -D/2]) */}
        <group ref={lidPivotRef} position={[0, HBody, -D / 2]}>
          {lidGeos.map((geo, idx) => (
            <mesh key={`lid-${idx}`} geometry={geo} castShadow receiveShadow>
              <meshStandardMaterial
                map={oakTex.diffuse}
                bumpMap={oakTex.bump}
                bumpScale={0.0028}
                roughnessMap={oakTex.roughness}
                roughness={0.62}
                metalness={0.02}
              />
              <lineSegments geometry={lidEdges[idx]}>
                <lineBasicMaterial color="#262320" opacity={0.22} transparent />
              </lineSegments>
            </mesh>
          ))}
        </group>
      </group>

      <ContactShadows
        position={[0, 0.01, 0]}
        opacity={0.38}
        scale={22}
        blur={2.4}
        far={18}
        resolution={256}
        color="#2b2620"
      />
    </>
  );
};

/** Status badge overlay displayed while Gemini is generating a new woodworking model. */
export const CraftingStatusOverlay: React.FC<{ message?: string; prompt?: string }> = ({
  prompt
}) => {
  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex flex-col items-center justify-center p-6">
      <div className="bg-stone-900/90 border border-stone-700/80 backdrop-blur-md rounded-xl px-5 py-3.5 shadow-2xl max-w-sm flex items-center space-x-3 animate-fade-in pointer-events-auto">
        <div className="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
        <span className="font-serif text-sm font-medium text-stone-100 tracking-wide">
          {prompt ? `Crafting "${prompt}"...` : 'Crafting model...'}
        </span>
      </div>
    </div>
  );
};
