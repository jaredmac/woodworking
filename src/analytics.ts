import { getStudioPasscode, getStudioProxyUrl } from './agent/geminiAgent';

const USER_ID_KEY = 'woodworking_analytics_user_id';

export type AnalyticsEvent =
  | 'app_opened'
  | 'project_generated'
  | 'project_refined'
  | 'cut_list_opened'
  | 'shopping_list_opened'
  | 'render_generated'
  | 'exploded_view_opened'
  | 'project_saved'
  | 'project_exported'
  | 'ai_error'
  | 'validation_warning';

let memoryUserId: string | null = null;
let appOpenedTracked = false;

function generateAnonymousId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Returns (or creates and persists) a random anonymous browser identifier.
 */
export function getAnalyticsUserId(): string {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      let userId = localStorage.getItem(USER_ID_KEY);
      if (!userId) {
        userId = generateAnonymousId();
        localStorage.setItem(USER_ID_KEY, userId);
      }
      return userId;
    }
  } catch (_) {}

  if (!memoryUserId) {
    memoryUserId = generateAnonymousId();
  }
  return memoryUserId;
}

/**
 * Sends a lightweight anonymous analytics event to the Cloudflare Worker `/analytics` endpoint.
 * Silently no-ops if no studio passcode is configured and never throws on network failures.
 */
export async function trackEvent(
  eventType: AnalyticsEvent,
  projectId?: string | null,
  passcodeOverride?: string
): Promise<void> {
  const passcode = (passcodeOverride ?? getStudioPasscode()).trim();
  if (!passcode) return;

  try {
    const endpoint = `${getStudioProxyUrl()}/analytics`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Studio-Passcode': passcode
      },
      body: JSON.stringify({
        user_id: getAnalyticsUserId(),
        event_type: eventType,
        project_id: projectId ?? null
      }),
      keepalive: true
    });

    if (!response.ok) {
      console.warn('Analytics request failed', response.status);
    }
  } catch (error) {
    console.warn('Analytics logging failed', error);
  }
}

/**
 * Tracks `app_opened` at most once per session once a studio passcode is available.
 */
export function trackAppOpenedOnce(): void {
  if (appOpenedTracked) return;
  const passcode = getStudioPasscode().trim();
  if (!passcode) return;
  appOpenedTracked = true;
  void trackEvent('app_opened', null, passcode);
}

/**
 * Resets session-level analytics state (intended for unit tests).
 */
export function resetAnalyticsSessionForTests(): void {
  appOpenedTracked = false;
  memoryUserId = null;
}
