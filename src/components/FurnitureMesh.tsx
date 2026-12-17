import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Edges, Html } from '@react-three/drei';
import { DoorOpen } from 'lucide-react';
import { PartMeshDef } from '../engine/generator';
import { WoodSpecies } from '../types/furniture';
import { getWoodSpecies } from '../types/woodSpecies';
import { createWoodTexture } from '../engine/materials';
import { computePartArticulations, ArticulationTransform } from '../utils/articulation';
import { computeExplodeOffsets } from '../utils/explode';

interface FurnitureMeshProps {
  parts: PartMeshDef[];
  explodeFactor: number;
  wireframe: boolean;
  openGroupKeys?: string[];
  onToggleArticulatedGroups?: (groupKeys: string[]) => void;
  hideOverlays?: boolean;
  selectedPartId: string | null;
  selectedPartIds?: string[];
  onSelectPart: (id: string | null, additive?: boolean) => void;
  primarySpecies: WoodSpecies;
  rotation?: number;
}

/** Renders a generated furniture spec's 3D meshes, edge outlines, and selection highlights. */
export const FurnitureMesh: React.FC<FurnitureMeshProps> = ({
  parts,
  explodeFactor = 0,
  wireframe,
  openGroupKeys = [],
  onToggleArticulatedGroups,
  hideOverlays = false,
  selectedPartId,
  selectedPartIds,
  onSelectPart,
  primarySpecies,
  rotation = 0,
}) => {
  const articulations = useMemo(() => computePartArticulations(parts), [parts]);
  const explodeOffsets = useMemo(() => computeExplodeOffsets(parts), [parts]);
  const openSet = useMemo(() => new Set(openGroupKeys), [openGroupKeys]);
  const progressByGroupRef = useRef<Map<string, number>>(new Map());
  const articulatedRefs = useRef<Map<string, { group: THREE.Group; spec: ArticulationTransform }>>(new Map());
  const explodeProgressRef = useRef(explodeFactor);
  const explodeRefs = useRef<Map<string, { group: THREE.Group; offset: [number, number, number] }>>(new Map());
  const renderedHtmlGroups = new Set<string>();

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    const prevExplode = explodeProgressRef.current;
    if (prevExplode !== explodeFactor) {
      let nextExplode = THREE.MathUtils.damp(prevExplode, explodeFactor, 8, dt);
      if (Math.abs(nextExplode - explodeFactor) < 0.0008) nextExplode = explodeFactor;
      explodeProgressRef.current = nextExplode;
      explodeRefs.current.forEach(({ group, offset }) => {
        group.position.set(
          offset[0] * nextExplode,
          offset[1] * nextExplode,
          offset[2] * nextExplode
        );
      });
    }

    let anyChanged = false;
    articulatedRefs.current.forEach(({ spec }) => {
      const target = openSet.has(spec.groupKey) ? 1 : 0;
      const prev = progressByGroupRef.current.get(spec.groupKey) ?? 0;
      if (prev === target) return;
      let next = THREE.MathUtils.damp(prev, target, 8, dt);
      if (Math.abs(next - target) < 0.0008) next = target;
      progressByGroupRef.current.set(spec.groupKey, next);
      anyChanged = true;
    });

    if (!anyChanged) return;
    articulatedRefs.current.forEach(({ group, spec }) => {
      const p = progressByGroupRef.current.get(spec.groupKey) ?? 0;
      if (spec.kind === 'drawer') {
        group.position.set(0, 0, spec.slideZ * p);
      } else if (spec.kind === 'door_sliding') {
        group.position.set(spec.slideX * p, 0, 0);
      } else if (spec.kind === 'door_hinged') {
        group.rotation.set(0, spec.swingRad * p, 0);
      } else if (spec.kind === 'lid_hinged') {
        group.rotation.set(spec.swingRad * p, 0, 0);
      }
    });
  });
  // Memoize wood & paint texture maps for primarySpecies + any per-part species overrides
  const textureMap = useMemo(() => {
    const map = new Map<WoodSpecies, ReturnType<typeof createWoodTexture>>();
    const allSpecies = new Set<WoodSpecies>([primarySpecies]);
    for (const p of parts) {
      if (p.species) allSpecies.add(p.species);
    }
    for (const sp of allSpecies) {
      map.set(sp, createWoodTexture(sp));
    }
    return map;
  }, [primarySpecies, parts]);

  const activeSelectedSet = useMemo(() => {
    if (selectedPartIds && selectedPartIds.length > 0) return new Set(selectedPartIds);
    return selectedPartId ? new Set([selectedPartId]) : new Set<string>();
  }, [selectedPartId, selectedPartIds]);

  const rotRad = (rotation * Math.PI) / 180;

  return (
    <group rotation={[0, rotRad, 0]}>
      {parts.map((part) => {
        const isSelected = activeSelectedSet.has(part.id);
        const effectiveSpecies = part.species || primarySpecies;
        const speciesDef = getWoodSpecies(effectiveSpecies);
        const textureData = textureMap.get(effectiveSpecies) || textureMap.get(primarySpecies)!;
        const activeDiffuse = part.isPlywood ? textureData.plywoodDiffuse : textureData.diffuse;
        const activeBump = part.isPlywood ? textureData.plywoodBump : textureData.bump;
        const activeRoughness = part.isPlywood ? textureData.plywoodRoughness : textureData.roughness;
        const activeBumpScale = speciesDef.isPainted ? 0.0003 : (part.isPlywood ? 0.0012 : 0.0028);

        // The base mesh node
        let node = (
          <group position={part.position}>
            <mesh
              geometry={part.geometry}
              castShadow
              receiveShadow
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart(
                  part.id,
                  Boolean(e.shiftKey || e.ctrlKey || e.metaKey || e.nativeEvent?.ctrlKey || e.nativeEvent?.metaKey)
                );
              }}
            >
              {part.isHardware ? (
                <meshStandardMaterial
                  color={part.hardwareColor || '#d4af37'}
                  metalness={part.metalness ?? 0.8}
                  roughness={part.roughness ?? 0.25}
                  transparent={part.transparent ?? false}
                  opacity={part.opacity ?? 1.0}
                  depthWrite={!part.transparent}
                  wireframe={wireframe}
                  emissive={isSelected ? '#2563eb' : '#000000'}
                  emissiveIntensity={isSelected ? 0.35 : 0}
                />
              ) : (
                <meshStandardMaterial
                  map={activeDiffuse}
                  bumpMap={activeBump}
                  bumpScale={activeBumpScale}
                  roughnessMap={activeRoughness}
                  roughness={speciesDef.isPainted ? speciesDef.textureProfile.baseRoughness : (part.isPlywood ? 0.55 : 0.65)}
                  metalness={0.02}
                  wireframe={wireframe}
                  color={isSelected ? '#bfdbfe' : '#ffffff'}
                  emissive={isSelected ? '#1d4ed8' : '#000000'}
                  emissiveIntensity={isSelected ? 0.22 : 0}
                />
              )}
              {isSelected && (
                <Edges lineWidth={2.5} color="#1d4ed8" threshold={18} />
              )}
            </mesh>

            {/* Subtle edge outline for craftsman presentation */}
            {(!part.isHardware || part.transparent) && part.edgesGeometry && !isSelected && (
              <lineSegments geometry={part.edgesGeometry}>
                <lineBasicMaterial
                  color="#000000"
                  opacity={0.22}
                  transparent
                />
              </lineSegments>
            )}
          </group>
        );

        // Apply any pivot rotations specified in the furniture spec in sequential array order
        // (inner rotation is applied first, subsequent rotations are applied to the result)
        if (part.rotations && part.rotations.length > 0) {
          for (let i = 0; i < part.rotations.length; i++) {
            const r = part.rotations[i];
            const rotEuler = new THREE.Euler(
              r.axis === 'x' ? r.angleRad : 0,
              r.axis === 'y' ? r.angleRad : 0,
              r.axis === 'z' ? r.angleRad : 0
            );

            node = (
              <group key={`rot-${i}`} position={r.pivot}>
                <group rotation={rotEuler}>
                  <group position={[-r.pivot[0], -r.pivot[1], -r.pivot[2]]}>
                    {node}
                  </group>
                </group>
              </group>
            );
          }
        }

        const artSpec = articulations.get(part.id);
        if (artSpec) {
          const bindRef = (el: THREE.Group | null) => {
            if (el) {
              articulatedRefs.current.set(part.id, { group: el, spec: artSpec });
              const p = progressByGroupRef.current.get(artSpec.groupKey) ?? 0;
              if (artSpec.kind === 'drawer') el.position.set(0, 0, artSpec.slideZ * p);
              else if (artSpec.kind === 'door_sliding') el.position.set(artSpec.slideX * p, 0, 0);
              else if (artSpec.kind === 'door_hinged') el.rotation.set(0, artSpec.swingRad * p, 0);
              else if (artSpec.kind === 'lid_hinged') el.rotation.set(artSpec.swingRad * p, 0, 0);
            } else {
              articulatedRefs.current.delete(part.id);
            }
          };

          const showInlineToggle =
            !hideOverlays &&
            isSelected &&
            Boolean(onToggleArticulatedGroups) &&
            !renderedHtmlGroups.has(artSpec.groupKey);
          if (showInlineToggle) {
            renderedHtmlGroups.add(artSpec.groupKey);
          }
          const isGroupOpen = openSet.has(artSpec.groupKey);
          const inlineButton = showInlineToggle ? (
            <Html center position={artSpec.anchor} zIndexRange={[30, 0]}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleArticulatedGroups!([artSpec.groupKey]);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium shadow-md border backdrop-blur-md whitespace-nowrap transition-colors cursor-pointer ${
                  isGroupOpen
                    ? 'bg-stone-900/95 text-white border-stone-900'
                    : 'bg-white/95 hover:bg-stone-100 text-stone-900 border-stone-300'
                }`}
              >
                <DoorOpen className="w-3 h-3" />
                <span>{isGroupOpen ? 'Close' : 'Open'}</span>
              </button>
            </Html>
          ) : null;

          if (artSpec.kind === 'door_hinged') {
            node = (
              <group position={[artSpec.hingeX, 0, artSpec.hingeZ]}>
                <group ref={bindRef}>
                  <group position={[-artSpec.hingeX, 0, -artSpec.hingeZ]}>
                    {node}
                    {inlineButton}
                  </group>
                </group>
              </group>
            );
          } else if (artSpec.kind === 'lid_hinged') {
            node = (
              <group position={[0, artSpec.hingeY, artSpec.hingeZ]}>
                <group ref={bindRef}>
                  <group position={[0, -artSpec.hingeY, -artSpec.hingeZ]}>
                    {node}
                    {inlineButton}
                  </group>
                </group>
              </group>
            );
          } else {
            node = (
              <group ref={bindRef}>
                {node}
                {inlineButton}
              </group>
            );
          }
        }

        const offset = explodeOffsets.get(part.id) || [0, 0, 0];
        const bindExplodeRef = (el: THREE.Group | null) => {
          if (el) {
            explodeRefs.current.set(part.id, { group: el, offset });
            const ep = explodeProgressRef.current;
            el.position.set(offset[0] * ep, offset[1] * ep, offset[2] * ep);
          } else {
            explodeRefs.current.delete(part.id);
          }
        };

        return (
          <group key={part.id} ref={bindExplodeRef}>
            {node}
          </group>
        );
      })}
    </group>
  );
};
