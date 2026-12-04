import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, ArrowRight, Undo2, Key, Check, Info, X, Loader2, Copy, AlertTriangle } from 'lucide-react';
import { hasApiKey } from '../agent/geminiAgent';

interface RefinementBarProps {
  onRefine: (prompt: string) => void;
  isProcessing: boolean;
  processingMessage?: string;
  activePrompt?: string;
  craftsmanNote?: string;
  errorMessage?: string | null;
  onDismissError?: () => void;
  suggestedFollowUps?: string[];
  onUndo?: () => void;
  canUndo?: boolean;
  onOpenApiKeyModal: () => void;
}

/** Floating bottom prompt bar with Craftsman Note card, error banner, undo, and suggestion chips. */
export const RefinementBar: React.FC<RefinementBarProps> = ({
  onRefine,
  isProcessing,
  processingMessage = "Refining joinery with Gemini...",
  activePrompt,
  craftsmanNote,
  errorMessage,
  onDismissError,
  suggestedFollowUps = [],
  onUndo,
  canUndo = false,
  onOpenApiKeyModal,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [showNote, setShowNote] = useState(true);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isKeyConfigured = hasApiKey();

  // Reset showNote to true when a new craftsman note arrives
  useEffect(() => {
    if (craftsmanNote) {
      setShowNote(true);
    }
  }, [craftsmanNote]);

  // Global '/' shortcut to focus input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || isProcessing) return;
    onRefine(trimmed);
    setInputValue('');
  };

  const handleChipClick = (suggestion: string) => {
    if (isProcessing) return;
    onRefine(suggestion);
  };

  const handleCopyNote = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!craftsmanNote) return;
    try {
      await navigator.clipboard.writeText(craftsmanNote);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (_) {
      const textArea = document.createElement('textarea');
      textArea.value = craftsmanNote;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-full max-w-2xl px-4 flex flex-col items-center pointer-events-auto">
      {/* 0. Graceful Connection / API Error Banner */}
      {errorMessage && !isProcessing && (
        <div className="w-full mb-3 bg-red-950/95 border border-red-800/80 text-red-100 rounded-xl p-3.5 shadow-xl backdrop-blur-md animate-fade-in flex items-start justify-between gap-3">
          <div className="flex items-start space-x-2.5 flex-1 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-red-300 mb-0.5">
                Connection Error
              </div>
              <p className="text-xs text-red-100/90 leading-relaxed select-text">
                {errorMessage}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 flex-shrink-0">
            {!isKeyConfigured && (
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-medium transition-colors cursor-pointer"
              >
                Connect Key
              </button>
            )}
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="text-red-300 hover:text-white p-1 rounded-md hover:bg-red-900/60 transition-colors cursor-pointer"
                title="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1. Craftsman Note Card (Collapsible, Selectable & Copyable) */}
      {craftsmanNote && showNote && !isProcessing && !errorMessage && (
        <div className="w-full mb-3 bg-stone-900/95 border border-stone-800/90 text-stone-200 rounded-xl p-3.5 shadow-xl backdrop-blur-md animate-fade-in flex items-start justify-between gap-3 select-text cursor-text">
          <div className="flex items-start space-x-2.5 flex-1 min-w-0">
            <div className="w-6 h-6 rounded-md bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0 mt-0.5 select-none pointer-events-none">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center space-x-2 mb-1 flex-wrap gap-y-1">
                <span className="font-serif text-xs font-medium text-amber-300 tracking-wide uppercase select-none">
                  Craftsman Note
                </span>
                <span className="text-[10px] font-mono text-stone-400 select-none">
                  {isKeyConfigured ? 'Gemini 3.8 Flash' : 'API Key Required'}
                </span>
                {activePrompt && (
                  <span className="text-[10px] font-sans px-2 py-0.5 bg-stone-800 text-amber-200/90 rounded-full border border-stone-700/80 truncate max-w-[260px] select-text">
                    "{activePrompt}"
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-300 leading-relaxed font-sans select-text cursor-text">
                {craftsmanNote}
              </p>
            </div>
          </div>
          
          {/* Action buttons: Copy & Dismiss */}
          <div className="flex items-center space-x-1 flex-shrink-0 select-none">
            <button
              type="button"
              onClick={handleCopyNote}
              className="text-stone-400 hover:text-stone-200 p-1 rounded-md hover:bg-stone-800 transition-colors flex items-center space-x-1 cursor-pointer"
              title={copied ? "Copied note to clipboard!" : "Copy note to clipboard"}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[10px] text-emerald-400 font-mono">Copied</span>
                </>
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowNote(false)}
              className="text-stone-400 hover:text-stone-200 p-1 rounded-md hover:bg-stone-800 transition-colors cursor-pointer"
              title="Dismiss note"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Main Floating Prompt Bar */}
      <div className="w-full bg-white/95 border border-stone-300 hover:border-stone-400 focus-within:border-stone-900 focus-within:ring-2 focus-within:ring-stone-900/20 rounded-xl shadow-xl backdrop-blur-md transition-all duration-150 overflow-hidden select-none">
        <form onSubmit={handleSubmit} className="flex items-center px-4 py-2.5">
          {/* Status / Sparkles Icon */}
          <div className="flex items-center space-x-2 mr-3 flex-shrink-0">
            {isProcessing ? (
              <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-amber-500" />
            )}
          </div>

          {/* Prompt Input (Full select-text and paste support) */}
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={isProcessing}
            placeholder={
              isProcessing
                ? processingMessage
                : 'Refine with words... e.g. "taper the legs", "make it 6 inches wider"'
            }
            className="w-full bg-transparent text-sm text-stone-900 placeholder-stone-400 focus:outline-none font-normal disabled:opacity-60 select-text"
          />

          {/* Action Buttons */}
          <div className="flex items-center space-x-2 ml-2 flex-shrink-0">
            {/* Undo Button */}
            {canUndo && !isProcessing && (
              <button
                type="button"
                onClick={onUndo}
                className="flex items-center space-x-1 px-2.5 py-1 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                title="Undo last change"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
            )}

            {/* Key / Engine Button */}
            <button
              type="button"
              onClick={onOpenApiKeyModal}
              className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                isKeyConfigured
                  ? 'text-amber-600 hover:bg-amber-50'
                  : 'text-stone-400 hover:text-stone-600 hover:bg-stone-100'
              }`}
              title={isKeyConfigured ? 'Gemini API Connected' : 'Configure Gemini API Key'}
            >
              <Key className="w-3.5 h-3.5" />
            </button>

            {/* Submit / Refine Button */}
            <button
              type="submit"
              disabled={!inputValue.trim() || isProcessing}
              className="flex items-center justify-center px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-200 text-white disabled:text-stone-400 font-medium text-xs tracking-wide rounded-lg shadow-sm transition-all duration-150 active:scale-95 cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Refine</span>
            </button>
          </div>
        </form>
      </div>

      {/* 3. Suggestion Chips */}
      {suggestedFollowUps.length > 0 && !isProcessing && (
        <div className="flex items-center justify-center flex-wrap gap-1.5 mt-2.5 max-w-xl">
          {suggestedFollowUps.slice(0, 4).map((suggestion, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleChipClick(suggestion)}
              className="px-2.5 py-1 bg-white/90 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-full text-[11px] font-medium shadow-xs backdrop-blur-sm transition-all active:scale-95 cursor-pointer flex items-center space-x-1"
            >
              <span className="text-amber-500 font-mono text-[9px]">+</span>
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
