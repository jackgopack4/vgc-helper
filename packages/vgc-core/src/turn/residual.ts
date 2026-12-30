/**
 * Effects of an attack on its own user, and the end-of-turn phase (M7b A5). Tables come from the Showdown data in
 * `sim-mechanics.json` (`recoil`, `drain`, `selfBoosts`) and `data/conditions.ts`; the Champions values are cited in
 * `conditions`. Shares are of the holder's max HP unless a name says otherwise.
 */
const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

import type {StageDelta} from './types';

export type {StageDelta};

/** Recoil as a fraction of the damage the move dealt. */
export const RECOIL: Readonly<Record<string, number>> = {
  bravebird: 33 / 100, doubleedge: 33 / 100, flareblitz: 33 / 100, headsmash: 1 / 2, lightofruin: 1 / 2,
  volttackle: 33 / 100, wavecrash: 33 / 100, wildcharge: 1 / 4, woodhammer: 33 / 100,
};
/** HP the user loses when the move is used, as a share of its max HP (Steel Beam). */
export const USER_HP_COST: Readonly<Record<string, number>> = {steelbeam: 0.5};
/** Drain as a fraction of the damage the move dealt. */
export const DRAIN: Readonly<Record<string, number>> = {
  bitterblade: 1 / 2, drainingkiss: 3 / 4, drainpunch: 1 / 2, gigadrain: 1 / 2, hornleech: 1 / 2, leechlife: 1 / 2,
  matchagotcha: 1 / 2, paraboliccharge: 1 / 2,
};
/** Stage changes on the user when the move hits. */
export const SELF_STAGE: Readonly<Record<string, StageDelta>> = {
  armorcannon: {def: -1, spd: -1}, closecombat: {def: -1, spd: -1}, dracometeor: {spa: -2}, hammerarm: {spe: -1},
  headlongrush: {def: -1, spd: -1}, icehammer: {spe: -1}, leafstorm: {spa: -2}, makeitrain: {spa: -2}, overheat: {spa: -2},
  superpower: {atk: -1, def: -1},
};

export const MAGIC_GUARD = set('Magic Guard');
/** Rock Head stops move recoil (not Life Orb); Magic Guard stops all of it. */
export const RECOIL_IMMUNE = set('Rock Head', 'Magic Guard');
export const CONTRARY = set('Contrary');
export const REGENERATOR = set('Regenerator');
export const NATURAL_CURE = set('Natural Cure');
export const POISON_HEAL = set('Poison Heal');
export const HEATPROOF = set('Heatproof');
/** Sandstorm does not hurt these abilities. */
export const SAND_IMMUNE_ABILITIES = set('Magic Guard', 'Overcoat', 'Sand Veil', 'Sand Force', 'Sand Rush');
export const SAND_IMMUNE_TYPES: readonly string[] = ['Rock', 'Ground', 'Steel'];

/** HP shares (of max HP), Showdown `data/conditions.ts` and `data/items.ts`; Champions has no Snow chip. */
export const RESIDUAL = {
  leftovers: 1 / 16, grassyTerrain: 1 / 16, sandstorm: 1 / 16, burn: 1 / 16, poison: 1 / 8, toxicStep: 1 / 16,
  leechSeed: 1 / 8, lifeOrb: 1 / 10, regenerator: 1 / 3,
} as const;
