import type {StageDelta} from './types';

/**
 * Item effects inside the turn (M7b A7). Values are the Showdown ones for the Champions legal items
 * (`sim-mechanics.json`, `items`). Shares are of the holder's max HP unless a name says otherwise.
 */
export const ITEM_FX = {
  /** Sitrus Berry: heals this share once HP falls to the threshold or lower. */
  sitrus: {heal: 0.25, at: 50},
  /** Rocky Helmet: a contact attacker loses this share of its own max HP. */
  rockyHelmet: 1 / 6,
  /** Shell Bell: the holder heals this share of the damage it deals. */
  shellBell: 1 / 8,
} as const;

/** Weakness Policy: stage changes when hit super effectively. */
export const WEAKNESS_POLICY: StageDelta = {atk: 2, spa: 2};

/** Terrain seeds: terrain name (lower case) to the stage change the seed gives on entry. */
export const TERRAIN_SEEDS: Readonly<Record<string, {item: string; stage: StageDelta}>> = {
  electric: {item: 'Electric Seed', stage: {def: 1}},
  grassy: {item: 'Grassy Seed', stage: {def: 1}},
  psychic: {item: 'Psychic Seed', stage: {spd: 1}},
  misty: {item: 'Misty Seed', stage: {spd: 1}},
};

/** Unburden: using up an item doubles Speed from the next turn on, valued as this many Speed stages. */
export const UNBURDEN_STAGES = 2;
export const UNBURDEN: ReadonlySet<string> = new Set(['Unburden']);
export const SPEED_BOOST: ReadonlySet<string> = new Set(['Speed Boost']);
export const RATTLED: ReadonlySet<string> = new Set(['Rattled']);

/**
 * Abilities that change the holder's stages when it is hit (M7b A8). `when` limits them by the move's category and type.
 * Values from `sim-mechanics.json`: Weak Armor -1 Defense and +2 Speed on a physical hit, Stamina +1 Defense on any damaging
 * hit, Rattled +1 Speed on a Bug, Dark or Ghost hit.
 */
export const ON_HIT_STAGE: readonly {ability: string; physicalOnly?: true; types?: readonly string[]; stage: StageDelta}[] = [
  {ability: 'Weak Armor', physicalOnly: true, stage: {def: -1, spe: 2}},
  {ability: 'Stamina', stage: {def: 1}},
  {ability: 'Rattled', types: ['Bug', 'Dark', 'Ghost'], stage: {spe: 1}},
];
