import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { CharacterConfig } from '../store/gameStore';
import { areCharacterConfigsEqual, getCharacterSpecies } from '../lib/characterSpecies';

const character: CharacterConfig = {
  skinColor: '#e0ac69',
  hairColor: '#4a3b2a',
  shirtColor: '#344454',
  pantsColor: '#4a5050',
  shoesColor: '#1c2026',
  hairStyle: 'short',
  accessory: 'none',
  bodyType: 'athletic',
  presentation: 'masculine',
  outfit: 'armor'
};

test('resolves saved character species and supports legacy presentation and robot outfits', () => {
  assert.equal(getCharacterSpecies({ ...character, species: 'female' }), 'female');
  assert.equal(getCharacterSpecies({ ...character, presentation: 'feminine' }), 'female');
  assert.equal(getCharacterSpecies({ ...character, outfit: 'robot' }), 'robot');
  assert.equal(getCharacterSpecies(character), 'male');
});

test('matches equivalent character configs received as separate network objects', () => {
  assert.equal(areCharacterConfigsEqual(character, { ...character }), true);
  assert.equal(areCharacterConfigsEqual(character, {
    ...character,
    piercings: { septum: false, snakebites: false, monroe: false, ears: false }
  }), true);
  assert.equal(areCharacterConfigsEqual(character, { ...character, species: 'alien' }), false);
  assert.equal(areCharacterConfigsEqual(character, { ...character, hairColor: '#ffffff' }), false);
  assert.equal(areCharacterConfigsEqual(character, {
    ...character,
    piercings: { septum: true, snakebites: false, monroe: false, ears: false }
  }), false);
  assert.equal(areCharacterConfigsEqual(undefined, undefined), true);
});
