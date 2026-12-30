import {Generations} from '@smogon/calc';
import abilityData from '../../../data/legal-abilities.json';
import legal from '../../../data/legal-mD.json';
import {toId} from './types';

const gen = Generations.get(0 as any);

/** Every ability held by a legal species (all slots, `data/legal-abilities.json`). */
export const ABILITY_IDS: string[] = [...new Set(Object.values(abilityData.species).flat() as string[])].map(toId).sort();
/** Every gen 0 item. */
export const ITEM_IDS: string[] = [...gen.items].map((i: {id: string}) => i.id as string).sort();
/** Every gen 0 move (the calc's `(No Move)` placeholder is not one). */
export const MOVE_IDS: string[] = [...gen.moves].map((m: {id: string}) => m.id as string).filter(id => id !== 'nomove').sort();
export const LEGAL_SPECIES: string[] = [...legal.species];

/** Conditions the engine could model (M7b D1). */
export const STATUS_IDS = ['brn', 'par', 'psn', 'tox', 'slp', 'frz'];
export const VOLATILE_IDS = ['taunt', 'encore', 'confusion', 'substitute', 'perish', 'leechseed', 'sleepTurns', 'disable', 'yawn', 'flinch', 'torment', 'imprison', 'commanding'];
export const WEATHER_IDS = ['Sun', 'Rain', 'Sand', 'Snow'];
export const TERRAIN_IDS = ['Electric', 'Grassy', 'Psychic', 'Misty'];
export const FIELD_IDS = ['trickRoom', 'gravity', 'magicRoom', 'wonderRoom'];
export const SIDE_IDS = ['tailwind', 'reflect', 'lightScreen', 'auroraVeil', 'safeguard', 'wideGuard', 'quickGuard'];
export const CONDITION_IDS = [...STATUS_IDS, ...VOLATILE_IDS, ...WEATHER_IDS, ...TERRAIN_IDS, ...FIELD_IDS, ...SIDE_IDS];
