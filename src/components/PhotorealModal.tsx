import React, { useEffect, useRef, useState } from 'react';
import { X, Download, RefreshCw, Sparkles, Key, RotateCcw } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';

interface PhotorealModalProps {
  isOpen: boolean;
  onClose: () => void;
  modelName: string;
  imageUrl: string | null;
  modelUsed: string | null;
  isLoading: boolean;
  error: string | null;
  onRegenerate: () => void;
  onOpenApiKeyModal: () => void;
}

/**
 * Lightbox modal displaying the Nano Banana photorealistic interior render
 * of the current 3D woodworking piece.
 */
export const PhotorealModal: React.FC<PhotorealModalProps> = ({
  isOpen,
  onClose,
  modelName,
  imageUrl,
  isLoading,
  error,
  onRegenerate,
  onOpenApiKeyModal
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  useEscapeKey(isOpen, onClose);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    pointersRef.current.clear();
    pinchStartRef.current = null;
    dragStartRef.current = null;
  }, [isOpen, imageUrl]);

  // Intercept browser/trackpad wheel & pinch-zoom inside the modal so the page never zooms
  useEffect(() => {
    const el = stageRef.current;
    if (!isOpen || !el) return;
    const onWheel = (e: WheelEvent) => {
      if (!imageUrl || isLoading) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((z) => {
        const next = Math.max(1, Math.min(4, Number((z * factor).toFixed(3))));
        if (next <= 1.01) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen, imageUrl, isLoading]);

  if (!isOpen) return null;

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageUrl || isLoading) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartRef.current = { dist: Math.max(1, dist), zoom };
      dragStartRef.current = null;
    } else if (pointersRef.current.size === 1 && zoom > 1) {
      dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const next = Math.max(1, Math.min(4, pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist)));
      setZoom(next);
      if (next <= 1.01) setPan({ x: 0, y: 0 });
    } else if (pointersRef.current.size === 1 && dragStartRef.current && zoom > 1) {
      setPan({
        x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
        y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragStartRef.current = null;
    }
  };

  const handleDownload = () => {
    if (!imageUrl) return;
    const slug = (modelName || 'woodwork').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'model';
    const a = document.createElement('a');
    a.href = imageUrl;
    a.download = `${slug}-photoreal.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/50 backdrop-blur-sm touch-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white border-0 sm:border sm:border-stone-200 w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded-xl shadow-2xl flex flex-col overflow-hidden text-stone-900"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photorealistic render"
          className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-10 p-2 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="p-4 sm:p-5 pr-14 sm:pr-16 border-b border-stone-200 flex items-center justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900 truncate">
              Photorealistic Room — {modelName}
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {imageUrl && !isLoading && (
              <>
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-stone-500" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex items-center space-x-1.5 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save Image</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Body */}
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={() => {
            if (!imageUrl || isLoading) return;
            if (zoom > 1) resetView();
            else setZoom(2);
          }}
          className="relative flex-1 min-h-0 overflow-hidden touch-none bg-[#f5f4ef] flex items-center justify-center p-4 sm:p-6"
        >
          {isLoading ? (
            <div className="flex flex-col items-center justify-center text-center py-16 px-4">
              <div className="w-10 h-10 rounded-full border-2 border-stone-300 border-t-stone-900 animate-spin mb-4" />
              <div className="flex items-center space-x-1.5 text-sm font-serif text-stone-900">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Rendering photorealistic photo...</span>
              </div>
            </div>
          ) : error ? (
            <div className="max-w-md text-center bg-white border border-stone-200 rounded-xl p-6 shadow-sm">
              <p className="text-sm font-medium text-red-700 mb-2">Could not generate photorealistic render</p>
              <p className="text-xs text-stone-600 mb-4 break-words">{error}</p>
              <div className="flex items-center justify-center gap-2">
                {error.toLowerCase().includes('api key') && (
                  <button
                    type="button"
                    onClick={() => { onClose(); onOpenApiKeyModal(); }}
                    className="flex items-center space-x-1.5 px-3 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium cursor-pointer"
                  >
                    <Key className="w-3.5 h-3.5 text-amber-400" />
                    <span>Connect Key</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-medium cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          ) : imageUrl ? (
            <>
              <img
                src={imageUrl}
                alt={`Photorealistic render of ${modelName}`}
                draggable={false}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: pointersRef.current.size > 0 ? 'none' : 'transform 120ms ease-out',
                }}
                className={`max-w-full max-h-[74dvh] rounded-lg shadow-lg border border-stone-200 object-contain select-none ${
                  zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
              />
              {zoom > 1.02 && (
                <button
                  type="button"
                  onClick={resetView}
                  className="absolute bottom-4 right-4 flex items-center space-x-1.5 px-2.5 py-1.5 bg-stone-900/85 hover:bg-stone-900 text-white rounded-lg text-xs font-medium shadow-md backdrop-blur-sm cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset ({zoom.toFixed(1)}×)</span>
                </button>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
