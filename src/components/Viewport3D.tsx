import React, { useRef, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { generateFurnitureGeometry } from '../engine/generator';
import { FurnitureMesh } from './FurnitureMesh';
import { DimensionOverlay } from './DimensionOverlay';
import { MorphingWoodAnimation, CraftingStatusOverlay } from './MorphingWoodAnimation';
import { Box } from 'lucide-react';

interface Viewport3DProps {
  spec: FurnitureSpec;
  primarySpecies: WoodSpecies;
  wireframe: boolean;
  setWireframe: (wf: boolean) => void;
  selectedPartId: string | null;
  setSelectedPartId: (id: string | null) => void;
  hideOverlays?: boolean;
  showDimensions?: boolean;
  isCrafting?: boolean;
  isRefining?: boolean;
  craftingPrompt?: string;
  craftingMessage?: string;
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
}

/** Interactive Three.js 3D viewport with orbit controls, reflective floor, and dimension overlays. */
export const Viewport3D: React.FC<Viewport3DProps> = ({
  spec,
  primarySpecies,
  wireframe,
  selectedPartId,
  setSelectedPartId,
  hideOverlays = true,
  showDimensions = false,
  isCrafting = false,
  isRefining = false,
  craftingPrompt = '',
  craftingMessage = '',
  canvasRef,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const wasCraftingRef = useRef<boolean>(false);
  const lastFramedSpecRef = useRef<string | null>(null);
  
  // Memoize geometry generation so it only recalculates when spec or species changes
  const { parts, bounds } = useMemo(() => {
    return generateFurnitureGeometry(spec, primarySpecies);
  }, [spec, primarySpecies]);

  // Auto-frame camera on initial load, model switch, or when finishing initial crafting
  useEffect(() => {
    if (!controlsRef.current) return;
    const controls = controlsRef.current;

    if (isCrafting) {
      wasCraftingRef.current = true;
      controls.target.set(0, 5.5, 0);
      controls.object.position.set(18, 14, -20);
      controls.update();
      return;
    }

    const targetY = bounds.height / 2;
    const justFinishedCrafting = wasCraftingRef.current;
    wasCraftingRef.current = false;
    const isNewModel = lastFramedSpecRef.current !== spec.name;

    if (isNewModel || justFinishedCrafting) {
      lastFramedSpecRef.current = spec.name;
      controls.target.set(0, targetY, 0);

      // Fit the piece's projected bounds inside BOTH vertical and horizontal frustum (smart mobile/desktop framing)
      const cam = controls.object as THREE.PerspectiveCamera;
      const aspect = cam.aspect && isFinite(cam.aspect) ? cam.aspect : 1;
      const vFovRad = ((cam.fov || 42) * Math.PI) / 180;
      const tanHalfV = Math.tan(vFovRad / 2);
      const tanHalfH = tanHalfV * aspect;

      const projW = Math.max(12, Math.hypot(bounds.width, bounds.depth));
      const projH = Math.max(12, bounds.height + bounds.depth * 0.35);

      // Leave comfortable breathing room around the model and clear top/bottom UI bars
      const distV = (projH / 2) / tanHalfV * 1.55;
      const distH = (projW / 2) / tanHalfH * 1.35;
      const dist = Math.max(distV, distH, 24);

      if (spec.view) {
        const [azimuthDeg, elevationDeg] = spec.view;
        const phi = ((90 - elevationDeg) * Math.PI) / 180;
        const theta = (azimuthDeg * Math.PI) / 180;
        const camX = dist * Math.sin(phi) * Math.sin(theta);
        const camY = dist * Math.cos(phi) + targetY * 0.5;
        const camZ = dist * Math.sin(phi) * Math.cos(theta);
        controls.object.position.set(camX, Math.max(12, camY), camZ);
      } else {
        // Default isometric showcase angle facing the FRONT of the piece (unit direction * exact dist)
        const dir = new THREE.Vector3(0.75, 0.52, -0.85).normalize();
        controls.object.position.set(
          dir.x * dist,
          dir.y * dist + targetY * 0.45,
          dir.z * dist
        );
      }
      controls.update();
    } else {
      // During refinement, keep the user's current camera angle intact
      controls.target.set(0, targetY, 0);
      controls.update();
    }
  }, [isCrafting, spec.name, bounds.width, bounds.height, bounds.depth]);

  const selectedPart = parts.find(p => p.id === selectedPartId);

  return (
    <div 
      className="relative w-full h-full bg-[#f5f4ef] overflow-hidden"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 3D Canvas */}
      <Canvas
        shadows
        dpr={[1, 1.75]}
        gl={{
          powerPreference: 'high-performance',
          antialias: true,
          stencil: false,
          depth: true,
          preserveDrawingBuffer: true
        }}
        camera={{ position: [40, 32, -45], fov: 42 }}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onContextMenu={(e) => e.preventDefault()}
        onCreated={({ gl }) => {
          if (canvasRef) {
            canvasRef.current = gl.domElement;
          }
        }}
        onPointerMissed={() => setSelectedPartId(null)}
      >
        <color attach="background" args={['#f5f4ef']} />
        <fog attach="fog" args={['#f5f4ef', 180, 480]} />

        <ambientLight intensity={0.88} />
        <directionalLight
          position={[45, 70, -50]}
          intensity={1.3}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-far={250}
          shadow-camera-left={-60}
          shadow-camera-right={60}
          shadow-camera-top={60}
          shadow-camera-bottom={-60}
          shadow-bias={-0.0001}
        />
        <directionalLight position={[-30, 40, 40]} intensity={0.45} />
        <pointLight position={[0, -5, 0]} intensity={0.15} />

        {/* If Crafting: Show Morphing Wood Joinery Animation; Otherwise Show Furniture Model */}
        {isCrafting ? (
          <MorphingWoodAnimation species={primarySpecies} />
        ) : (
          <>
            {/* Dynamic Furniture Geometry */}
            <FurnitureMesh
              parts={parts}
              explodeFactor={0}
              wireframe={wireframe}
              selectedPartId={selectedPartId}
              onSelectPart={setSelectedPartId}
              primarySpecies={primarySpecies}
              rotation={spec.rotation}
            />

            {/* Overall Dimension Lines & Badges */}
            <DimensionOverlay
              bounds={bounds}
              units={spec.units}
              rotation={spec.rotation}
              visible={Boolean(showDimensions)}
            />

            {/* Soft Simulated Contact Shadow beneath the furniture (baked once per piece) */}
            <ContactShadows
              key={spec.name}
              frames={1}
              position={[0, 0.01, 0]}
              opacity={0.50}
              scale={Math.max(bounds.width, bounds.depth, 60) * 1.5}
              blur={2.0}
              far={30}
              resolution={512}
              color="#262320"
            />
          </>
        )}

        {/* Studio Gallery Floor with Subtle Furniture Reflection */}
        <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[500, 500]} />
          <MeshReflectorMaterial
            blur={[20, 20]}
            resolution={256}
            mixBlur={0.4}
            mixStrength={0.5}
            roughness={0.70}
            depthScale={1.0}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#ecebe6"
            metalness={0.04}
            mirror={0.20}
          />
        </mesh>

        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping={false}
          enablePan={true}
          screenSpacePanning={true}
          minDistance={8}
          maxDistance={300}
          maxPolarAngle={Math.PI / 2 + 0.02} // Ground limit
          target={isCrafting ? [0, 5, 0] : [0, bounds.height / 2, 0]}
        />
      </Canvas>

      {/* Crafting Status Overlay */}
      {isCrafting && (
        <CraftingStatusOverlay
          message={craftingMessage}
          prompt={craftingPrompt}
        />
      )}

      {/* Subtle Spinner Overlay over stationary model during refinement */}
      {!isCrafting && isRefining && (
        <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
          <div className="bg-stone-900/75 border border-stone-700/70 backdrop-blur-sm rounded-full p-2.5 shadow-lg flex items-center justify-center">
            <div className="w-5 h-5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
          </div>
        </div>
      )}

      {/* Selected Part Badge (if a part is clicked and not crafting) */}
      {!isCrafting && selectedPart && (
        <div className="absolute top-20 left-6 bg-white/95 backdrop-blur-md border border-stone-200/90 px-4 py-2.5 rounded-lg shadow-sm flex items-center space-x-3 text-xs z-10 animate-in fade-in slide-in-from-top-1 duration-150">
          <div>
            <div className="text-stone-900 font-serif font-semibold text-sm leading-tight">{selectedPart.name}</div>
            <div className="text-stone-500 font-mono text-[11px] mt-0.5">
              {selectedPart.dimensions[0].toFixed(2)}" × {selectedPart.dimensions[1].toFixed(2)}" × {selectedPart.dimensions[2].toFixed(2)}"
            </div>
          </div>
          <button
            onClick={() => setSelectedPartId(null)}
            className="text-stone-400 hover:text-stone-800 text-lg font-light ml-2 p-0.5 leading-none transition-colors cursor-pointer"
            title="Deselect Part"
          >
            ×
          </button>
        </div>
      )}

      {/* Navigation Controls Helper Hint */}
      <div className="absolute bottom-3 left-4 text-[11px] text-stone-400 pointer-events-none select-none flex items-center space-x-2 font-mono">
        <span><span className="text-stone-600 font-sans font-medium">Rotate:</span> Left-Click + Drag</span>
        <span>·</span>
        <span><span className="text-stone-600 font-sans font-medium">Pan:</span> Right-Click + Drag (or Shift + Drag)</span>
        <span>·</span>
        <span><span className="text-stone-600 font-sans font-medium">Zoom:</span> Scroll Wheel</span>
      </div>
    </div>
  );
};
