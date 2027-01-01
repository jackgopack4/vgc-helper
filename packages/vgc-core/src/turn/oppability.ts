/**
 * The ability of an opposing Pokémon, as `turn/` reads it. A stone holder's candidates name the ability of one forme whatever
 * the Pokémon is in, so nothing in `turn/` reads them directly.
 *
 * `share` is 0 for a Pokémon that only stands on the field or switches in ("now"): a Mega forme has its one ability, otherwise
 * the revealed or sheet ability, otherwise the candidate's, which for a Mega candidate is its base forme's. Above 0 the Pokémon
 * uses a move this turn, and that share of the candidates that can still Mega Evolve has the Mega forme's ability.
 */
import {usageFor} from '../data/usage';
import {canonicalName, lookupMove, lookupSpecies} from '../dex';
import {megaPossible} from '../infer/calcmon';
import {candidatesOf} from '../infer/query';
import {moveCategory} from '../infer/rules';
import {currentForme, isMegaForme, megaAbility} from '../state/select';
import type {BattleState} from '../state/types';
import {DRAW_ABILITY} from './movedata';

export type AbilityDist = Record<string, number>;

const NONE = '(none)';
const add = (d: AbilityDist, k: string, w: number): void => { if (w > 0) d[k] = (d[k] ?? 0) + w; };

/** The base forme's abilities from usage data, else the species' first ability. Shares sum to 1. */
function baseAbilities(species: string): [string, number][] {
  const list = usageFor(species)?.abilities ?? [];
  const total = list.reduce((t, [, w]) => t + w, 0);
  if (total > 0) return list.map(([a, w]) => [a, w / total]);
  return [[(lookupSpecies(species) as {abilities?: Record<string, string>} | undefined)?.abilities?.['0'] ?? NONE, 1]];
}

/**
 * The user's rule: a Pokémon does not Mega Evolve out of an ability that draws a type while one of my active Pokémon has a
 * damaging move of that type.
 */
function keepsBase(state: BattleState, ability: string): boolean {
  const types = Object.entries(DRAW_ABILITY).filter(([, names]) => names.has(ability)).map(([t]) => t);
  if (!types.length) return false;
  return state.sides.me.actives.some(i => {
    const m = i === null ? undefined : state.sides.me.team[i];
    return !!m && !m.fainted && !!m.set?.moves.some(move =>
      moveCategory(move) !== 'Status' && types.includes((lookupMove(move) as {type?: string} | undefined)?.type ?? ''));
  });
}

/** `all` is the distribution the Pokémon has; `mega` is the part of it that a Mega Evolution this turn brings in. */
export function oppAbilitySplit(state: BattleState, idx: number, share = 0): {all: AbilityDist; mega: AbilityDist} {
  const all: AbilityDist = {}, mega: AbilityDist = {};
  const mon = state.sides.opp.team[idx];
  if (!mon) return {all, mega};
  const own = megaAbility(currentForme(mon));
  if (own) return {all: {[own]: 1}, mega};
  const raw = mon.revealed.ability ?? mon.sheet?.ability;
  const known = raw ? canonicalName('ability', raw) ?? raw : undefined;
  for (const c of state.inference?.opp[idx]?.candidates ?? candidatesOf(state, idx)) {
    const holdsStone = isMegaForme(c.forme) && c.forme !== c.baseForme;
    const now: [string, number][] = known ? [[known, 1]] : holdsStone ? baseAbilities(c.baseForme) : [[c.ability ?? NONE, 1]];
    const to = share > 0 && megaPossible(state, idx, c) ? megaAbility(c.forme) : undefined;
    for (const [ability, q] of now) {
      const m = to && !keepsBase(state, ability) ? share : 0;
      if (to) { add(all, to, c.w * q * m); add(mega, to, c.w * q * m); }
      add(all, ability, c.w * q * (1 - m));
    }
  }
  return {all, mega};
}

export const oppAbilities = (state: BattleState, idx: number, share = 0): AbilityDist => oppAbilitySplit(state, idx, share).all;

/** The share of the one Mega Evolution each of `acting` gets: the ones that could use it split it equally. */
export function oppMegaShare(state: BattleState, acting: readonly number[]): number {
  const holders = acting.filter(i => Object.keys(oppAbilitySplit(state, i, 1).mega).length > 0).length;
  return 1 / Math.max(1, holders);
}
