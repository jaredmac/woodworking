import React, { useState, useEffect } from 'react';
import { X, Copy, Check, Trash2, AlertTriangle } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';
import {
  GeminiDebugEntry,
  getGeminiDebugEntries,
  clearGeminiDebugEntries,
} from '../utils/debugLog';

interface DebugLogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Debug-only modal for inspecting raw Gemini ===BLUEPRINT===, ===SCRIPT===, and ===META=== responses. */
export const DebugLogModal: React.FC<DebugLogModalProps> = ({ isOpen, onClose }) => {
  const [entries, setEntries] = useState<GeminiDebugEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'all' | 'blueprint' | 'script' | 'meta' | 'raw'>('all');
  const [copied, setCopied] = useState(false);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const list = getGeminiDebugEntries();
    setEntries(list);
    setSelectedId((prev) => (prev && list.some((e) => e.id === prev) ? prev : list[0]?.id || null));
  }, [isOpen]);

  if (!isOpen) return null;

  const selected = entries.find((e) => e.id === selectedId) || entries[0] || null;

  const handleClear = () => {
    clearGeminiDebugEntries();
    setEntries([]);
    setSelectedId(null);
  };

  const getCopyPayload = (entry: GeminiDebugEntry): string => {
    if (activeSection === 'blueprint') return entry.blueprint || '(empty)';
    if (activeSection === 'script') return entry.script || '(empty)';
    if (activeSection === 'meta') return entry.meta || '(empty)';
    if (activeSection === 'raw') return entry.rawText || '(empty)';
    return [
      `Prompt (${entry.kind}): ${entry.prompt}`,
      `Model: ${entry.model}`,
      `Timestamp: ${entry.timestamp}`,
      entry.error ? `Error: ${entry.error}` : '',
      entry.validationIssues.length > 0
        ? `Validation Issues:\n- ${entry.validationIssues.join('\n- ')}`
        : '',
      '',
      '===BLUEPRINT===',
      entry.blueprint || '(empty)',
      '',
      '===SCRIPT===',
      entry.script || '(empty)',
      '',
      '===META===',
      entry.meta || '(empty)',
    ]
      .filter((line) => line !== undefined)
      .join('\n');
  };

  const handleCopy = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(getCopyPayload(selected));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {}
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-stone-900/40 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white border-0 sm:border sm:border-stone-200 w-full max-w-5xl h-[100dvh] sm:h-[min(86dvh,780px)] rounded-none sm:rounded-xl shadow-2xl flex flex-col min-h-0 overflow-hidden text-stone-900"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-start justify-between gap-3 bg-[#faf9f5] flex-shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
              Gemini Debug Inspector
            </h2>
            <p className="text-xs text-stone-500 font-sans mt-0.5">
              Captured Blueprint, Script, Meta, and validation logs ({entries.length} saved)
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {selected && (
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 flex items-center space-x-1.5 px-3 bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-stone-500" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="h-8 flex items-center space-x-1.5 px-3 bg-white hover:bg-rose-50 text-rose-700 border border-stone-300 hover:border-rose-200 rounded-lg text-xs font-medium transition shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close debug inspector"
              className="h-8 w-8 flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {entries.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-stone-500 text-center">
            No Gemini responses captured yet. Generate or refine a piece to inspect its Blueprint, Script, and Meta messages here.
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
            {/* Left List */}
            <div className="sm:w-72 border-b sm:border-b-0 sm:border-r border-stone-200 bg-[#faf9f5]/50 overflow-y-auto flex-shrink-0 max-h-44 sm:max-h-none divide-y divide-stone-100">
              {entries.map((entry) => {
                const isSelected = selected?.id === entry.id;
                const hasWarning = Boolean(entry.error) || entry.validationIssues.length > 0;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-stone-900 text-white' : 'hover:bg-stone-100 text-stone-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
                      <span className={isSelected ? 'text-amber-300' : 'text-stone-500'}>
                        {entry.kind}
                      </span>
                      <span className="flex items-center gap-1">
                        {hasWarning && (
                          <AlertTriangle className={`w-3 h-3 ${isSelected ? 'text-amber-300' : 'text-amber-600'}`} />
                        )}
                        <span className={isSelected ? 'text-stone-300' : 'text-stone-400'}>
                          {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </span>
                    </div>
                    <div className="text-xs font-medium truncate mt-0.5">
                      {entry.prompt || '(no prompt)'}
                    </div>
                    <div className={`text-[10px] font-mono truncate mt-0.5 ${isSelected ? 'text-stone-400' : 'text-stone-400'}`}>
                      {entry.model}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Detail */}
            {selected && (
              <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
                <div className="px-4 py-2 border-b border-stone-200 bg-[#faf9f5]/40 flex items-center gap-1.5 text-xs overflow-x-auto flex-shrink-0">
                  {(['all', 'blueprint', 'script', 'meta', 'raw'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveSection(tab)}
                      className={`px-3 py-1 rounded-md font-medium capitalize transition cursor-pointer ${
                        activeSection === tab
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900 hover:bg-stone-200/50'
                      }`}
                    >
                      {tab === 'all' ? 'All Sections' : tab}
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
                  {(selected.error || selected.validationIssues.length > 0) && (
                    <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 space-y-1">
                      <div className="font-mono text-[10px] uppercase tracking-wider font-semibold">
                        Validation / Eval Issues
                      </div>
                      {selected.error && <p className="font-mono">{selected.error}</p>}
                      {selected.validationIssues.map((w, i) => (
                        <p key={i} className="font-mono">• {w}</p>
                      ))}
                    </div>
                  )}

                  {(activeSection === 'all' || activeSection === 'blueprint') && (
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-wider text-stone-500 mb-1.5 font-semibold">
                        ===BLUEPRINT===
                      </div>
                      <pre className="p-3 rounded-lg bg-[#faf9f5] border border-stone-200 whitespace-pre-wrap font-mono text-stone-800 leading-relaxed overflow-x-auto">
                        {selected.blueprint || '(none)'}
                      </pre>
                    </div>
                  )}

                  {(activeSection === 'all' || activeSection === 'script') && (
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-wider text-stone-500 mb-1.5 font-semibold">
                        ===SCRIPT===
                      </div>
                      <pre className="p-3 rounded-lg bg-[#faf9f5] border border-stone-200 whitespace-pre-wrap font-mono text-stone-800 leading-relaxed overflow-x-auto">
                        {selected.script || '(none)'}
                      </pre>
                    </div>
                  )}

                  {(activeSection === 'all' || activeSection === 'meta') && (
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-wider text-stone-500 mb-1.5 font-semibold">
                        ===META===
                      </div>
                      <pre className="p-3 rounded-lg bg-[#faf9f5] border border-stone-200 whitespace-pre-wrap font-mono text-stone-800 leading-relaxed overflow-x-auto">
                        {selected.meta || '(none)'}
                      </pre>
                    </div>
                  )}

                  {activeSection === 'raw' && (
                    <div>
                      <div className="font-mono text-[11px] uppercase tracking-wider text-stone-500 mb-1.5 font-semibold">
                        Raw Response
                      </div>
                      <pre className="p-3 rounded-lg bg-[#faf9f5] border border-stone-200 whitespace-pre-wrap font-mono text-stone-800 leading-relaxed overflow-x-auto">
                        {selected.rawText || '(empty)'}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
