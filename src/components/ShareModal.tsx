import React, { useState } from 'react';
import { FurnitureModel } from '../types/furniture';
import { encodeModelToHash } from '../utils/urlState';
import { useEscapeKey } from '../utils/useEscapeKey';
import { Copy, Check, ExternalLink, X, Share2, ShieldCheck } from 'lucide-react';

interface ShareModalProps {
  model: FurnitureModel;
  isOpen: boolean;
  onClose: () => void;
  onOpenClientView: () => void;
}

/** Modal for copying shareable URL-encoded model links and opening the client view. */
export const ShareModal: React.FC<ShareModalProps> = ({
  model,
  isOpen,
  onClose,
  onOpenClientView
}) => {
  const [copiedClient, setCopiedClient] = useState(false);
  const [copiedFull, setCopiedFull] = useState(false);
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const clientShareUrl = encodeModelToHash(model, true);
  const fullShareUrl = encodeModelToHash(model, false);

  const copyToClipboard = (text: string, isClient: boolean) => {
    navigator.clipboard.writeText(text);
    if (isClient) {
      setCopiedClient(true);
      setTimeout(() => setCopiedClient(false), 2000);
    } else {
      setCopiedFull(true);
      setTimeout(() => setCopiedFull(false), 2000);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-stone-900 border border-stone-700 w-full max-w-lg rounded-2xl shadow-2xl p-6 text-stone-200"
      >
        <button
          onClick={onClose}
          aria-label="Close share dialog"
          className="absolute top-4 right-4 p-1.5 text-stone-400 hover:text-white hover:bg-stone-800 rounded-lg transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center justify-between pb-4 pr-10 border-b border-stone-800">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-600/20 text-amber-500 border border-amber-500/40 flex items-center justify-center">
              <Share2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Share Interactive 3D Model</h2>
              <p className="text-xs text-stone-400">Share with clients or collaborate with other woodworkers</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="py-5 space-y-5 text-xs">
          {/* Client Read-Only Option */}
          <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 text-amber-400 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Client Read-Only Link (Recommended)</span>
              </div>
              <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/30">
                Client Mode
              </span>
            </div>
            <p className="text-stone-300 leading-relaxed text-[11px]">
              Opens an interactive 3D showroom for your woodworking clients: allows rotating, zooming, toggling wood finishes, and viewing exploded joinery without editing controls or chat.
            </p>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={clientShareUrl}
                className="w-full bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-[11px] font-mono text-stone-400 focus:outline-none select-all truncate"
              />
              <button
                onClick={() => copyToClipboard(clientShareUrl, true)}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-medium transition flex items-center space-x-1.5 shrink-0"
              >
                {copiedClient ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedClient ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
            <button
              onClick={() => {
                onClose();
                onOpenClientView();
              }}
              className="text-amber-400 hover:text-amber-300 font-medium text-[11px] flex items-center gap-1 transition pt-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Preview Client Showroom Mode</span>
            </button>
          </div>

          {/* Full Editable Link */}
          <div className="p-4 rounded-xl bg-stone-800/40 border border-stone-800 space-y-2.5">
            <div className="text-stone-300 font-medium">Collaborator Link (Full Studio Access)</div>
            <p className="text-stone-400 text-[11px]">
              Anyone with this link will open the complete model in the Woodworking Studio with agent chat and parametric sliders.
            </p>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={fullShareUrl}
                className="w-full bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-[11px] font-mono text-stone-400 focus:outline-none select-all truncate"
              />
              <button
                onClick={() => copyToClipboard(fullShareUrl, false)}
                className="px-3.5 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 rounded-lg font-medium transition flex items-center space-x-1.5 shrink-0"
              >
                {copiedFull ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedFull ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-stone-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-lg text-xs font-medium transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
