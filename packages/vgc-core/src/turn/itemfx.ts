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
