import React, { useState } from 'react';
import { Check, X, AlertCircle, Loader2 } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';
import {
  getStudioPasscode,
  setStudioPasscode,
  testStudioPasscode
} from '../agent/geminiAgent';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeySaved?: () => void;
}

/** Modal dialog for entering and verifying a Studio Passcode. */
export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ isOpen, onClose, onKeySaved }) => {
  const [passcodeInput, setPasscodeInput] = useState(getStudioPasscode());
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcodeInput.trim();
    if (!trimmed) {
      setStudioPasscode('');
      if (onKeySaved) onKeySaved();
      onClose();
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testStudioPasscode(trimmed);
      if (res.valid) {
        setStudioPasscode(trimmed);
        setSavedSuccess(true);
        if (onKeySaved) onKeySaved();
        setTimeout(() => {
          setSavedSuccess(false);
          onClose();
        }, 500);
      } else {
        setTestResult({
          success: false,
          message: res.error || 'Invalid passcode.'
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Verification failed due to a network error.'
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleClear = () => {
    setStudioPasscode('');
    setPasscodeInput('');
    setTestResult(null);
    if (onKeySaved) onKeySaved();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-stone-900/40 backdrop-blur-sm"
    >
      <div
        className="relative w-full max-w-md bg-white border border-stone-200 text-stone-900 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-start justify-between gap-3 bg-[#faf9f5]">
          <div className="min-w-0">
            <h3 className="font-serif text-lg sm:text-xl font-normal text-stone-900">
              Passcode
            </h3>
            <p className="text-xs text-stone-600 font-sans mt-0.5">
              Enter your passcode to generate and refine designs
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 flex items-center justify-center text-stone-400 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition cursor-pointer flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-4">
          <div>
            <label htmlFor="studio-passcode-input" className="block mb-1.5 text-[11px] font-sans font-medium uppercase tracking-[0.04em] text-stone-500">
              Passcode
            </label>

            <input
              id="studio-passcode-input"
              type="password"
              autoFocus
              value={passcodeInput}
              onChange={(e) => {
                setPasscodeInput(e.target.value);
                setTestResult(null);
              }}
              placeholder="Enter passcode..."
              className="w-full px-3.5 py-2.5 bg-white border border-stone-300 focus:border-stone-900 focus:ring-2 focus:ring-stone-900/15 rounded-lg text-base sm:text-sm font-mono text-stone-900 placeholder-stone-400 focus:outline-none transition-all"
            />

            {testResult && (
              <div className={`mt-2.5 p-2.5 rounded-lg text-xs flex items-start space-x-2 border ${
                testResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                {testResult.success ? (
                  <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{testResult.message}</span>
              </div>
            )}

            <p className="mt-2.5 text-xs text-stone-600 leading-relaxed">
              In private beta, email{' '}
              <a
                href="mailto:jaredmac@gmail.com"
                className="text-stone-800 hover:text-stone-900 underline"
              >
                jaredmac@gmail.com
              </a>{' '}
              to request a passcode, or close this to keep exploring the example models. Beta analytics: anonymous feature usage only. No prompts, designs, or personal info are collected.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2">
            {passcodeInput ? (
              <button
                type="button"
                onClick={handleClear}
                className="text-xs text-rose-600 hover:text-rose-700 transition-colors cursor-pointer"
              >
                Clear Passcode
              </button>
            ) : <span />}

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isTesting}
                className="flex items-center space-x-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white font-medium text-xs rounded-lg shadow-sm transition-all cursor-pointer"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : savedSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved!</span>
                  </>
                ) : (
                  <span>Save Passcode</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
