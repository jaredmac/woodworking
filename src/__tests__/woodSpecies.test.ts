import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WOOD_SPECIES,
  WoodSpeciesDef,
  getWoodSpecies,
  getAllWoodSpecies,
  getPrimaryWoodSpecies,
  getClientFinishSpecies
} from '../types/woodSpecies';
import { getSpeciesDisplayName } from '../engine/materials';

test('woodSpecies: central OO registry exposes consistent metadata, swatches, and texture profiles', () => {
  const all = getAllWoodSpecies();
  assert.ok(all.length >= 9);

  for (const species of all) {
    assert.ok(species instanceof WoodSpeciesDef);
    assert.equal(WOOD_SPECIES[species.id], species);
    assert.equal(getWoodSpecies(species.id), species);
    assert.equal(getSpeciesDisplayName(species.id), species.getShortName());
    assert.match(species.getSwatchColor(), /^#[0-9a-f]{6}$/i);
    assert.match(species.getLoaderColor(), /^#[0-9a-f]{6}$/i);

    const profile = species.getTextureProfile();
    assert.equal(profile.earlyWood.length, 3);
    assert.ok(profile.baseRoughness > 0 && profile.baseRoughness <= 1);
  }

  assert.equal(getWoodSpecies('unknown_species').id, 'white_oak');
  assert.ok(getPrimaryWoodSpecies().every(s => s.isPrimaryOption));
  assert.ok(getClientFinishSpecies().every(s => s.isClientFinish));
});
