import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { WoodSpecies, getWoodSpecies } from '../types/woodSpecies';

interface MorphingWoodAnimationProps {
  species?: WoodSpecies;
}

/** Spinning 3D wood block placeholder shown during initial model generation. */
export const MorphingWoodAnimation: React.FC<MorphingWoodAnimationProps> = ({ species = 'white_oak' }) => {
  const boxRef = useRef<THREE.Mesh>(null);
  const color = getWoodSpecies(species).getLoaderColor();

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (boxRef.current) {
      boxRef.current.rotation.y = t * 1.1;
    }
  });

  return (
    <>
      <group position={[0, 5.5, 0]}>
        <RoundedBox
          ref={boxRef}
          args={[7, 7, 7]}
          radius={0.18}
          smoothness={4}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={color}
            roughness={0.55}
            metalness={0.02}
          />
        </RoundedBox>
      </group>

      <ContactShadows
        position={[0, 0.01, 0]}
        opacity={0.4}
        scale={20}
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
