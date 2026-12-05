import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { formatDim } from '../engine/cutlist';

interface DimensionOverlayProps {
  bounds?: { width: number; height: number; depth: number };
  model?: { width: number; height: number; depth: number; units?: string };
  units?: string;
  rotation?: number;
  visible: boolean;
}

interface DimensionBadgeSpriteProps {
  label: string;
  position: [number, number, number];
}

/**
 * WebGL billboard sprite badge drawn onto a high-DPI 2D canvas so dimension tooltips
 * render in crisp black & white and are captured in PNG Photo snapshots.
 */
const DimensionBadgeSprite: React.FC<DimensionBadgeSpriteProps> = ({ label, position }) => {
  const spriteRef = useRef<THREE.Sprite>(null);
  const worldPos = useMemo(() => new THREE.Vector3(), []);

  const { texture, aspect } = useMemo(() => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const fontSize = 28;
    const font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

    let textWidth = 160;
    if (ctx) {
      ctx.font = font;
      textWidth = Math.ceil(ctx.measureText(label).width);
    }

    const padX = 22;
    const padY = 14;
    const w = textWidth + padX * 2;
    const h = fontSize + padY * 2;
    const radius = 12;

    canvas.width = w;
    canvas.height = h;

    if (ctx) {
      // Soft architectural black-on-white pill
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(radius, 0);
      ctx.lineTo(w - radius, 0);
      ctx.quadraticCurveTo(w, 0, w, radius);
      ctx.lineTo(w, h - radius);
      ctx.quadraticCurveTo(w, h, w - radius, h);
      ctx.lineTo(radius, h);
      ctx.quadraticCurveTo(0, h, 0, h - radius);
      ctx.lineTo(0, radius);
      ctx.quadraticCurveTo(0, 0, radius, 0);
      ctx.closePath();
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#44403c';
      ctx.stroke();

      ctx.font = font;
      ctx.fillStyle = '#111111';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2, h / 2 + 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    return { texture: tex, aspect: w / h };
  }, [label]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  // Keep badge a compact, crisp ~22px screen-space height relative to camera distance
  useFrame(({ camera }) => {
    if (!spriteRef.current) return;
    spriteRef.current.getWorldPosition(worldPos);
    const dist = camera.position.distanceTo(worldPos);
    const heightWorld = Math.max(0.75, dist * 0.019);
    spriteRef.current.scale.set(heightWorld * aspect, heightWorld, 1);
  });

  return (
    <sprite ref={spriteRef} position={position} renderOrder={20}>
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </sprite>
  );
};

/** 3D bounding-box dimension callout lines and labels rendered inside the Three.js scene. */
export const DimensionOverlay: React.FC<DimensionOverlayProps> = ({
  bounds,
  model,
  units = 'in',
  rotation = 0,
  visible,
}) => {
  if (!visible) return null;

  const width = bounds?.width ?? model?.width ?? 0;
  const height = bounds?.height ?? model?.height ?? 0;
  const depth = bounds?.depth ?? model?.depth ?? 0;

  if (width <= 0 || height <= 0 || depth <= 0) return null;

  const unitLabel = units === 'mm' ? ' mm' : '"';
  const rotRad = (rotation * Math.PI) / 180;

  // Half-dimensions
  const halfW = width / 2;
  const halfD = depth / 2;
  const topY = height;

  return (
    <group rotation={[0, rotRad, 0]}>
      {/* 1. WIDTH DIMENSION (Front Top) */}
      <group position={[0, topY + 2.4, halfD + 1.2]}>
        <Line
          points={[
            [-halfW, 0, 0],
            [halfW, 0, 0]
          ]}
          color="#57534e"
          lineWidth={1.5}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        <Line points={[[-halfW, -0.6, 0], [-halfW, 0.6, 0]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[halfW, -0.6, 0], [halfW, 0.6, 0]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[-halfW, 0, 0], [-halfW, -2.4, -1.2]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[halfW, 0, 0], [halfW, -2.4, -1.2]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <DimensionBadgeSprite label={`Width: ${formatDim(width)}${unitLabel}`} position={[0, 1.3, 0]} />
      </group>

      {/* 2. DEPTH DIMENSION (Right Top Side) */}
      <group position={[halfW + 2.0, topY + 1.6, 0]}>
        <Line
          points={[
            [0, 0, -halfD],
            [0, 0, halfD]
          ]}
          color="#57534e"
          lineWidth={1.5}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        <Line points={[[0, -0.6, -halfD], [0, 0.6, -halfD]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[0, -0.6, halfD], [0, 0.6, halfD]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[0, 0, -halfD], [-2.0, -1.6, -halfD]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[0, 0, halfD], [-2.0, -1.6, halfD]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <DimensionBadgeSprite label={`Depth: ${formatDim(depth)}${unitLabel}`} position={[0, 1.3, 0]} />
      </group>

      {/* 3. HEIGHT DIMENSION (Front Left Vertical) */}
      <group position={[-halfW - 2.0, height / 2, halfD + 1.2]}>
        <Line
          points={[
            [0, -height / 2, 0],
            [0, height / 2, 0]
          ]}
          color="#57534e"
          lineWidth={1.5}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        <Line points={[[-0.6, -height / 2, 0], [0.6, -height / 2, 0]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[-0.6, height / 2, 0], [0.6, height / 2, 0]]} color="#57534e" lineWidth={1.5} />
        <Line points={[[0, -height / 2, 0], [2.0, -height / 2, -1.2]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[0, height / 2, 0], [2.0, height / 2, -1.2]]} color="#57534e" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <DimensionBadgeSprite label={`Height: ${formatDim(height)}${unitLabel}`} position={[0, 0, 0]} />
      </group>
    </group>
  );
};
