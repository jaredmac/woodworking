import React, { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { Environment, Lightformer } from '@react-three/drei';
import { RoomWallsConfig } from '../types/furniture';

interface RoomEnvironmentProps {
  bounds: {
    width: number;
    height: number;
    depth: number;
  };
  roomWalls?: RoomWallsConfig;
}

/**
 * Generates tileable procedural matte white-oak plank floor textures:
 * colorMap (natural European white oak), roughnessMap (matte grain variation), and bumpMap (plank V-grooves & pores).
 */
export function createOakFloorTextures(): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  let seed = 107;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const numRows = 8;
  const rowH = size / numRows;

  for (let r = 0; r < numRows; r++) {
    const y0 = r * rowH;
    const splitX = Math.floor(((r % 3) * 0.29 + 0.24 + (rand() - 0.5) * 0.14) * size);
    const segments = [
      { x: 0, w: splitX },
      { x: splitX, w: size - splitX }
    ];

    for (const seg of segments) {
      // Natural matte white-oak plank tone
      const toneShift = (rand() - 0.5) * 18;
      const warmShift = (rand() - 0.5) * 8;
      const baseR = Math.round(198 + toneShift + warmShift);
      const baseG = Math.round(170 + toneShift * 0.85 + warmShift * 0.4);
      const baseB = Math.round(134 + toneShift * 0.65);

      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fillRect(seg.x, y0, seg.w, rowH);

      // Matte oak base roughness (~0.78-0.86)
      const baseRough = Math.round(198 + (rand() - 0.5) * 16);
      rCtx.fillStyle = `rgb(${baseRough}, ${baseRough}, ${baseRough})`;
      rCtx.fillRect(seg.x, y0, seg.w, rowH);

      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(seg.x, y0, seg.w, rowH);

      // Subtle lengthwise oak gradient & sapwood/heartwood variation
      const grad = ctx.createLinearGradient(seg.x, y0, seg.x, y0 + rowH);
      grad.addColorStop(0, 'rgba(255, 248, 235, 0.06)');
      grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, 'rgba(90, 68, 42, 0.08)');
      ctx.fillStyle = grad;
      ctx.fillRect(seg.x, y0, seg.w, rowH);

      // Cathedral & straight oak grain lines
      const grainLines = 48;
      for (let g = 0; g < grainLines; g++) {
        const gy = y0 + 3 + rand() * (rowH - 6);
        const alpha = 0.03 + rand() * 0.065;
        const dark = rand() > 0.3;
        ctx.strokeStyle = dark
          ? `rgba(110, 82, 48, ${alpha})`
          : `rgba(232, 212, 182, ${alpha * 0.85})`;
        ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(seg.x, gy);
        const wave1 = (rand() - 0.5) * 5.0;
        const wave2 = (rand() - 0.5) * 5.0;
        ctx.bezierCurveTo(
          seg.x + seg.w * 0.33,
          gy + wave1,
          seg.x + seg.w * 0.66,
          gy + wave2,
          seg.x + seg.w,
          gy + (rand() - 0.5) * 2
        );
        ctx.stroke();

        // Matching roughness & micro-pore bump along grain
        const rVal = dark ? 218 : 184;
        rCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.28)`;
        rCtx.lineWidth = 1.1;
        rCtx.beginPath();
        rCtx.moveTo(seg.x, gy);
        rCtx.lineTo(seg.x + seg.w, gy);
        rCtx.stroke();

        bCtx.strokeStyle = dark ? 'rgba(135, 135, 135, 0.35)' : 'rgba(215, 215, 215, 0.2)';
        bCtx.lineWidth = 0.9;
        bCtx.beginPath();
        bCtx.moveTo(seg.x, gy);
        bCtx.lineTo(seg.x + seg.w, gy);
        bCtx.stroke();
      }

      // Fine oak open-pore flecks
      for (let p = 0; p < 55; p++) {
        const px = seg.x + 4 + rand() * Math.max(1, seg.w - 8);
        const py = y0 + 3 + rand() * (rowH - 6);
        const pw = 3 + rand() * 10;
        ctx.fillStyle = `rgba(98, 72, 42, ${0.06 + rand() * 0.08})`;
        ctx.fillRect(px, py, pw, 0.9);
      }

      // Occasional small tight oak pin knot
      if (rand() > 0.72 && seg.w > 80) {
        const kx = seg.x + 30 + rand() * (seg.w - 60);
        const ky = y0 + 18 + rand() * (rowH - 36);
        const kr = 3 + rand() * 4;
        const kGrad = ctx.createRadialGradient(kx, ky, 0.5, kx, ky, kr * 2.2);
        kGrad.addColorStop(0, 'rgba(92, 65, 36, 0.42)');
        kGrad.addColorStop(0.55, 'rgba(128, 96, 58, 0.16)');
        kGrad.addColorStop(1, 'rgba(128, 96, 58, 0)');
        ctx.fillStyle = kGrad;
        ctx.beginPath();
        ctx.ellipse(kx, ky, kr * 2.2, kr * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Plank end-joint bevel seam
      ctx.fillStyle = 'rgba(68, 50, 30, 0.36)';
      ctx.fillRect(seg.x, y0, 2, rowH);
      bCtx.fillStyle = '#424242';
      bCtx.fillRect(seg.x, y0, 2, rowH);
      rCtx.fillStyle = '#f0f0f0';
      rCtx.fillRect(seg.x, y0, 2, rowH);
    }

    // Horizontal plank V-groove seam
    ctx.fillStyle = 'rgba(65, 48, 28, 0.42)';
    ctx.fillRect(0, y0, size, 2.5);
    ctx.fillStyle = 'rgba(240, 226, 202, 0.16)';
    ctx.fillRect(0, y0 + 2.5, size, 1.5);

    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, y0, size, 2.5);
    rCtx.fillStyle = '#f2f2f2';
    rCtx.fillRect(0, y0, size, 2.5);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { colorMap, roughnessMap, bumpMap };
}

/**
 * Generates subtle painted plaster wall texture with soft architectural corner/floor ambient gradient.
 */
export function createPlasterWallTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm architectural gallery white with subtle vertical ambient bounce gradient
  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, '#ebe8e1');   // subtle ceiling shadow
  vGrad.addColorStop(0.25, '#f5f3ee');
  vGrad.addColorStop(0.85, '#f3f1ec');
  vGrad.addColorStop(1, '#e8e4dc');    // subtle floor/baseboard bounce shadow
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal corner shading
  const hGrad = ctx.createLinearGradient(0, 0, size, 0);
  hGrad.addColorStop(0, 'rgba(90, 82, 70, 0.06)');
  hGrad.addColorStop(0.12, 'rgba(0, 0, 0, 0)');
  hGrad.addColorStop(0.88, 'rgba(0, 0, 0, 0)');
  hGrad.addColorStop(1, 'rgba(90, 82, 70, 0.06)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, size, size);

  // Micro plaster stipple
  let seed = 77;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const alpha = rand() * 0.022;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(110,100,88,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft natural daylight sky + distant warm tree/courtyard gradient for the window opening.
 */
function createWindowViewTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  const sky = ctx.createLinearGradient(0, 0, 0, 384);
  sky.addColorStop(0, '#d8e8f8');
  sky.addColorStop(0.55, '#eef5fc');
  sky.addColorStop(0.82, '#fff9ee');
  sky.addColorStop(1, '#e6ebdf');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 384);

  // Soft sunlit cloud / foliage wash at bottom of window
  const sunGlow = ctx.createRadialGradient(180, 90, 10, 180, 90, 180);
  sunGlow.addColorStop(0, 'rgba(255, 252, 240, 0.9)');
  sunGlow.addColorStop(1, 'rgba(255, 252, 240, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = 'rgba(176, 192, 166, 0.38)';
  ctx.beginPath();
  ctx.arc(60, 340, 75, 0, Math.PI * 2);
  ctx.arc(170, 355, 95, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ArchitecturalWindowProps {
  width: number;
  height: number;
  windowViewMap: THREE.CanvasTexture;
}

/** Sunlit architectural window with exterior sky view, glass pane, casing, sill, and mullions. */
const ArchitecturalWindow: React.FC<ArchitecturalWindowProps> = ({
  width: winW,
  height: winH,
  windowViewMap,
}) => {
  const frameT = 2.8;
  const frameD = 1.75;
  return (
    <group>
      {/* Natural exterior sky & soft courtyard daylight view */}
      <mesh position={[0.12, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[Math.max(6, winW - frameT * 0.8), Math.max(6, winH - frameT * 0.8)]} />
        <meshBasicMaterial map={windowViewMap} />
      </mesh>

      {/* Subtle reflective window glass pane */}
      <mesh position={[0.35, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[Math.max(6, winW - frameT), Math.max(6, winH - frameT)]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.14}
          roughness={0.06}
          metalness={0.05}
          reflectivity={0.9}
        />
      </mesh>

      {/* Outer Window Casing */}
      <mesh position={[frameD / 2, winH / 2 + frameT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[frameD, frameT, winW + frameT * 2]} />
        <meshStandardMaterial color="#fbfaf7" roughness={0.42} envMapIntensity={0.4} />
      </mesh>
      {/* Protruding Window Sill */}
      <mesh position={[frameD * 0.85, -winH / 2 - frameT * 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[frameD * 1.75, frameT * 0.9, winW + frameT * 2.8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.38} envMapIntensity={0.45} />
      </mesh>
      {/* Window Apron under sill */}
      <mesh position={[frameD * 0.42, -winH / 2 - frameT * 1.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[frameD * 0.85, frameT * 0.7, winW + frameT * 1.8]} />
        <meshStandardMaterial color="#f9f8f4" roughness={0.45} />
      </mesh>
      {/* Left & Right vertical casings */}
      <mesh position={[frameD / 2, 0, -winW / 2 - frameT / 2]} castShadow receiveShadow>
        <boxGeometry args={[frameD, winH, frameT]} />
        <meshStandardMaterial color="#fbfaf7" roughness={0.42} envMapIntensity={0.4} />
      </mesh>
      <mesh position={[frameD / 2, 0, winW / 2 + frameT / 2]} castShadow receiveShadow>
        <boxGeometry args={[frameD, winH, frameT]} />
        <meshStandardMaterial color="#fbfaf7" roughness={0.42} envMapIntensity={0.4} />
      </mesh>

      {/* Interior Mullions (2x3 divided light grid) */}
      <mesh position={[frameD * 0.48, 0, 0]} castShadow>
        <boxGeometry args={[frameD * 0.55, winH, 1.0]} />
        <meshStandardMaterial color="#ffffff" roughness={0.42} />
      </mesh>
      <mesh position={[frameD * 0.48, winH * 0.16, 0]} castShadow>
        <boxGeometry args={[frameD * 0.55, 1.0, winW]} />
        <meshStandardMaterial color="#ffffff" roughness={0.42} />
      </mesh>
      <mesh position={[frameD * 0.48, -winH * 0.16, 0]} castShadow>
        <boxGeometry args={[frameD * 0.55, 1.0, winW]} />
        <meshStandardMaterial color="#ffffff" roughness={0.42} />
      </mesh>
    </group>
  );
};

/**
 * Semi-photorealistic architectural room environment:
 * IBL Lightformers, matte oak plank floor with roughness map, plaster white walls,
 * multi-profile baseboards, and a sunlit window casting real mullion shadows.
 */
export const RoomEnvironment: React.FC<RoomEnvironmentProps> = ({ bounds, roomWalls }) => {
  const { colorMap, roughnessMap, bumpMap } = useMemo(() => createOakFloorTextures(), []);
  const wallMap = useMemo(() => createPlasterWallTexture(), []);
  const windowViewMap = useMemo(() => createWindowViewTexture(), []);

  const customWallsActive = Boolean(roomWalls?.enabled);
  const customWallT = 3.5;
  const customWallH = Math.max(24, roomWalls?.height ?? 96);
  const customWallColor = roomWalls?.color || '#f7f5f0';
  const hasCustomBack = Boolean(roomWalls?.back);
  const hasCustomLeft = Boolean(roomWalls?.left);
  const hasCustomRight = Boolean(roomWalls?.right);
  const customBackGap = Math.max(0, roomWalls?.backGap ?? 0);
  const customLeftGap = Math.max(0, roomWalls?.leftGap ?? 0);
  const customRightGap = Math.max(0, roomWalls?.rightGap ?? 0);
  const customBackInnerZ = bounds.depth / 2 + customBackGap;
  const customLeftInnerX = bounds.width / 2 + customLeftGap;
  const customRightInnerX = -bounds.width / 2 - customRightGap;
  const customFrontExtentZ = -bounds.depth / 2 - 18;
  const customBackSpanMinX = customRightInnerX - (hasCustomRight ? customWallT : 24);
  const customBackSpanMaxX = customLeftInnerX + (hasCustomLeft ? customWallT : 24);
  const customBackSpanW = Math.max(24, customBackSpanMaxX - customBackSpanMinX);
  const customBackCenterX = (customBackSpanMinX + customBackSpanMaxX) / 2;
  const customSideDepth = Math.max(24, (hasCustomBack ? customBackInnerZ + customWallT : customBackInnerZ + 12) - customFrontExtentZ);
  const customSideCenterZ = (customFrontExtentZ + (hasCustomBack ? customBackInnerZ + customWallT : customBackInnerZ + 12)) / 2;

  const roomW = Math.max(bounds.width * 3.0, 200);
  const roomD = Math.max(bounds.depth * 3.2, 180);
  const wallH = Math.max(bounds.height * 2.5, 114);
  const halfW = roomW / 2;

  const backZ = bounds.depth / 2 + Math.max(18, bounds.depth * 0.45);
  const frontZ = backZ - roomD;
  const centerZ = (backZ + frontZ) / 2;

  const baseboardH = 5.5;
  const baseboardT = 0.75;
  const capH = 0.75;

  useEffect(() => {
    const repX = roomW / 44;
    const repY = roomD / 44;
    colorMap.repeat.set(repX, repY);
    roughnessMap.repeat.set(repX, repY);
    bumpMap.repeat.set(repX, repY);
    colorMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
    bumpMap.needsUpdate = true;
  }, [colorMap, roughnessMap, bumpMap, roomW, roomD]);

  useEffect(() => {
    return () => {
      colorMap.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
      wallMap.dispose();
      windowViewMap.dispose();
    };
  }, [colorMap, roughnessMap, bumpMap, wallMap, windowViewMap]);

  // Window placement on -X side wall
  const winW = 46;
  const winH = 58;
  const winCenterY = Math.max(56, wallH * 0.52);
  const winCenterZ = Math.min(backZ - winW * 0.85, Math.max(frontZ + winW, -2));

  return (
    <group>
      {/* Procedural Studio IBL Environment for realistic wood & hardware reflections */}
      <Environment resolution={256} frames={1}>
        {/* Warm window daylight panel on -X */}
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#fff7ea"
          scale={[10, 12, 1]}
          position={[-12, 4, -2]}
          target={[0, 0, 0]}
        />
        {/* Soft ceiling skylight bounce */}
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#f4f7fb"
          scale={[24, 24, 1]}
          position={[0, 12, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Subtle warm oak floor bounce */}
        <Lightformer
          form="rect"
          intensity={0.55}
          color="#e2cbb0"
          scale={[24, 24, 1]}
          position={[0, -8, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
        {/* Soft opposing fill wall */}
        <Lightformer
          form="rect"
          intensity={0.65}
          color="#f6f3ed"
          scale={[18, 12, 1]}
          position={[14, 3, -4]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Warm daylight bounce + angled sunlight shining through the window */}
      <hemisphereLight args={['#fffdf8', '#cfb898', 0.48]} />
      <directionalLight
        position={[-halfW - 42, winCenterY + 34, winCenterZ - 14]}
        intensity={1.75}
        color="#fff3de"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-far={340}
        shadow-camera-left={-115}
        shadow-camera-right={115}
        shadow-camera-top={115}
        shadow-camera-bottom={-115}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
      />

      {/* Matte Oak Plank Floor */}
      <mesh
        position={[0, -0.01, centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[roomW, roomD]} />
        <meshStandardMaterial
          map={colorMap}
          roughnessMap={roughnessMap}
          bumpMap={bumpMap}
          bumpScale={0.22}
          roughness={1.0}
          metalness={0.02}
          envMapIntensity={0.42}
        />
      </mesh>

      {/* Custom Alcove / Room Walls OR Default Painted Plaster White Walls */}
      {customWallsActive ? (
        <group>
          {hasCustomBack && (
            <group>
              <mesh
                position={[customBackCenterX, customWallH / 2, customBackInnerZ + customWallT / 2]}
                receiveShadow
                castShadow
              >
                <boxGeometry args={[customBackSpanW, customWallH, customWallT]} />
                <meshStandardMaterial
                  map={wallMap}
                  color={customWallColor}
                  roughness={0.92}
                  metalness={0.0}
                  envMapIntensity={0.25}
                />
              </mesh>
              {customBackGap >= 0.75 && (
                <mesh
                  position={[customBackCenterX, baseboardH / 2, customBackInnerZ - baseboardT / 2]}
                  receiveShadow
                  castShadow
                >
                  <boxGeometry args={[customBackSpanW, baseboardH, baseboardT]} />
                  <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
                </mesh>
              )}
            </group>
          )}

          {hasCustomLeft && (
            <group>
              <mesh
                position={[customLeftInnerX + customWallT / 2, customWallH / 2, customSideCenterZ]}
                receiveShadow
                castShadow
              >
                <boxGeometry args={[customWallT, customWallH, customSideDepth]} />
                <meshStandardMaterial
                  map={wallMap}
                  color={customWallColor}
                  roughness={0.92}
                  metalness={0.0}
                  envMapIntensity={0.25}
                />
              </mesh>
              {customLeftGap >= 0.75 && (
                <mesh
                  position={[customLeftInnerX - baseboardT / 2, baseboardH / 2, customSideCenterZ]}
                  receiveShadow
                  castShadow
                >
                  <boxGeometry args={[baseboardT, baseboardH, customSideDepth]} />
                  <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
                </mesh>
              )}
            </group>
          )}

          {hasCustomRight && (
            <group>
              <mesh
                position={[customRightInnerX - customWallT / 2, customWallH / 2, customSideCenterZ]}
                receiveShadow
                castShadow
              >
                <boxGeometry args={[customWallT, customWallH, customSideDepth]} />
                <meshStandardMaterial
                  map={wallMap}
                  color={customWallColor}
                  roughness={0.92}
                  metalness={0.0}
                  envMapIntensity={0.25}
                />
              </mesh>
              {customRightGap >= 0.75 && (
                <mesh
                  position={[customRightInnerX + baseboardT / 2, baseboardH / 2, customSideCenterZ]}
                  receiveShadow
                  castShadow
                >
                  <boxGeometry args={[baseboardT, baseboardH, customSideDepth]} />
                  <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
                </mesh>
              )}
            </group>
          )}

          {/* User-specified Architectural Windows on active walls */}
          {(roomWalls?.windows || []).map((w, idx) => {
            if (w.wall === 'back' && !hasCustomBack) return null;
            if (w.wall === 'left' && !hasCustomLeft) return null;
            if (w.wall === 'right' && !hasCustomRight) return null;

            const wWidth = Math.max(12, w.width ?? 36);
            const wHeight = Math.max(12, w.height ?? 44);
            const sill = Math.max(0, w.sillHeight ?? 30);
            const centerY = sill + wHeight / 2;
            const offset = w.offset ?? 0;

            if (w.wall === 'back') {
              return (
                <group
                  key={`win-${idx}`}
                  position={[offset, centerY, customBackInnerZ - 0.05]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <ArchitecturalWindow width={wWidth} height={wHeight} windowViewMap={windowViewMap} />
                </group>
              );
            }
            if (w.wall === 'left') {
              return (
                <group
                  key={`win-${idx}`}
                  position={[customLeftInnerX - 0.05, centerY, offset]}
                  rotation={[0, Math.PI, 0]}
                >
                  <ArchitecturalWindow width={wWidth} height={wHeight} windowViewMap={windowViewMap} />
                </group>
              );
            }
            return (
              <group
                key={`win-${idx}`}
                position={[customRightInnerX + 0.05, centerY, offset]}
                rotation={[0, 0, 0]}
              >
                <ArchitecturalWindow width={wWidth} height={wHeight} windowViewMap={windowViewMap} />
              </group>
            );
          })}
        </group>
      ) : (
        <>
          {/* Painted Plaster White Walls (FrontSide inward-facing) */}
          <mesh position={[0, wallH / 2, backZ]} rotation={[0, Math.PI, 0]} receiveShadow>
            <planeGeometry args={[roomW, wallH]} />
            <meshStandardMaterial map={wallMap} roughness={0.92} metalness={0.0} envMapIntensity={0.25} />
          </mesh>

          <mesh position={[0, wallH / 2, frontZ]} rotation={[0, 0, 0]} receiveShadow>
            <planeGeometry args={[roomW, wallH]} />
            <meshStandardMaterial map={wallMap} roughness={0.92} metalness={0.0} envMapIntensity={0.25} />
          </mesh>

          <mesh position={[-halfW, wallH / 2, centerZ]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[roomD, wallH]} />
            <meshStandardMaterial map={wallMap} color="#f5f3ee" roughness={0.92} metalness={0.0} envMapIntensity={0.25} />
          </mesh>

          <mesh position={[halfW, wallH / 2, centerZ]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
            <planeGeometry args={[roomD, wallH]} />
            <meshStandardMaterial map={wallMap} color="#f5f3ee" roughness={0.92} metalness={0.0} envMapIntensity={0.25} />
          </mesh>

          {/* Multi-profile White Baseboards + Shoe Molding */}
          {/* Back baseboard */}
          <group position={[0, 0, backZ - baseboardT / 2]}>
            <mesh position={[0, baseboardH / 2, 0]} receiveShadow castShadow>
              <boxGeometry args={[roomW, baseboardH, baseboardT]} />
              <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
            </mesh>
            <mesh position={[0, baseboardH + capH / 2, baseboardT * 0.14]} receiveShadow castShadow>
              <boxGeometry args={[roomW, capH, baseboardT * 0.72]} />
              <meshStandardMaterial color="#ffffff" roughness={0.42} envMapIntensity={0.38} />
            </mesh>
            <mesh position={[0, 0.32, -baseboardT * 0.65]} receiveShadow>
              <boxGeometry args={[roomW, 0.64, 0.45]} />
              <meshStandardMaterial color="#f5f4ef" roughness={0.48} />
            </mesh>
          </group>

          {/* Front baseboard */}
          <group position={[0, 0, frontZ + baseboardT / 2]}>
            <mesh position={[0, baseboardH / 2, 0]} receiveShadow>
              <boxGeometry args={[roomW, baseboardH, baseboardT]} />
              <meshStandardMaterial color="#faf9f5" roughness={0.46} />
            </mesh>
          </group>

          {/* -X Wall baseboard */}
          <group position={[-halfW + baseboardT / 2, 0, centerZ]}>
            <mesh position={[0, baseboardH / 2, 0]} receiveShadow castShadow>
              <boxGeometry args={[baseboardT, baseboardH, roomD]} />
              <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
            </mesh>
            <mesh position={[-baseboardT * 0.14, baseboardH + capH / 2, 0]} receiveShadow castShadow>
              <boxGeometry args={[baseboardT * 0.72, capH, roomD]} />
              <meshStandardMaterial color="#ffffff" roughness={0.42} envMapIntensity={0.38} />
            </mesh>
            <mesh position={[baseboardT * 0.65, 0.32, 0]} receiveShadow>
              <boxGeometry args={[0.45, 0.64, roomD]} />
              <meshStandardMaterial color="#f5f4ef" roughness={0.48} />
            </mesh>
          </group>

          {/* +X Wall baseboard */}
          <group position={[halfW - baseboardT / 2, 0, centerZ]}>
            <mesh position={[0, baseboardH / 2, 0]} receiveShadow castShadow>
              <boxGeometry args={[baseboardT, baseboardH, roomD]} />
              <meshStandardMaterial color="#faf9f5" roughness={0.46} envMapIntensity={0.35} />
            </mesh>
            <mesh position={[baseboardT * 0.14, baseboardH + capH / 2, 0]} receiveShadow castShadow>
              <boxGeometry args={[baseboardT * 0.72, capH, roomD]} />
              <meshStandardMaterial color="#ffffff" roughness={0.42} envMapIntensity={0.38} />
            </mesh>
          </group>

          {/* Sunlit Architectural Window on -X Wall */}
          <group position={[-halfW + 0.18, winCenterY, winCenterZ]}>
            <ArchitecturalWindow width={winW} height={winH} windowViewMap={windowViewMap} />
          </group>
        </>
      )}
    </group>
  );
};
