/**
 * Cloudflare Worker proxy for Jared MacDonald Woodworking.
 * Keeps `GEMINI_API_KEY` on the server side while gating tester access with `STUDIO_PASSCODE`.
 *
 * Secrets (set via `npx wrangler secret put`):
 *   - GEMINI_API_KEY        (required)
 *   - STUDIO_PASSCODE       (required; requests must send matching X-Studio-Passcode header)
 *   - RESEND_API_KEY        (optional; sends feedback notification emails via Resend)
 *   - FEEDBACK_NOTIFY_EMAIL (optional; defaults to jaredmac@gmail.com)
 *   - RESEND_FROM_EMAIL     (optional; defaults to onboarding@resend.dev)
 *   - FEEDBACK_WEBHOOK_URL  (optional; Discord/Slack/webhook URL for feedback notifications)
 *
 * Bindings (wrangler.toml):
 *   - DB (optional D1 database binding for storing beta feedback)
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

  if (env.DB) {
    try {
      await env.DB.prepare(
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

      await env.DB.prepare(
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

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body.payload || {}),
        }
      );

      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
      });
    }

    return jsonResponse({ error: { message: 'Not found' } }, 404, request);
  },
};
