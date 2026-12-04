import React from 'react';
import { Html, Line } from '@react-three/drei';
import { formatDim } from '../engine/cutlist';

interface DimensionOverlayProps {
  bounds?: { width: number; height: number; depth: number };
  model?: { width: number; height: number; depth: number; units?: string };
  units?: string;
  rotation?: number;
  visible: boolean;
}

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

  const badgeCommon = "px-2.5 py-1 bg-stone-900/95 text-xs font-mono font-medium rounded-md border shadow-lg whitespace-nowrap pointer-events-none select-none flex items-center space-x-1 backdrop-blur-sm";

  return (
    <group rotation={[0, rotRad, 0]}>
      {/* 1. WIDTH DIMENSION (Front Top) */}
      <group position={[0, topY + 2.4, halfD + 1.2]}>
        {/* Main dimension line */}
        <Line
          points={[
            [-halfW, 0, 0],
            [halfW, 0, 0]
          ]}
          color="#d97706"
          lineWidth={2}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        {/* End ticks */}
        <Line points={[[-halfW, -0.6, 0], [-halfW, 0.6, 0]]} color="#d97706" lineWidth={2} />
        <Line points={[[halfW, -0.6, 0], [halfW, 0.6, 0]]} color="#d97706" lineWidth={2} />
        {/* Extension lines connecting piece to dimension line */}
        <Line points={[[-halfW, 0, 0], [-halfW, -2.4, -1.2]]} color="#d97706" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[halfW, 0, 0], [halfW, -2.4, -1.2]]} color="#d97706" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Html position={[0, 0.9, 0]} center>
          <div className={`${badgeCommon} text-amber-300 border-amber-600/40`}>
            <span>Width:</span>
            <span className="font-bold">{formatDim(width)}{unitLabel}</span>
          </div>
        </Html>
      </group>

      {/* 2. DEPTH DIMENSION (Right Top Side) */}
      <group position={[halfW + 2.0, topY + 1.6, 0]}>
        {/* Main dimension line */}
        <Line
          points={[
            [0, 0, -halfD],
            [0, 0, halfD]
          ]}
          color="#0284c7"
          lineWidth={2}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        {/* End ticks */}
        <Line points={[[0, -0.6, -halfD], [0, 0.6, -halfD]]} color="#0284c7" lineWidth={2} />
        <Line points={[[0, -0.6, halfD], [0, 0.6, halfD]]} color="#0284c7" lineWidth={2} />
        {/* Extension lines */}
        <Line points={[[0, 0, -halfD], [-2.0, -1.6, -halfD]]} color="#0284c7" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[0, 0, halfD], [-2.0, -1.6, halfD]]} color="#0284c7" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Html position={[0, 0.9, 0]} center>
          <div className={`${badgeCommon} text-sky-300 border-sky-600/40`}>
            <span>Depth:</span>
            <span className="font-bold">{formatDim(depth)}{unitLabel}</span>
          </div>
        </Html>
      </group>

      {/* 3. HEIGHT DIMENSION (Front Left Vertical) */}
      <group position={[-halfW - 2.0, height / 2, halfD + 1.2]}>
        {/* Main dimension line */}
        <Line
          points={[
            [0, -height / 2, 0],
            [0, height / 2, 0]
          ]}
          color="#059669"
          lineWidth={2}
          dashed
          dashScale={2}
          dashSize={0.6}
          gapSize={0.3}
        />
        {/* End ticks */}
        <Line points={[[-0.6, -height / 2, 0], [0.6, -height / 2, 0]]} color="#059669" lineWidth={2} />
        <Line points={[[-0.6, height / 2, 0], [0.6, height / 2, 0]]} color="#059669" lineWidth={2} />
        {/* Extension lines */}
        <Line points={[[0, -height / 2, 0], [2.0, -height / 2, -1.2]]} color="#059669" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Line points={[[0, height / 2, 0], [2.0, height / 2, -1.2]]} color="#059669" lineWidth={1} transparent opacity={0.35} dashed dashSize={0.4} gapSize={0.3} />
        <Html position={[0, 0, 0]} center>
          <div className={`${badgeCommon} text-emerald-300 border-emerald-600/40`}>
            <span>Height:</span>
            <span className="font-bold">{formatDim(height)}{unitLabel}</span>
          </div>
        </Html>
      </group>
    </group>
  );
};
