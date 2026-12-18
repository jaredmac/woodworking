/**
 * Cloudflare Worker proxy for Jared MacDonald Woodworking.
 * Keeps `GEMINI_API_KEY` on the server side while gating tester access with `STUDIO_PASSCODE`.
 *
 * Secrets (set via `npx wrangler secret put`):
 *   - GEMINI_API_KEY        (required)
 *   - STUDIO_PASSCODE       (required; comma-separated passcodes, e.g. BETA-MIKE,BETA-SARAH)
 *   - RESEND_API_KEY        (optional; sends feedback notification emails via Resend)
 *   - FEEDBACK_NOTIFY_EMAIL (optional; defaults to jaredmac@gmail.com)
 *   - RESEND_FROM_EMAIL     (optional; defaults to onboarding@resend.dev)
 *   - FEEDBACK_WEBHOOK_URL  (optional; Discord/Slack/webhook URL for feedback notifications)
 *
 * Optional Vars (wrangler.toml [vars] or secrets):
 *   - DAILY_LIMIT_PER_PASSCODE (optional; default 40 /generate calls per UTC day; 0 = unlimited)
 *   - DAILY_GLOBAL_LIMIT       (optional; default 200 /generate calls per UTC day; 0 = unlimited)
 *
 * Bindings (wrangler.toml or Cloudflare Dashboard):
 *   - ANALYTICS_DB (or DB) — D1 database binding for storing beta feedback & per-passcode API usage
 */

const ALLOWED_ORIGINS = new Set([
  'https://jaredmac.github.io',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
]);

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://jaredmac.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Studio-Passcode',
    'Vary': 'Origin',
  };
}

function jsonResponse(body, status, request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(request),
    },
  });
}

const VALID_FEEDBACK_CATEGORIES = new Set([
  'bug',
  'joinery_cutlist',
  'suggestion',
  'general',
]);

async function handleFeedback(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: { message: 'Invalid JSON request body.' } }, 400, request);
  }

  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return jsonResponse({ error: { message: 'Feedback message is required.' } }, 400, request);
  }
  if (message.length > 4000) {
    return jsonResponse({ error: { message: 'Feedback message is too long (max 4000 characters).' } }, 400, request);
  }

  const rawCategory = typeof body?.category === 'string' ? body.category.trim() : 'general';
  const category = VALID_FEEDBACK_CATEGORIES.has(rawCategory) ? rawCategory : 'general';
  const contact = typeof body?.contact === 'string' ? body.contact.trim().slice(0, 200) : '';
  const userId = typeof body?.user_id === 'string' ? body.user_id.trim().slice(0, 100) : '';
  const contextJson = body?.context && typeof body.context === 'object'
    ? JSON.stringify(body.context).slice(0, 4000)
    : null;
  const hasPasscode = Boolean((request.headers.get('X-Studio-Passcode') || '').trim());
  const createdAt = new Date().toISOString();

  let savedToDb = false;
  let notified = false;
  const db = env.ANALYTICS_DB || env.DB;

  if (db) {
    try {
      await db.prepare(
        `CREATE TABLE IF NOT EXISTS feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          category TEXT NOT NULL,
          message TEXT NOT NULL,
          contact TEXT,
          user_id TEXT,
          context_json TEXT,
          has_passcode INTEGER NOT NULL DEFAULT 0
        )`
      ).run();

      await db.prepare(
        `INSERT INTO feedback (created_at, category, message, contact, user_id, context_json, has_passcode)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      )
        .bind(createdAt, category, message, contact || null, userId || null, contextJson, hasPasscode ? 1 : 0)
        .run();

      savedToDb = true;
    } catch (err) {
      console.error('Failed to store feedback in D1:', err);
    }
  }

  const summaryLines = [
    `Category: ${category}`,
    `Contact: ${contact || '(anonymous)'}`,
    `Passcode present: ${hasPasscode ? 'yes' : 'no'}`,
    `Time: ${createdAt}`,
    '',
    message,
    contextJson ? `\nContext:\n${contextJson}` : '',
  ].filter((line) => line !== undefined);
  const summaryText = summaryLines.join('\n');

  if (env.RESEND_API_KEY) {
    const toEmail = (env.FEEDBACK_NOTIFY_EMAIL || 'jaredmac@gmail.com').trim();
    const fromEmail = (env.RESEND_FROM_EMAIL || 'Woodworking Beta <onboarding@resend.dev>').trim();
    try {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject: `[Woodworking Beta Feedback] ${category}${contact ? ` from ${contact}` : ''}`,
          text: summaryText,
        }),
      });
      if (resendRes.ok) {
        notified = true;
      } else {
        console.error('Resend notification failed:', resendRes.status, await resendRes.text());
      }
    } catch (err) {
      console.error('Resend notification error:', err);
    }
  }

  if (env.FEEDBACK_WEBHOOK_URL) {
    try {
      const hookRes = await fetch(env.FEEDBACK_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `**Woodworking Beta Feedback (${category})**\n${summaryText}`,
          content: `**Woodworking Beta Feedback (${category})**\n${summaryText}`,
          category,
          message,
          contact: contact || null,
          created_at: createdAt,
        }),
      });
      if (hookRes.ok) {
        notified = true;
      } else {
        console.error('Webhook notification failed:', hookRes.status);
      }
    } catch (err) {
      console.error('Webhook notification error:', err);
    }
  }

  if (!savedToDb && !notified) {
    return jsonResponse(
      { error: { message: 'Feedback backend is not configured yet.' } },
      503,
      request
    );
  }

  return jsonResponse({ ok: true, saved: savedToDb, notified }, 201, request);
}

const DEFAULT_DAILY_LIMIT_PER_PASSCODE = 40;
const DEFAULT_DAILY_GLOBAL_LIMIT = 200;

function parseLimit(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

async function ensureApiUsageTable(db) {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS api_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      day_utc TEXT NOT NULL,
      passcode TEXT NOT NULL,
      model TEXT NOT NULL,
      status INTEGER NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      candidates_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0
    )`
  ).run();
}

async function checkUsageLimits(db, passcode, dayUtc, env) {
  const perPasscodeLimit = parseLimit(env.DAILY_LIMIT_PER_PASSCODE, DEFAULT_DAILY_LIMIT_PER_PASSCODE);
  const globalLimit = parseLimit(env.DAILY_GLOBAL_LIMIT, DEFAULT_DAILY_GLOBAL_LIMIT);

  await ensureApiUsageTable(db);

  if (perPasscodeLimit > 0) {
    const row = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM api_usage WHERE day_utc = ?1 AND passcode = ?2 AND status < 500`
    )
      .bind(dayUtc, passcode)
      .first();
    if ((row?.cnt ?? 0) >= perPasscodeLimit) {
      return {
        allowed: false,
        message: `Daily beta limit reached (${perPasscodeLimit} AI requests/day for this passcode). Limits reset at 00:00 UTC — email jaredmac@gmail.com if you need more today.`,
      };
    }
  }

  if (globalLimit > 0) {
    const row = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM api_usage WHERE day_utc = ?1 AND status < 500`
    )
      .bind(dayUtc)
      .first();
    if ((row?.cnt ?? 0) >= globalLimit) {
      return {
        allowed: false,
        message: 'Daily studio capacity reached. Please try again tomorrow (00:00 UTC) or email jaredmac@gmail.com.',
      };
    }
  }

  return { allowed: true };
}

async function logApiUsage(db, { createdAt, dayUtc, passcode, model, status, responseText }) {
  let promptTokens = 0;
  let candidatesTokens = 0;
  let totalTokens = 0;
  try {
    const parsed = JSON.parse(responseText);
    const meta = parsed?.usageMetadata;
    if (meta && typeof meta === 'object') {
      promptTokens = Number(meta.promptTokenCount) || 0;
      candidatesTokens = Number(meta.candidatesTokenCount) || 0;
      totalTokens = Number(meta.totalTokenCount) || (promptTokens + candidatesTokens);
    }
  } catch {
    // Ignore non-JSON upstream responses
  }

  try {
    await ensureApiUsageTable(db);
    await db.prepare(
      `INSERT INTO api_usage (created_at, day_utc, passcode, model, status, prompt_tokens, candidates_tokens, total_tokens)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
    )
      .bind(createdAt, dayUtc, passcode, model, status, promptTokens, candidatesTokens, totalTokens)
      .run();
  } catch (err) {
    console.error('Failed to log api_usage in D1:', err);
  }
}

async function handleAnalytics(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: { message: 'Invalid JSON request body.' } }, 400, request);
  }

  const userId = typeof body?.user_id === 'string' ? body.user_id.trim().slice(0, 100) : '';
  const eventType = typeof body?.event_type === 'string' ? body.event_type.trim().slice(0, 64) : '';
  const projectId = typeof body?.project_id === 'string' ? body.project_id.trim().slice(0, 120) : null;

  if (!userId || !eventType) {
    return jsonResponse({ error: { message: 'user_id and event_type are required.' } }, 400, request);
  }

  const db = env.ANALYTICS_DB || env.DB;
  if (!db) {
    return jsonResponse({ ok: true, stored: false }, 202, request);
  }

  try {
    await db.prepare(
      `CREATE TABLE IF NOT EXISTS analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        user_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        project_id TEXT
      )`
    ).run();

    await db.prepare(
      `INSERT INTO analytics_events (created_at, user_id, event_type, project_id)
       VALUES (?1, ?2, ?3, ?4)`
    )
      .bind(new Date().toISOString(), userId, eventType, projectId || null)
      .run();

    return jsonResponse({ ok: true, stored: true }, 201, request);
  } catch (err) {
    console.error('Failed to store analytics event in D1:', err);
    return jsonResponse({ error: { message: 'Failed to store analytics event.' } }, 500, request);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);

    // Public beta feedback endpoint (works with or without a studio passcode)
    if (request.method === 'POST' && url.pathname === '/feedback') {
      return handleFeedback(request, env);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: { message: 'Worker GEMINI_API_KEY secret is not configured.' } }, 500, request);
    }

    // Require studio passcode on every AI request (fail closed if misconfigured)
    if (!env.STUDIO_PASSCODE) {
      return jsonResponse({ error: { message: 'Worker STUDIO_PASSCODE secret is not configured.' } }, 500, request);
    }
    const validPasscodes = env.STUDIO_PASSCODE
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const provided = (request.headers.get('X-Studio-Passcode') || '').trim();
    if (!provided || !validPasscodes.includes(provided)) {
      return jsonResponse({ error: { message: 'Invalid studio passcode.' } }, 401, request);
    }

    // 0. Anonymous beta analytics events
    if (request.method === 'POST' && url.pathname === '/analytics') {
      return handleAnalytics(request, env);
    }

    // 1. List authorized Gemini models (also used by the app's Test button)
    if (request.method === 'GET' && url.pathname === '/models') {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(env.GEMINI_API_KEY)}`
      );
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
      });
    }

    // 2. Proxy generateContent requests
    if (request.method === 'POST' && url.pathname === '/generate') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: { message: 'Invalid JSON request body.' } }, 400, request);
      }

      const model = typeof body?.model === 'string' ? body.model.trim() : '';
      if (!model || !/^[a-zA-Z0-9._-]+$/.test(model)) {
        return jsonResponse({ error: { message: 'Invalid model name.' } }, 400, request);
      }

      const nowIso = new Date().toISOString();
      const dayUtc = nowIso.slice(0, 10);
      const db = env.ANALYTICS_DB || env.DB;

      if (db) {
        try {
          const limitCheck = await checkUsageLimits(db, provided, dayUtc, env);
          if (!limitCheck.allowed) {
            return jsonResponse(
              { error: { code: 'BETA_LIMIT_REACHED', message: limitCheck.message } },
              429,
              request
            );
          }
        } catch (err) {
          console.error('Usage limit check failed (allowing request):', err);
        }
      }

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body.payload || {}),
        }
      );

      const text = await upstream.text();
      if (db) {
        await logApiUsage(db, {
          createdAt: nowIso,
          dayUtc,
          passcode: provided,
          model,
          status: upstream.status,
          responseText: text,
        });
      }

      return new Response(text, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
      });
    }

    return jsonResponse({ error: { message: 'Not found' } }, 404, request);
  },
};
