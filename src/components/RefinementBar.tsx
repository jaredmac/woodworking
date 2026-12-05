import React, { useState, useRef, useEffect } from 'react';
import { Undo2, Check, X, Loader2, AlertTriangle, Lightbulb } from 'lucide-react';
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
  const [showUpdatedToast, setShowUpdatedToast] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasProcessingRef = useRef(false);
  const isKeyConfigured = hasApiKey();

  // Clear the prompt input and show a brief one-line confirmation when processing finishes
  useEffect(() => {
    if (wasProcessingRef.current && !isProcessing) {
      setInputValue('');
      if (!errorMessage) {
        setShowUpdatedToast(true);
        const timer = setTimeout(() => setShowUpdatedToast(false), 2500);
        wasProcessingRef.current = isProcessing;
        return () => clearTimeout(timer);
      }
    }
    wasProcessingRef.current = isProcessing;
  }, [isProcessing, errorMessage]);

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
    setInputValue(trimmed);
    onRefine(trimmed);
  };

  const handleChipClick = (suggestion: string) => {
    if (isProcessing) return;
    setInputValue(suggestion);
    onRefine(suggestion);
  };

  return (
    <div className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 w-full max-w-2xl px-3 sm:px-4 flex flex-col items-center pointer-events-auto">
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

      {/* 1. Temporary one-line completion indicator (replaces permanent Craftsman Note card) */}
      {showUpdatedToast && !errorMessage && !isProcessing && (
        <div className="mb-2 px-3 py-1 bg-stone-900/90 border border-stone-700/80 text-stone-100 rounded-full text-[11px] font-medium shadow-md backdrop-blur-sm flex items-center space-x-1.5">
          <Check className="w-3 h-3 text-emerald-400" />
          <span>Updated</span>
        </div>
      )}

      {/* 2. Suggestion Chips Drawer (shown above the fixed bottom input when toggled) */}
      {showSuggestions && suggestedFollowUps.length > 0 && !isProcessing && (
        <div className="w-full flex items-center justify-center flex-wrap gap-1.5 mb-2">
          {suggestedFollowUps.slice(0, 4).map((suggestion, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setShowSuggestions(false);
                handleChipClick(suggestion);
              }}
              className="px-2.5 py-1 bg-white/95 hover:bg-white text-stone-700 hover:text-stone-950 border border-stone-200/90 hover:border-stone-400 rounded-full text-[11px] font-medium shadow-xs backdrop-blur-sm transition-all active:scale-95 cursor-pointer flex items-center space-x-1"
            >
              <span className="text-amber-500 font-mono text-[9px]">+</span>
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}

      {/* 3. Compact Action Pills above the fixed bottom input (Suggestions toggle + Undo) */}
      {!isProcessing && ((suggestedFollowUps.length > 0) || canUndo) && (
        <div className="w-full flex items-center justify-end gap-1.5 mb-1.5">
          {suggestedFollowUps.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSuggestions(prev => !prev)}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-medium border shadow-xs backdrop-blur-sm transition-colors cursor-pointer ${
                showSuggestions
                  ? 'bg-stone-900 text-amber-300 border-stone-900'
                  : 'bg-white/90 hover:bg-white text-stone-600 hover:text-stone-900 border-stone-200/90'
              }`}
              title="Toggle prompt suggestions"
            >
              <Lightbulb className="w-3 h-3" />
              <span>{showSuggestions ? 'Hide Ideas' : 'Ideas'}</span>
            </button>
          )}
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="flex items-center space-x-1 px-2.5 py-1 bg-white/90 hover:bg-white text-stone-600 hover:text-stone-900 border border-stone-200/90 rounded-full text-[11px] font-medium shadow-xs backdrop-blur-sm transition-colors cursor-pointer"
              title="Undo last change"
            >
              <Undo2 className="w-3 h-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* 4. Main Fixed Bottom Prompt Bar (text field + button only) */}
      <div className="w-full bg-white/95 border border-stone-300 hover:border-stone-400 focus-within:border-stone-900 focus-within:ring-2 focus-within:ring-stone-900/20 rounded-xl shadow-xl backdrop-blur-md transition-all duration-150 overflow-hidden select-none">
        <form onSubmit={handleSubmit} className="flex items-center px-3.5 sm:px-4 py-2 sm:py-2.5 gap-2">
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={isProcessing}
            placeholder="Refine your design..."
            className="w-full bg-transparent text-base sm:text-sm text-stone-900 disabled:text-stone-900 placeholder-stone-400 focus:outline-none font-normal select-text"
          />

          <button
            type="submit"
            disabled={!inputValue.trim() || isProcessing}
            className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-200 text-white disabled:text-stone-400 font-medium text-xs tracking-wide rounded-lg shadow-sm transition-all duration-150 active:scale-95 cursor-pointer disabled:cursor-not-allowed flex-shrink-0"
          >
            {isProcessing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Refine</span>
          </button>
        </form>
      </div>
    </div>
  );
};
