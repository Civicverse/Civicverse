import type { CharacterConfig } from '../store/gameStore';

export const CHARACTER_SPECIES = [
  'male',
  'female',
  'robot',
  'alien',
  'skeleton'
] as const;

export type CharacterSpecies = typeof CHARACTER_SPECIES[number];

type CharacterSpeciesSource = Pick<CharacterConfig, 'species' | 'presentation' | 'outfit'>;

export function getCharacterSpecies(character?: CharacterSpeciesSource): CharacterSpecies {
  if (character?.species && CHARACTER_SPECIES.includes(character.species)) {
    return character.species;
  }
  if (character?.outfit === 'robot') return 'robot';
  return character?.presentation === 'feminine' ? 'female' : 'male';
}

export function areCharacterConfigsEqual(
  first?: CharacterConfig,
  second?: CharacterConfig
): boolean {
  if (first === second) return true;
  if (!first || !second) return false;

  const keys = new Set([...Object.keys(first), ...Object.keys(second)] as Array<keyof CharacterConfig>);
  return Array.from(keys).every(key => {
    if (key === 'piercings') {
      const piercings: Array<keyof NonNullable<CharacterConfig['piercings']>> = [
        'septum',
        'snakebites',
        'monroe',
        'ears'
      ];
      return piercings.every(piercing =>
        Boolean(first.piercings?.[piercing]) === Boolean(second.piercings?.[piercing])
      );
    }
    return first[key] === second[key];
  });
}
