import test from 'node:test';
import assert from 'node:assert/strict';

import tableSpecJson from '../specs/table.json';
import { FurnitureSpec, PartDef } from '../types/furniture';
import {
  applyChamferIntent,
  applyTaperIntent,
  detectChamferIntent,
  detectTaperIntent,
  isStructuralChange,
  resolveChamferEdge
} from '../agent/refinementRules';
import { extractSpecFromParsed } from '../agent/geminiAgent';
import { cleanAndParseJSON, validateAndSanitizeSpec } from '../agent/specSanitizer';

const freshTable = (): FurnitureSpec => JSON.parse(JSON.stringify(tableSpecJson)) as FurnitureSpec;
const legs = (parts: PartDef[]) => parts.filter(p => p.role === 'leg');
const top = (parts: PartDef[]) => parts.find(p => p.id === 'top')!;

test('rules: resolveChamferEdge maps phrasing to top / bottom / both', () => {
  assert.equal(resolveChamferEdge('add a chamfer around the table'), 'top');
  assert.equal(resolveChamferEdge('chamfer on the bottom of the tabletop'), 'bottom');
  assert.equal(resolveChamferEdge('give it an undercut bevel'), 'bottom');
  assert.equal(resolveChamferEdge('swiss edge please'), 'bottom');
  assert.equal(resolveChamferEdge('chamfer both top and bottom edges'), 'both');
  assert.equal(resolveChamferEdge('chamfer the bottom, not top and bottom'), 'bottom');
});

test('rules: detectChamferIntent distinguishes add / remove / none', () => {
  const plain = freshTable().parts;
  assert.equal(detectChamferIntent('make it 6 inches wider', plain).kind, 'none');
  assert.equal(detectChamferIntent('remove the chamfer', plain).kind, 'remove');
  // "it" only means the chamfer when one already exists
  assert.equal(detectChamferIntent('eliminate it', plain).kind, 'none');

  const chamfered = freshTable().parts;
  top(chamfered).shape = 'chamfer';
  top(chamfered).chamfer = 0.375;
  assert.equal(detectChamferIntent('eliminate it', chamfered).kind, 'remove');

  const add = detectChamferIntent('add a 1/2 inch chamfer on the bottom of the tabletop', plain);
  assert.equal(add.kind, 'add');
  if (add.kind === 'add') {
    assert.equal(add.edge, 'bottom');
    assert.equal(add.legsOnly, false);
  }

  const legsOnly = detectChamferIntent('chamfer the legs', plain);
  assert.ok(legsOnly.kind === 'add' && legsOnly.legsOnly);
});

test('rules: chamfer size parsing is clamped to a sane range', () => {
  const plain = freshTable().parts;
  const big = detectChamferIntent('add a 4 inch chamfer', plain);
  const small = detectChamferIntent('add a 0.1 inch chamfer', plain);
  assert.ok(big.kind === 'add' && big.size === 1.5);
  assert.ok(small.kind === 'add' && small.size === 0.2);
});

test('rules: "no shelf" does not wipe out an existing chamfer', () => {
  const chamfered = freshTable().parts;
  top(chamfered).shape = 'chamfer';
  top(chamfered).chamfer = 0.375;
  assert.equal(detectChamferIntent('no shelf please', chamfered).kind, 'none');
});

test('rules: applyChamferIntent targets the tabletop and leaves other parts alone', () => {
  const parts = freshTable().parts;
  const before = JSON.stringify(parts.filter(p => p.id !== 'top'));
  const res = applyChamferIntent(parts, detectChamferIntent('undercut bevel on the tabletop', parts));
  assert.ok(res.applied);
  assert.equal(top(parts).shape, 'chamfer');
  assert.equal(top(parts).chamferEdge, 'bottom');
  assert.equal(JSON.stringify(parts.filter(p => p.id !== 'top')), before, 'Non-top parts must be untouched');
});

test('rules: detectTaperIntent covers default, explicit direction, negation, flip, and removal', () => {
  const plain = freshTable().parts;
  assert.deepEqual(detectTaperIntent('taper the legs', plain), { kind: 'add', end: 'bottom' });
  assert.deepEqual(detectTaperIntent('taper the legs with the larger end at the bottom', plain), { kind: 'add', end: 'top' });
  assert.deepEqual(detectTaperIntent('taper the legs upward', plain), { kind: 'add', end: 'top' });
  assert.deepEqual(detectTaperIntent('taper legs with the smaller end at the bottom', plain), { kind: 'add', end: 'bottom' });
  assert.deepEqual(detectTaperIntent('the taper should not have the smaller end at the top', plain), { kind: 'add', end: 'bottom' });
  assert.deepEqual(detectTaperIntent('remove the taper', plain), { kind: 'remove' });
  assert.deepEqual(detectTaperIntent('give it straight legs', plain), { kind: 'remove' });
  assert.deepEqual(detectTaperIntent('make it wider', plain), { kind: 'none' });

  // Flip only toggles relative to the current direction
  const taperedDown = freshTable().parts;
  applyTaperIntent(taperedDown, { kind: 'add', end: 'bottom' });
  assert.deepEqual(detectTaperIntent('flip it', taperedDown), { kind: 'add', end: 'top' });
  assert.deepEqual(detectTaperIntent('they are upside down', taperedDown), { kind: 'add', end: 'top' });

  const taperedUp = freshTable().parts;
  applyTaperIntent(taperedUp, { kind: 'add', end: 'top' });
  assert.deepEqual(detectTaperIntent('reverse the taper', taperedUp), { kind: 'add', end: 'bottom' });

  // Direction words without an existing taper and without "taper" are not taper requests
  assert.deepEqual(detectTaperIntent('flip it', plain), { kind: 'none' });
});

test('rules: applyTaperIntent only touches legs and uses a ratio < 1', () => {
  const parts = freshTable().parts;
  applyTaperIntent(parts, { kind: 'add', end: 'bottom' });
  legs(parts).forEach(l => {
    assert.ok(l.taper! > 0 && l.taper! < 1);
    assert.equal(l.taperEnd, 'bottom');
  });
  parts.filter(p => p.role !== 'leg').forEach(p => assert.equal(p.taper, undefined));
});

test('rules: isStructuralChange flags dimension/structure edits', () => {
  assert.ok(isStructuralChange('make it 6 inches wider and chamfer the top'));
  assert.ok(isStructuralChange('add a shelf'));
  assert.ok(!isStructuralChange('chamfer the top'));
});

test('gemini: chamfer + taper in one feature-only prompt are BOTH applied (regression)', () => {
  // Previously the taper safeguard rebuilt from the base spec and discarded the chamfer.
  const base = freshTable();
  const result = extractSpecFromParsed(
    { spec: base },
    'Dining Table',
    base,
    'taper the legs and add an undercut bevel to the tabletop'
  ).spec;
  assert.equal(top(result.parts).shape, 'chamfer');
  assert.equal(top(result.parts).chamferEdge, 'bottom');
  legs(result.parts).forEach(l => assert.equal(l.taperEnd, 'bottom'));
});

test('gemini: feature-only edits ignore hallucinated LLM part changes', () => {
  const base = freshTable();
  const hallucinated = {
    spec: {
      ...base,
      parts: [
        ...base.parts.map(p => (p.id === 'top' ? { ...p, origin: [5, 5, 40] } : p)),
        { id: 'chamfer_trim_front', role: 'trim', origin: [0, 0, 29], size: [30, 0.5, 0.5] }
      ]
    },
    craftsmanNote: 'I added trim strips'
  };
  const res = extractSpecFromParsed(hallucinated, 'Dining Table', base, 'add a chamfer to the top');
  assert.equal(res.spec.parts.length, base.parts.length, 'Invented trim parts must be discarded');
  assert.deepEqual(top(res.spec.parts).origin, top(base.parts).origin, 'Tabletop must not move');
  assert.ok(!/trim/i.test(res.craftsmanNote || ''), 'Note must describe what was actually done');
});

test('sanitizer: cleanAndParseJSON tolerates code fences and chatter', () => {
  assert.deepEqual(cleanAndParseJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(cleanAndParseJSON('Sure! Here you go: {"a":2} hope that helps'), { a: 2 });
  assert.throws(() => cleanAndParseJSON('no json here'));
});

test('sanitizer: drops chamfer data on non-chamfer shapes and normalizes inch tapers', () => {
  const spec: any = {
    name: 'X',
    parts: [
      { id: 'top', role: 'top', origin: [0, 0, 28], size: [30, 60, 1], shape: 'box', chamfer: 0.5, chamferEdge: 'top' },
      { id: 'leg', role: 'leg', origin: [0, 0, 0], size: [2.5, 2.5, 28], taper: 1.5 },
      { id: 'leg_gable', role: 'leg', origin: [5, 0, 0], size: [2.5, 2.5, 28], shape: 'gable' },
      { id: 'weird', role: 'side', origin: [0, 0, 0], size: [1, 1, 1], shape: 'spaceship' }
    ]
  };
  validateAndSanitizeSpec(spec);
  const [t, leg, legGable, weird] = spec.parts as PartDef[];
  assert.equal(t.chamfer, undefined);
  assert.equal(t.chamferEdge, undefined);
  assert.ok(Math.abs(leg.taper! - 0.6) < 0.01, '1.5" on a 2.5" leg -> 0.6 ratio');
  assert.equal(leg.taperEnd, 'bottom');
  assert.equal(legGable.shape, 'box', 'Legs can never be gables');
  assert.equal(weird.shape, 'box', 'Unknown shapes fall back to box');
});
