import React, { useRef, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { FurnitureSpec, WoodSpecies } from '../types/furniture';
import { getPrimaryWoodSpecies, getPrimaryPaintFinishes, getWoodSpecies } from '../types/woodSpecies';
import { generateFurnitureGeometry } from '../engine/generator';
import { formatDim } from '../engine/cutlist';
import { SharedCameraState } from '../utils/urlState';
import { FurnitureMesh } from './FurnitureMesh';
import { DimensionOverlay } from './DimensionOverlay';
import { RoomEnvironment } from './RoomEnvironment';
import { MorphingWoodAnimation, CraftingStatusOverlay } from './MorphingWoodAnimation';
import { Box, Trash2 } from 'lucide-react';

interface Viewport3DProps {
  spec: FurnitureSpec;
  primarySpecies: WoodSpecies;
  wireframe: boolean;
  setWireframe: (wf: boolean) => void;
  selectedPartId: string | null;
  setSelectedPartId: (id: string | null) => void;
  selectedPartIds?: string[];
  setSelectedPartIds?: (ids: string[]) => void;
  onApplyPartFinish?: (partIds: string[], finish: WoodSpecies | 'default') => void;
  onApplyPartStock?: (partIds: string[], stock: 'wood' | 'sheet') => void;
  onApplyHardwareMaterial?: (partIds: string[], material: string) => void;
  onDeleteSelected?: () => void;
  hideOverlays?: boolean;
  showDimensions?: boolean;
  isExploded?: boolean;
  showRoom?: boolean;
  openGroupKeys?: string[];
  onToggleArticulatedGroups?: (groupKeys: string[]) => void;
  isCrafting?: boolean;
  isRefining?: boolean;
  craftingPrompt?: string;
  craftingMessage?: string;
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  initialCamera?: SharedCameraState | null;
  cameraStateRef?: React.MutableRefObject<(() => SharedCameraState | null) | null>;
  onReady?: () => void;
}

/** Interactive Three.js 3D viewport with orbit controls, reflective floor, and dimension overlays. */
export const Viewport3D: React.FC<Viewport3DProps> = ({
  spec,
  primarySpecies,
  wireframe,
  selectedPartId,
  setSelectedPartId,
  selectedPartIds,
  setSelectedPartIds,
  onApplyPartFinish,
  onApplyPartStock,
  onApplyHardwareMaterial,
  onDeleteSelected,
  hideOverlays = true,
  showDimensions = false,
  isExploded = false,
  showRoom = false,
  openGroupKeys = [],
  onToggleArticulatedGroups,
  isCrafting = false,
  isRefining = false,
  craftingPrompt = '',
  craftingMessage = '',
  canvasRef,
  initialCamera = null,
  cameraStateRef,
  onReady,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const wasCraftingRef = useRef<boolean>(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const lastFramedSpecRef = useRef<string | null>(null);
  const appliedInitialCameraRef = useRef<SharedCameraState | null>(null);

  useEffect(() => {
    if (!cameraStateRef) return;
    cameraStateRef.current = () => {
      const c = controlsRef.current;
      if (!c) return null;
      return {
        position: [c.object.position.x, c.object.position.y, c.object.position.z],
        target: [c.target.x, c.target.y, c.target.z],
      };
    };
    return () => {
      cameraStateRef.current = null;
    };
  }, [cameraStateRef]);
  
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

    if (initialCamera && appliedInitialCameraRef.current !== initialCamera && !isCrafting) {
      appliedInitialCameraRef.current = initialCamera;
      lastFramedSpecRef.current = spec.name;
      controls.object.position.set(...initialCamera.position);
      controls.target.set(...initialCamera.target);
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
  }, [isCrafting, spec.name, bounds.width, bounds.height, bounds.depth, initialCamera]);

  const activeIds = useMemo(() => {
    if (selectedPartIds !== undefined) return selectedPartIds;
    return selectedPartId ? [selectedPartId] : [];
  }, [selectedPartIds, selectedPartId]);

  const selectedParts = useMemo(
    () => parts.filter(p => activeIds.includes(p.id)),
    [parts, activeIds]
  );

  const handleSelectPart = (id: string | null, shiftKey?: boolean) => {
    if (!id) {
      if (setSelectedPartIds) setSelectedPartIds([]);
      else setSelectedPartId(null);
      return;
    }
    if (setSelectedPartIds) {
      if (shiftKey || isMultiSelect) {
        const next = activeIds.includes(id)
          ? activeIds.filter(x => x !== id)
          : [...activeIds, id];
        setSelectedPartIds(next);
      } else {
        setSelectedPartIds(activeIds.length === 1 && activeIds[0] === id ? [] : [id]);
      }
    } else {
      setSelectedPartId(selectedPartId === id ? null : id);
    }
  };

  const woodSelectedParts = useMemo(
    () => selectedParts.filter(p => !p.isHardware),
    [selectedParts]
  );

  const metalHardwareSelectedParts = useMemo(
    () => selectedParts.filter(p => p.isHardware && !p.transparent),
    [selectedParts]
  );

  // Current shared finish value for the selected wood/paint parts dropdown
  const sharedFinishValue = useMemo(() => {
    if (woodSelectedParts.length === 0) return 'default';
    const first = woodSelectedParts[0].hasCustomSpecies ? woodSelectedParts[0].species : 'default';
    const allSame = woodSelectedParts.every(p => (p.hasCustomSpecies ? p.species : 'default') === first);
    return allSame ? first : '';
  }, [woodSelectedParts]);

  const sharedStockValue = useMemo(() => {
    if (woodSelectedParts.length === 0) return 'wood';
    const first: 'wood' | 'sheet' = woodSelectedParts[0].isPlywood ? 'sheet' : 'wood';
    const allSame = woodSelectedParts.every(p => (p.isPlywood ? 'sheet' : 'wood') === first);
    return allSame ? first : '';
  }, [woodSelectedParts]);

  const hasWideHardwoodPanel = useMemo(() => {
    return woodSelectedParts.some(p => {
      if (p.isPlywood) return false;
      const dims = [...p.dimensions].sort((a, b) => a - b);
      return dims[1] > 10.0;
    });
  }, [woodSelectedParts]);

  const canUsePlywood = useMemo(() => {
    if (woodSelectedParts.length === 0) return false;
    return woodSelectedParts.every(p => Math.min(...p.dimensions) <= 0.7501);
  }, [woodSelectedParts]);

  const normalizeMetalKey = (mat?: string): string => {
    const m = (mat || 'brass').toLowerCase();
    if (m.includes('bronze')) return 'bronze';
    if (m.includes('copper')) return 'copper';
    if (m.includes('iron') || m.includes('black')) return 'black iron';
    if (m.includes('nickel') || m.includes('steel') || m.includes('chrome') || m.includes('silver')) return 'nickel';
    return 'brass';
  };

  const sharedMetalValue = useMemo(() => {
    if (metalHardwareSelectedParts.length === 0) return 'brass';
    const first = normalizeMetalKey(metalHardwareSelectedParts[0].materialName);
    const allSame = metalHardwareSelectedParts.every(p => normalizeMetalKey(p.materialName) === first);
    return allSame ? first : '';
  }, [metalHardwareSelectedParts]);

  return (
    <div 
      className="relative w-full h-full bg-[#f5f4ef] overflow-hidden"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 3D Canvas */}
      <Canvas
        shadows="soft"
        dpr={[1, 1.75]}
        gl={{
          powerPreference: 'high-performance',
          antialias: true,
          stencil: false,
          depth: true,
          preserveDrawingBuffer: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: showRoom ? 1.02 : 1.0
        }}
        camera={{ position: initialCamera ? initialCamera.position : [40, 32, -45], fov: 42 }}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onContextMenu={(e) => e.preventDefault()}
        onCreated={({ gl }) => {
          if (canvasRef) {
            canvasRef.current = gl.domElement;
          }
          if (onReady) {
            requestAnimationFrame(() => onReady());
          }
        }}
        onPointerMissed={() => {
          if (setSelectedPartIds) setSelectedPartIds([]);
          else setSelectedPartId(null);
        }}
      >
        <color attach="background" args={[showRoom ? '#e8e5de' : '#f5f4ef']} />
        {!showRoom && <fog attach="fog" args={['#f5f4ef', 180, 480]} />}

        <ambientLight intensity={showRoom ? 0.48 : 0.88} />
        <directionalLight
          position={[45, 70, -50]}
          intensity={showRoom ? 0.65 : 1.3}
          castShadow={!showRoom}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-far={250}
          shadow-camera-left={-60}
          shadow-camera-right={60}
          shadow-camera-top={60}
          shadow-camera-bottom={-60}
          shadow-bias={-0.0001}
        />
        {!showRoom && <directionalLight position={[-30, 40, 40]} intensity={0.45} />}
        {!showRoom && <pointLight position={[0, -5, 0]} intensity={0.15} />}

        {/* If Crafting: Show Morphing Wood Joinery Animation; Otherwise Show Furniture Model */}
        {isCrafting ? (
          <MorphingWoodAnimation species={primarySpecies} />
        ) : (
          <>
            {/* Dynamic Furniture Geometry */}
            <FurnitureMesh
              parts={parts}
              explodeFactor={isExploded ? 1 : 0}
              wireframe={wireframe}
              openGroupKeys={openGroupKeys}
              onToggleArticulatedGroups={onToggleArticulatedGroups}
              hideOverlays={false}
              selectedPartId={selectedPartId}
              selectedPartIds={activeIds}
              onSelectPart={handleSelectPart}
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

        {/* Room Environment OR Studio Gallery Floor */}
        {showRoom ? (
          <RoomEnvironment bounds={bounds} roomWalls={spec.roomWalls} />
        ) : (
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
        )}

        <OrbitControls
          ref={(c) => {
            (controlsRef as React.MutableRefObject<OrbitControlsImpl | null>).current = c;
            if (c && initialCamera && appliedInitialCameraRef.current !== initialCamera && !isCrafting) {
              appliedInitialCameraRef.current = initialCamera;
              lastFramedSpecRef.current = spec.name;
              c.object.position.set(...initialCamera.position);
              c.target.set(...initialCamera.target);
              c.update();
            }
          }}
          makeDefault
          enableDamping={false}
          enablePan={true}
          screenSpacePanning={true}
          minDistance={8}
          maxDistance={300}
          maxPolarAngle={Math.PI - 0.05} // Allow orbiting below floor to inspect underneath
          target={isCrafting ? [0, 5, 0] : (initialCamera ? initialCamera.target : [0, bounds.height / 2, 0])}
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

      {/* Selected Part(s) Badge & Per-Part Finish Picker */}
      {!isCrafting && selectedParts.length > 0 && (
        <div className="absolute top-20 left-4 sm:left-6 bg-white/95 backdrop-blur-md border border-stone-200/90 px-3.5 py-2.5 rounded-xl shadow-md flex flex-col gap-2 text-xs z-20 max-w-xs animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {selectedParts.length === 1 ? (
                <>
                  <div className="text-stone-900 font-serif font-semibold text-sm leading-tight truncate">
                    {selectedParts[0].name}
                  </div>
                  <div className="text-stone-500 font-mono text-[11px] mt-0.5">
                    {formatDim(selectedParts[0].dimensions[0])}" × {formatDim(selectedParts[0].dimensions[1])}" × {formatDim(selectedParts[0].dimensions[2])}"
                  </div>
                </>
              ) : (
                <>
                  <div className="text-stone-900 font-serif font-semibold text-sm leading-tight">
                    {selectedParts.length} Parts Selected
                  </div>
                  <div className="text-stone-500 text-[11px] mt-0.5 truncate">
                    {selectedParts.slice(0, 3).map(p => p.name).join(', ')}
                    {selectedParts.length > 3 ? ` +${selectedParts.length - 3}` : ''}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              {onDeleteSelected && (
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  title="Delete selected (Del)"
                  className="p-1 rounded text-stone-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              {setSelectedPartIds && (
                <button
                  type="button"
                  onClick={() => setIsMultiSelect(v => !v)}
                  title="Toggle multi-select (or Ctrl/Shift + Click)"
                  className={`px-2 py-1 rounded text-[10px] font-sans font-medium uppercase tracking-[0.04em] border transition-colors cursor-pointer ${
                    isMultiSelect
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-100 hover:bg-stone-200 text-stone-600 border-stone-200'
                  }`}
                >
                  + Multi
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (setSelectedPartIds) setSelectedPartIds([]);
                  else setSelectedPartId(null);
                  setIsMultiSelect(false);
                }}
                className="text-stone-400 hover:text-stone-800 text-lg font-light px-1 leading-none transition-colors cursor-pointer"
                title="Deselect"
              >
                ×
              </button>
            </div>
          </div>

          {onApplyPartFinish && woodSelectedParts.length > 0 && (
            <div className="flex items-center gap-2 pt-1 border-t border-stone-200/70">
              <span className="text-[10px] font-sans font-medium uppercase tracking-[0.04em] text-stone-400 flex-shrink-0">
                Finish
              </span>
              <select
                aria-label="Selected Part Finish"
                value={sharedFinishValue}
                onChange={(e) => {
                  const val = e.target.value as WoodSpecies | 'default' | '';
                  if (val !== '') {
                    onApplyPartFinish(woodSelectedParts.map(p => p.id), val);
                  }
                }}
                className="flex-1 bg-stone-50 hover:bg-stone-100 text-stone-900 border border-stone-200 rounded-md text-xs font-medium px-2 py-1 cursor-pointer"
              >
                {sharedFinishValue === '' && <option value="" disabled>Mixed Finishes</option>}
                <option value="default">Match Piece ({getWoodSpecies(primarySpecies).getShortName()})</option>
                <optgroup label="Wood">
                  {getPrimaryWoodSpecies().map(s => (
                    <option key={s.id} value={s.id}>{s.getShortName()}</option>
                  ))}
                </optgroup>
                <optgroup label="Paint">
                  {getPrimaryPaintFinishes().map(p => (
                    <option key={p.id} value={p.id}>{p.getShortName()}</option>
                  ))}
                </optgroup>
              </select>
            </div>
          )}

          {woodSelectedParts.length > 0 && ((onApplyPartStock && canUsePlywood) || hasWideHardwoodPanel) && (
            <div className="space-y-1 pt-1 border-t border-stone-200/70">
              {onApplyPartStock && canUsePlywood && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-sans font-medium uppercase tracking-[0.04em] text-stone-400 flex-shrink-0">
                    Stock
                  </span>
                  <div
                    role="group"
                    aria-label="Selected Part Stock"
                    className="flex-1 grid grid-cols-2 gap-1 bg-stone-100 p-0.5 rounded-md border border-stone-200"
                  >
                    <button
                      type="button"
                      onClick={() => onApplyPartStock(woodSelectedParts.map(p => p.id), 'wood')}
                      aria-pressed={sharedStockValue === 'wood'}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        sharedStockValue === 'wood'
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Hardwood
                    </button>
                    <button
                      type="button"
                      onClick={() => onApplyPartStock(woodSelectedParts.map(p => p.id), 'sheet')}
                      aria-pressed={sharedStockValue === 'sheet'}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        sharedStockValue === 'sheet'
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Plywood
                    </button>
                  </div>
                </div>
              )}
              {hasWideHardwoodPanel && (
                <p className="text-[10px] leading-snug text-stone-500">
                  Wide solid panels over 10&quot; are glued up from narrower boards in the cut list.
                </p>
              )}
            </div>
          )}

          {onApplyHardwareMaterial && woodSelectedParts.length === 0 && metalHardwareSelectedParts.length > 0 && (
            <div className="flex items-center gap-2 pt-1 border-t border-stone-200/70">
              <span className="text-[10px] font-sans font-medium uppercase tracking-[0.04em] text-stone-400 flex-shrink-0">
                Metal
              </span>
              <select
                aria-label="Selected Hardware Metal"
                value={sharedMetalValue}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '') {
                    onApplyHardwareMaterial(metalHardwareSelectedParts.map(p => p.id), val);
                  }
                }}
                className="flex-1 bg-stone-50 hover:bg-stone-100 text-stone-900 border border-stone-200 rounded-md text-xs font-medium px-2 py-1 cursor-pointer"
              >
                {sharedMetalValue === '' && <option value="" disabled>Mixed Metals</option>}
                <option value="brass">Brass</option>
                <option value="bronze">Bronze</option>
                <option value="black iron">Black Iron</option>
                <option value="nickel">Brushed Nickel</option>
                <option value="copper">Copper</option>
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
