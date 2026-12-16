/**
 * Cloudflare Worker proxy for Jared MacDonald Woodworking.
 * Keeps `GEMINI_API_KEY` on the server side while gating tester access with `STUDIO_PASSCODE`.
 *
 * Secrets (set via `npx wrangler secret put`):
 *   - GEMINI_API_KEY   (required)
 *   - STUDIO_PASSCODE  (required; requests must send matching X-Studio-Passcode header)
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

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse({ error: { message: 'Worker GEMINI_API_KEY secret is not configured.' } }, 500, request);
    }

    // Require studio passcode on every request (fail closed if misconfigured)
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

    const url = new URL(request.url);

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
