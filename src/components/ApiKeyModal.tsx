import React, { useState } from 'react';
import { Key, Check, X, ExternalLink, AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';
import {
  getApiKey,
  setApiKey,
  testGeminiApiKey,
  getStudioProxyUrl,
  getStudioPasscode,
  setStudioPasscode,
  testStudioPasscode
} from '../agent/geminiAgent';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeySaved?: () => void;
}

/** Modal dialog for entering and testing a Studio Passcode or personal Gemini API key. */
export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, onKeySaved }) => {
  const hasProxy = Boolean(getStudioProxyUrl());
  const [mode, setMode] = useState<'studio' | 'personal'>(() => (hasProxy && !getApiKey() ? 'studio' : 'personal'));
  const [passcodeInput, setPasscodeInput] = useState(getStudioPasscode());
  const [keyInput, setKeyInput] = useState(getApiKey());
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const activeValue = mode === 'studio' ? passcodeInput : keyInput;

  const handleTest = async () => {
    if (!activeValue.trim()) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = mode === 'studio'
        ? await testStudioPasscode(passcodeInput.trim())
        : await testGeminiApiKey(keyInput.trim());
      if (res.valid) {
        setTestResult({
          success: true,
          message: mode === 'studio'
            ? `Studio passcode verified! Connected to ${res.modelName || 'Gemini 3.8 Flash'}.`
            : `Valid Gemini API key! Connected to ${res.modelName || 'Gemini 3.8 Flash'}.`
        });
      } else {
        setTestResult({ success: false, message: res.error || 'Connection failed.' });
      }
    } catch (err: any) {
      setTestResult({ success: false, message: err?.message || 'Network test failed' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'studio') {
      setStudioPasscode(passcodeInput.trim());
    } else {
      setApiKey(keyInput.trim());
    }
    setSavedSuccess(true);
    if (onKeySaved) onKeySaved();
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 800);
  };

  const handleClear = () => {
    if (mode === 'studio') {
      setStudioPasscode('');
      setPasscodeInput('');
    } else {
      setApiKey('');
      setKeyInput('');
    }
    setTestResult(null);
    if (onKeySaved) onKeySaved();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
    >
      <div
        className="relative w-full max-w-md bg-stone-900 border border-stone-800 text-stone-200 rounded-xl shadow-2xl p-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 p-1.5 text-stone-400 hover:text-stone-100 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center space-x-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            {mode === 'studio' ? <ShieldCheck className="w-5 h-5" /> : <Key className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="font-serif text-lg font-medium text-stone-100">
              {mode === 'studio' ? 'Studio Access' : 'Gemini API Key'}
            </h3>
            <p className="text-xs text-stone-400">
              Powers AI furniture generation and conversational refinement
            </p>
          </div>
        </div>

        {/* Mode Switcher when Studio Proxy is configured */}
        {hasProxy && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-stone-950 border border-stone-800 rounded-lg mb-4 text-xs">
            <button
              type="button"
              onClick={() => { setMode('studio'); setTestResult(null); }}
              className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                mode === 'studio' ? 'bg-stone-800 text-amber-300' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Studio Passcode
            </button>
            <button
              type="button"
              onClick={() => { setMode('personal'); setTestResult(null); }}
              className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                mode === 'personal' ? 'bg-stone-800 text-amber-300' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Own Gemini Key
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="gemini-key-input" className="block text-xs font-mono uppercase tracking-wider text-stone-400">
                {mode === 'studio' ? 'Studio Passcode' : 'Google AI Studio API Key'}
              </label>
              <button
                type="button"
                onClick={handleTest}
                disabled={isTesting || !activeValue.trim()}
                className="text-xs text-amber-400 hover:text-amber-300 disabled:text-stone-600 font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Testing...</span>
                  </>
                ) : (
                  <span>{mode === 'studio' ? 'Verify Passcode' : 'Test Key'}</span>
                )}
              </button>
            </div>

            <input
              id="gemini-key-input"
              type="password"
              value={activeValue}
              onChange={(e) => {
                if (mode === 'studio') setPasscodeInput(e.target.value);
                else setKeyInput(e.target.value);
                setTestResult(null);
              }}
              placeholder={mode === 'studio' ? 'Enter studio passcode...' : 'AIzaSy...'}
              className="w-full px-3.5 py-2.5 bg-stone-950 border border-stone-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-lg text-base sm:text-sm font-mono text-stone-100 placeholder-stone-600 focus:outline-none transition-all"
            />

            {testResult && (
              <div className={`mt-2 p-2.5 rounded-lg text-xs flex items-start space-x-2 ${
                testResult.success
                  ? 'bg-emerald-950/60 border border-emerald-800 text-emerald-300'
                  : 'bg-rose-950/60 border border-rose-800 text-rose-300'
              }`}>
                {testResult.success ? (
                  <Check className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{testResult.message}</span>
              </div>
            )}

            {mode === 'studio' ? (
              <p className="mt-2 text-[11px] text-stone-400 leading-relaxed">
                Uses the studio's shared Gemini connection via secure proxy. Stored locally in your browser.
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-stone-400 leading-relaxed">
                Stored locally in your browser. Get a free API key at{' '}
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-400 hover:underline inline-flex items-center gap-0.5"
                >
                  Google AI Studio <ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                </a>.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            {activeValue ? (
              <button
                type="button"
                onClick={handleClear}
                className="text-xs text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
              >
                {mode === 'studio' ? 'Clear Passcode' : 'Clear Key'}
              </button>
            ) : <span />}

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-stone-400 hover:text-stone-200 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex items-center space-x-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-stone-950 font-medium text-xs rounded-lg shadow transition-all cursor-pointer"
              >
                {savedSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <span>{mode === 'studio' ? 'Save Passcode' : 'Save Key'}</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
