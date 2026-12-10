import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Edges } from '@react-three/drei';
import { PartMeshDef } from '../engine/generator';
import { WoodSpecies } from '../types/furniture';
import { getWoodSpecies } from '../types/woodSpecies';
import { createWoodTexture } from '../engine/materials';

interface FurnitureMeshProps {
  parts: PartMeshDef[];
  explodeFactor: number;
  wireframe: boolean;
  selectedPartId: string | null;
  selectedPartIds?: string[];
  onSelectPart: (id: string | null, additive?: boolean) => void;
  primarySpecies: WoodSpecies;
  rotation?: number;
}

/** Renders a generated furniture spec's 3D meshes, edge outlines, and selection highlights. */
export const FurnitureMesh: React.FC<FurnitureMeshProps> = ({
  parts,
  wireframe,
  selectedPartId,
  selectedPartIds,
  onSelectPart,
  primarySpecies,
  rotation = 0,
}) => {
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
                onSelectPart(part.id, e.shiftKey);
              }}
            >
              {part.isHardware ? (
                <meshStandardMaterial
                  color={part.hardwareColor || '#d4af37'}
                  metalness={part.metalness ?? 0.8}
                  roughness={part.roughness ?? 0.25}
                  transparent={part.transparent ?? false}
                  opacity={part.opacity ?? 1.0}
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

            {/* Subtle chamfer edge outline for craftsman presentation */}
            {!part.isHardware && part.edgesGeometry && !isSelected && (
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

        return <React.Fragment key={part.id}>{node}</React.Fragment>;
      })}
    </group>
  );
};
