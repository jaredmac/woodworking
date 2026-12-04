import test from 'node:test';
import assert from 'node:assert/strict';

import tableSpecJson from '../specs/table.json';
import { encodeModelToHash, decodeModelFromHash } from '../utils/urlState';

function withMockLocation(fn: (loc: { origin: string; pathname: string; hash: string; href: string }) => void) {
  const prevWindow = (globalThis as any).window;
  const loc = {
    origin: 'https://woodcraft.example',
    pathname: '/studio',
    hash: '',
    href: 'https://woodcraft.example/studio'
  };
  (globalThis as any).window = { location: loc };
  try {
    fn(loc);
  } finally {
    (globalThis as any).window = prevWindow;
  }
}

test('urlState: round-trips #model= and #client= hashes', () => {
  withMockLocation((loc) => {
    const fullUrl = encodeModelToHash(tableSpecJson, false);
    assert.ok(fullUrl.startsWith('https://woodcraft.example/studio#model='));
    loc.hash = '#' + fullUrl.split('#')[1];

    const decodedFull = decodeModelFromHash();
    assert.equal(decodedFull.isClientView, false);
    assert.equal(decodedFull.model.name, tableSpecJson.name);
    assert.equal(decodedFull.model.parts.length, tableSpecJson.parts.length);

    const clientUrl = encodeModelToHash(tableSpecJson, true);
    assert.ok(clientUrl.startsWith('https://woodcraft.example/studio#client='));
    loc.hash = '#' + clientUrl.split('#')[1];

    const decodedClient = decodeModelFromHash();
    assert.equal(decodedClient.isClientView, true);
    assert.equal(decodedClient.model.name, tableSpecJson.name);
  });
});

test('urlState: returns null gracefully for empty, unknown, or corrupt hashes', () => {
  withMockLocation((loc) => {
    loc.hash = '';
    assert.deepEqual(decodeModelFromHash(), { model: null, isClientView: false });

    loc.hash = '#other=123';
    assert.deepEqual(decodeModelFromHash(), { model: null, isClientView: false });

    loc.hash = '#model=not-valid-lz';
    assert.deepEqual(decodeModelFromHash(), { model: null, isClientView: false });
  });
});
