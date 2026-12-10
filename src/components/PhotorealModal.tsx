import React from 'react';
import { X, Download, RefreshCw, Sparkles, Key } from 'lucide-react';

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
  modelUsed,
  isLoading,
  error,
  onRegenerate,
  onOpenApiKeyModal
}) => {
  if (!isOpen) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/50 backdrop-blur-sm">
      <div className="bg-white border-0 sm:border sm:border-stone-200 w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] rounded-none sm:rounded-xl shadow-2xl flex flex-col overflow-hidden text-stone-900">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-stone-400 block mb-0.5">
              Nano Banana Studio Render{modelUsed ? ` · ${modelUsed}` : ''}
            </span>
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
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photorealistic render"
              className="p-2 text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto bg-[#f5f4ef] flex items-center justify-center p-4 sm:p-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center text-center py-16 px-4">
              <div className="w-10 h-10 rounded-full border-2 border-stone-300 border-t-stone-900 animate-spin mb-4" />
              <div className="flex items-center space-x-1.5 text-sm font-serif text-stone-900">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Rendering photorealistic room with Nano Banana...</span>
              </div>
              <p className="text-xs text-stone-500 mt-1.5 max-w-sm">
                Placing your exact piece on a matte white-oak floor with white walls, baseboards, and natural window light.
              </p>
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
            <img
              src={imageUrl}
              alt={`Photorealistic render of ${modelName}`}
              className="max-w-full max-h-[74dvh] rounded-lg shadow-lg border border-stone-200 object-contain"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
