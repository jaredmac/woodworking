import { getStudioPasscode, getStudioProxyUrl, hasApiKey } from '../agent/geminiAgent';
import { getAnalyticsUserId } from '../analytics';

export type FeedbackCategory = 'bug' | 'joinery_cutlist' | 'suggestion' | 'general';

export interface FeedbackContext {
  view: 'start' | 'workspace';
  modelName?: string | null;
  exampleId?: string | null;
  species?: string | null;
  partCount?: number | null;
  hasPasscode: boolean;
  viewport?: string;
}

export interface SubmitFeedbackInput {
  category?: FeedbackCategory;
  message: string;
  contact?: string;
  context?: FeedbackContext | null;
  screenshotDataUrl?: string | null;
}

export const FEEDBACK_EMAIL = 'jaredmac@gmail.com';

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: 'Bug / Geometry',
  joinery_cutlist: 'Cut List / Joinery',
  suggestion: 'Suggestion',
  general: 'General',
};

/**
 * Builds a pre-filled mailto: URL as a reliable fallback if the Worker is unreachable or unconfigured.
 */
export function buildFeedbackMailtoUrl(input: SubmitFeedbackInput): string {
  const label = input.category ? (CATEGORY_LABELS[input.category] || 'Feedback') : 'Feedback';
  const subject = `[Woodworking Beta] ${label}`;
  const lines = [
    input.message.trim(),
    '',
    input.contact?.trim() ? `From: ${input.contact.trim()}` : '',
    input.context
      ? `Context: view=${input.context.view}, model=${input.context.modelName || 'none'}, species=${input.context.species || 'none'}, parts=${input.context.partCount ?? 'n/a'}`
      : '',
  ].filter(Boolean);

  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Submits beta feedback to the Cloudflare Worker `/feedback` endpoint.
 */
export async function submitFeedback(input: SubmitFeedbackInput): Promise<{ ok: boolean; saved?: boolean; notified?: boolean }> {
  const proxyUrl = getStudioProxyUrl();
  if (!proxyUrl) {
    throw new Error('Feedback endpoint is not configured.');
  }

  const passcode = getStudioPasscode().trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (passcode) {
    headers['X-Studio-Passcode'] = passcode;
  }

  const response = await fetch(`${proxyUrl}/feedback`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      category: input.category || 'general',
      message: input.message.trim(),
      contact: input.contact?.trim() || undefined,
      user_id: getAnalyticsUserId(),
      screenshotDataUrl: input.screenshotDataUrl || undefined,
      context: input.context
        ? {
            ...input.context,
            hasPasscode: hasApiKey(),
          }
        : undefined,
    }),
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error?.message) errorMessage = data.error.message;
    } catch {
      // Ignore JSON parse errors on error responses
    }
    throw new Error(errorMessage);
  }

  return response.json();
}
