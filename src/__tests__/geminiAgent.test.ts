import test from 'node:test';
import assert from 'node:assert/strict';

import tableSpecJson from '../specs/table.json';
import { FurnitureSpec } from '../types/furniture';
import {
  getApiKey,
  setApiKey,
  hasApiKey,
  setStudioPasscode,
  getStudioPasscode,
  testStudioPasscode,
  generateFurnitureModel,
  refineFurnitureModel,
  testGeminiApiKey,
  applyUnrequestedChamferGuard
} from '../agent/geminiAgent';
import {
  canUpdateExample,
  clearGeminiDebugEntries,
  extractEnvelopeSections,
  getGeminiDebugEntries,
  isDebugModeEnabled,
  recordGeminiDebugEntry
} from '../utils/debugLog';
import {
  getAnalyticsUserId,
  resetAnalyticsSessionForTests,
  trackAppOpenedOnce,
  trackEvent
} from '../analytics';

function withMockBrowserEnv(fn: (calls: { url: string; body?: any }[]) => Promise<void>) {
  const prevWindow = (globalThis as any).window;
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  };

  (globalThis as any).window = {};
  (globalThis as any).localStorage = mockStorage;

  const calls: { url: string; body?: any }[] = [];
  return fn(calls).finally(() => {
    (globalThis as any).window = prevWindow;
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  });
}

test('geminiAgent: setApiKey/getApiKey/hasApiKey manage storage cleanly', async () => {
  await withMockBrowserEnv(async () => {
    assert.equal(hasApiKey(), false);
    setApiKey('  "test-key-123"  ');
    assert.equal(getApiKey(), 'test-key-123');
    assert.equal(hasApiKey(), true);
    setApiKey('');
    assert.equal(hasApiKey(), false);
  });
});

test('geminiAgent: filters thought blocks, retries 400 thinkingConfig, and falls back across models on 404', async () => {
  await withMockBrowserEnv(async (calls) => {
    setApiKey('valid-key-abc');

    const modelPayload = {
      spec: {
        name: 'Custom Walnut Side Table',
        units: 'in',
        parts: [
          { id: 'top', role: 'top', origin: [0, 0, 24], size: [20, 20, 1], shape: 'box' },
          { id: 'leg_1', role: 'leg', origin: [2, 2, 0], size: [2, 2, 24], shape: 'box' }
        ]
      },
      species: 'walnut',
      craftsmanNote: 'Built a compact walnut side table.'
    };

    let generateCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });

      if (url.includes('/v1beta/models?')) {
        return new Response(JSON.stringify({
          models: [
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] }
          ]
        }), { status: 200 });
      }

      generateCalls++;
      if (generateCalls === 1) {
        // First model rejects thinkingConfig with 400
        return new Response(JSON.stringify({ error: { message: 'Unknown field thinkingConfig' } }), { status: 400 });
      }
      if (generateCalls === 2) {
        // Retry without thinkingConfig returns 404 -> falls back to next model
        return new Response(JSON.stringify({ error: { message: 'Model no longer available' } }), { status: 404 });
      }
      // Next model succeeds with a thought block followed by the real JSON block
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [
              { thought: true, text: 'Let me think about dimensions...' },
              { text: JSON.stringify(modelPayload) }
            ]
          }
        }]
      }), { status: 200 });
    }) as typeof fetch;

    const res = await generateFurnitureModel('Build a walnut side table', 'walnut');
    assert.equal(res.isAIGenerated, true);
    assert.equal(res.species, 'walnut');
    assert.equal(res.spec.name, 'Custom Walnut Side Table');
    assert.equal(res.craftsmanNote, 'Built a compact walnut side table.');
    assert.ok(calls.some(c => c.body?.generationConfig?.thinkingConfig), 'Initial request should send thinkingConfig');
    assert.ok(calls.some(c => c.body && !c.body.generationConfig?.thinkingConfig), '400 thinking error should retry without thinkingConfig');
  });
});

test('geminiAgent: refineFurnitureModel and testGeminiApiKey handle success and network errors gracefully', async () => {
  await withMockBrowserEnv(async () => {
    setApiKey('valid-key-xyz');
    const base = JSON.parse(JSON.stringify(tableSpecJson)) as FurnitureSpec;

    // 1. Successful refinement
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/v1beta/models?')) {
        return new Response(JSON.stringify({
          models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{ text: JSON.stringify({ spec: base, species: 'cherry', craftsmanNote: 'Switched to Cherry.' }) }]
          }
        }]
      }), { status: 200 });
    }) as typeof fetch;

    const refined = await refineFurnitureModel('Change wood to Cherry', base, 'white_oak');
    assert.equal(refined.isAIGenerated, true);
    assert.equal(refined.species, 'cherry');

    const keyCheckOk = await testGeminiApiKey('valid-key-xyz');
    assert.equal(keyCheckOk.valid, true);

    // 2. Network/server error -> rejects cleanly with "Could not connect to Gemini AI"
    globalThis.fetch = (async () => new Response('Service Unavailable', { status: 503 })) as typeof fetch;
    await assert.rejects(
      () => refineFurnitureModel('Make it wider', base, 'white_oak'),
      /Could not connect to Gemini AI/
    );

    const keyCheckFail = await testGeminiApiKey('bad-key');
    assert.equal(keyCheckFail.valid, false);
  });
});

test('geminiAgent: Studio Proxy + passcode route requests with X-Studio-Passcode', async () => {
  await withMockBrowserEnv(async (calls) => {
    localStorage.setItem('studio_proxy_url', 'https://proxy.example.workers.dev/');
    setStudioPasscode('craft-2026');
    assert.equal(getStudioPasscode(), 'craft-2026');
    assert.equal(hasApiKey(), true);

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers || {}) as Record<string, string>;
      calls.push({ url, body: { headers, body: init?.body ? JSON.parse(String(init.body)) : undefined } });

      assert.equal(headers['X-Studio-Passcode'], 'craft-2026');

      if (url === 'https://proxy.example.workers.dev/models') {
        return new Response(JSON.stringify({
          models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }]
        }), { status: 200 });
      }
      if (url === 'https://proxy.example.workers.dev/generate') {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  spec: {
                    name: 'Studio Proxy Table',
                    units: 'in',
                    parts: [{ id: 'top', role: 'top', origin: [0, 0, 28], size: [30, 60, 1], shape: 'box' }]
                  },
                  species: 'white_oak',
                  craftsmanNote: 'Generated via studio proxy.'
                })
              }]
            }
          }]
        }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const verifyRes = await testStudioPasscode('craft-2026');
    assert.equal(verifyRes.valid, true);

    const genRes = await generateFurnitureModel('Build a table');
    assert.equal(genRes.spec.name, 'Studio Proxy Table');
    assert.ok(calls.some(c => c.url === 'https://proxy.example.workers.dev/generate'));

    setStudioPasscode('');
    localStorage.removeItem('studio_proxy_url');
  });
});

test('debugLog: extracts blueprint/script/meta sections and persists entries in debug mode', async () => {
  await withMockBrowserEnv(async () => {
    clearGeminiDebugEntries();
    assert.equal(getGeminiDebugEntries().length, 0);

    const sampleRaw = [
      '===BLUEPRINT===',
      'Overall: 48x24x30 desk',
      '===SCRIPT===',
      'const top = box({ x: 0, y: 0, z: 29, w: 48, d: 24, h: 1 });',
      '===META===',
      '{"species":"white_oak","craftsmanNote":"Clean desk."}'
    ].join('\n');

    const sections = extractEnvelopeSections(sampleRaw);
    assert.equal(sections.blueprint, 'Overall: 48x24x30 desk');
    assert.ok(sections.script?.includes('const top = box'));
    assert.ok(sections.meta?.includes('"white_oak"'));

    recordGeminiDebugEntry({
      kind: 'generate',
      model: 'gemini-2.5-flash',
      prompt: 'a computer desk',
      ...sections,
      rawText: sampleRaw,
      validationIssues: ['Minor warning']
    });

    const entries = getGeminiDebugEntries();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].prompt, 'a computer desk');
    assert.equal(entries[0].blueprint, 'Overall: 48x24x30 desk');
    assert.deepEqual(entries[0].validationIssues, ['Minor warning']);

    localStorage.setItem('woodworking_debug_mode', '1');
    assert.equal(isDebugModeEnabled(), true);
    localStorage.setItem('woodworking_debug_mode', '0');
    assert.equal(isDebugModeEnabled(), false);
    localStorage.removeItem('woodworking_debug_mode');

    assert.equal(
      canUpdateExample({ isDebugMode: true, isDev: true, sourceExampleId: 'credenza', selectedSpecId: 'credenza' }),
      true
    );
    assert.equal(
      canUpdateExample({ isDebugMode: true, isDev: true, sourceExampleId: 'credenza', selectedSpecId: 'custom' }),
      false
    );
    assert.equal(
      canUpdateExample({ isDebugMode: false, isDev: true, sourceExampleId: 'credenza', selectedSpecId: 'credenza' }),
      false
    );
    assert.equal(
      canUpdateExample({ isDebugMode: true, isDev: false, sourceExampleId: 'credenza', selectedSpecId: 'credenza' }),
      false
    );
    assert.equal(
      canUpdateExample({ isDebugMode: true, isDev: true, sourceExampleId: null, selectedSpecId: 'custom' }),
      false
    );

    clearGeminiDebugEntries();
    assert.equal(getGeminiDebugEntries().length, 0);
  });
});

test('analytics: persists anonymous user_id, requires passcode, deduplicates app_opened, and handles errors safely', async () => {
  await withMockBrowserEnv(async (calls) => {
    resetAnalyticsSessionForTests();
    localStorage.setItem('studio_proxy_url', 'https://proxy.example.workers.dev/');

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers || {}) as Record<string, string>;
      calls.push({ url, body: { headers, body: init?.body ? JSON.parse(String(init.body)) : undefined } });
      if (calls.length === 3) {
        throw new Error('Network offline');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const uid1 = getAnalyticsUserId();
    const uid2 = getAnalyticsUserId();
    assert.ok(uid1.length > 8);
    assert.equal(uid1, uid2, 'Anonymous user ID should persist across calls');

    // Before passcode is entered: no network call should be made
    trackAppOpenedOnce();
    await trackEvent('cut_list_opened', 'credenza');
    assert.equal(calls.length, 0, 'Should not send analytics before studio passcode is set');

    // Once passcode is entered: trackAppOpenedOnce fires once and subsequent calls are deduplicated
    setStudioPasscode('boxjoint');
    trackAppOpenedOnce();
    trackAppOpenedOnce();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://proxy.example.workers.dev/analytics');
    assert.equal(calls[0].body.headers['X-Studio-Passcode'], 'boxjoint');
    assert.deepEqual(calls[0].body.body, {
      user_id: uid1,
      event_type: 'app_opened',
      project_id: null
    });

    // Event with project_id
    await trackEvent('project_generated', 'saved_123');
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].body.body, {
      user_id: uid1,
      event_type: 'project_generated',
      project_id: 'saved_123'
    });

    // Network failure must not throw
    await trackEvent('render_generated', 'saved_123');
    assert.equal(calls.length, 3);

    setStudioPasscode('');
    localStorage.removeItem('studio_proxy_url');
    resetAnalyticsSessionForTests();
  });
});

test('applyUnrequestedChamferGuard strips unrequested chamfers on generate and new parts on refine while keeping prior chamfers', () => {
  const baseSpec: FurnitureSpec = {
    name: 'Credenza',
    units: 'in',
    parts: [
      { id: 'top', name: 'Top', origin: [0, 0, 29], size: [60, 20, 1], shape: 'chamfer', chamfer: 0.375, chamferEdge: 'top' },
      { id: 'drawer_front_1', name: 'Drawer Front', origin: [2, 0, 20], size: [28, 0.75, 6], shape: 'box' }
    ]
  };

  // Initial generation without chamfer request strips chamfers
  const initSpec: FurnitureSpec = JSON.parse(JSON.stringify(baseSpec));
  applyUnrequestedChamferGuard(initSpec, 'make a walnut credenza');
  assert.equal(initSpec.parts[0].shape, 'box');
  assert.equal(initSpec.parts[0].chamfer, undefined);

  // Refinement without chamfer request keeps prior Top chamfer, strips newly added Drawer Front chamfer and new Foot chamfer
  const refinedSpec: FurnitureSpec = {
    name: 'Credenza',
    units: 'in',
    parts: [
      { id: 'top', name: 'Top', origin: [0, 0, 29], size: [60, 20, 1], shape: 'chamfer', chamfer: 0.375, chamferEdge: 'top' },
      { id: 'drawer_front_1', name: 'Drawer Front', origin: [2, 0, 20], size: [28, 0.75, 6], shape: 'chamfer', chamfer: 0.125 },
      { id: 'foot_1', name: 'Trestle Foot', origin: [0, 0, 0], size: [2, 20, 2], shape: 'chamfer', chamfer: 0.5, chamferEdge: 'top' }
    ]
  };
  applyUnrequestedChamferGuard(refinedSpec, 'make the case plywood', baseSpec);
  assert.equal(refinedSpec.parts[0].shape, 'chamfer');
  assert.equal(refinedSpec.parts[0].chamfer, 0.375);
  assert.equal(refinedSpec.parts[1].shape, 'box');
  assert.equal(refinedSpec.parts[1].chamfer, undefined);
  assert.equal(refinedSpec.parts[2].shape, 'box');
  assert.equal(refinedSpec.parts[2].chamfer, undefined);
});
