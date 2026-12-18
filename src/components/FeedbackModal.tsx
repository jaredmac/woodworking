import React, { useState, useEffect } from 'react';
import { X, MessageSquare, CheckCircle2, Mail, AlertCircle } from 'lucide-react';
import { useEscapeKey } from '../utils/useEscapeKey';
import {
  FEEDBACK_EMAIL,
  FeedbackCategory,
  FeedbackContext,
  buildFeedbackMailtoUrl,
  submitFeedback,
} from '../utils/feedback';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  context: FeedbackContext;
}

const CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'bug', label: 'Bug / Geometry' },
  { id: 'joinery_cutlist', label: 'Cut List / Joinery' },
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'general', label: 'General' },
];

/** Beta feedback modal capturing category, message, optional contact, and opt-in design context. */
export const FeedbackModal: React.FC<FeedbackModalProps> = ({ isOpen, onClose, context }) => {
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setSubmitted(false);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await submitFeedback({
        category,
        message,
        contact,
        context: includeContext ? context : null,
      });
      setSubmitted(true);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send feedback right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const mailtoHref = buildFeedbackMailtoUrl({
    category,
    message,
    contact,
    context: includeContext ? context : null,
  });

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-stone-200 rounded-2xl shadow-xl overflow-hidden text-left"
      >
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-stone-700" />
            <h2 id="feedback-modal-title" className="text-base font-semibold text-stone-900">
              Beta Feedback
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback modal"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="text-base font-semibold text-stone-900">Thanks for the feedback!</h3>
            <p className="text-xs text-stone-600 max-w-sm mx-auto leading-relaxed">
              Your note has been logged and sent directly to Jared. Every bug report and workflow suggestion helps shape the tool.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-stone-900 hover:bg-stone-800 text-white transition-colors cursor-pointer"
              >
                Back to Workshop
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500 mb-2">
                Category
              </label>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors cursor-pointer ${
                      category === cat.id
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="feedback-message" className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500 mb-1.5">
                What happened or what would help?
              </label>
              <textarea
                id="feedback-message"
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="What were you trying to do, and what happened?"
                className="w-full px-3 py-2 text-xs text-stone-900 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-400 resize-y"
              />
            </div>

            <div>
              <label htmlFor="feedback-contact" className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500 mb-1.5">
                Name or Email <span className="font-normal normal-case text-stone-400">(optional, if you'd like a reply)</span>
              </label>
              <input
                id="feedback-contact"
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="e.g. Alex · alex@example.com"
                className="w-full px-3 py-2 text-xs text-stone-900 bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-stone-900/15 focus:border-stone-400"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-stone-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
                className="mt-0.5 rounded border-stone-300 text-stone-900 focus:ring-stone-900"
              />
              <span>
                Include current design context
                {context.modelName ? ` (“${context.modelName}”)` : ''} and app state to help diagnose issues.
              </span>
            </label>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <span>Could not submit directly ({error}). You can send it via email instead:</span>
                </div>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-red-200 text-red-900 font-medium hover:bg-red-100/60 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open in Email ({FEEDBACK_EMAIL})</span>
                </a>
              </div>
            )}

            <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-3">
              <a
                href={mailtoHref}
                className="text-[11px] text-stone-500 hover:text-stone-800 hover:underline inline-flex items-center gap-1"
              >
                <Mail className="w-3 h-3" />
                <span>Or email {FEEDBACK_EMAIL}</span>
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !message.trim()}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-stone-900 hover:bg-stone-800 text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Sending...' : 'Send Feedback'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
