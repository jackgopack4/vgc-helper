import {confusionRolls} from '../calc/confusion';
import {abilityProbs, candidatesOf} from '../infer/query';
import {oppAttacker} from '../infer/calcmon';
import {toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {SideId} from '../types';
import {moveId} from './movedata';

/**
 * Status and volatile checks that run before a move (Champions mod, Showdown `data/mods/champions/conditions.ts` and
 * `data/conditions.ts`). Cited in `sim-mechanics.json` under `conditions`.
 */

/** P(sleep ends and the mon moves) on attempt k+1, after k attempts asleep. Start time is 2, 3 or 3 (so 1/3 on the second try). */
const SLEEP_WAKE = [0, 1 / 3, 1];
/** Same with Early Bird, which counts each attempt twice. */
const SLEEP_WAKE_EARLY_BIRD = [1 / 3, 1, 1];
/** Freeze: 1/4 to thaw on each try, and a forced thaw on the third. */
const FREEZE_THAW = [1 / 4, 1 / 4, 1];
/**
 * Confusion lasts 2 to 5 tries (uniform). P(the next try rolls the self-hit | still confused after k tries):
 * the try that ends the confusion does not roll.
 */
const CONFUSION_ROLLS = [1, 3 / 4, 2 / 3, 1 / 2, 0];
/** Showdown `confusion.onBeforeMove`: `randomChance(33, 100)`. */
export const CONFUSION_SELF_HIT = 0.33;
/** Champions `par.onBeforeMove`: `randomChance(1, 8)`. */
export const FULL_PARALYSIS = 1 / 8;

/**
 * Abilities that stop a status from being set on the holder (Showdown `data/abilities.ts`, `onSetStatus`; the Champions mod does not
 * change them): Insomnia :2175, Vital Spirit :5333 (sleep), Sweet Veil :4797 (sleep, for the holder and its ally), Limber :2375 (paralysis),
 * Water Veil :5447, Water Bubble :5417, Thermal Exchange :5013 (burn), Purifying Salt :3619 (every status).
 */
export const STATUS_BLOCKERS: Readonly<Record<'slp' | 'par' | 'brn', ReadonlySet<string>>> = {
  slp: new Set(['Insomnia', 'Vital Spirit', 'Sweet Veil', 'Purifying Salt']),
  par: new Set(['Limber', 'Purifying Salt']),
  brn: new Set(['Water Veil', 'Water Bubble', 'Thermal Exchange', 'Purifying Salt']),
};
/** The ally of a Sweet Veil holder cannot fall asleep either (`onAllySetStatus`, Showdown `data/abilities.ts:4797`). */
export const SWEET_VEIL: ReadonlySet<string> = new Set(['Sweet Veil']);

/** Moves that thaw a frozen user so it can move (`defrost` flag in sim-mechanics.json; the calc's move data has no such flag). */
export const DEFROST_MOVES: ReadonlySet<string> = new Set(['flareblitz', 'matchagotcha', 'pyroball', 'scald', 'scorchingsands', 'polarflare', 'sizzlyslide']);

/** Moves a sleeping mon can still use. */
const ASLEEP_OK = new Set(['sleeptalk', 'snore']);

export interface StatusActs {
  /** P(sleep and freeze let the mon try its move). */
  pass: number;
  /** P(the mon hits itself in confusion | it tries). */
  selfHit: number;
  /** P(paralysis does not stop it | it tries and does not hit itself). */
  par: number;
}

/** Early Bird share: 1 for my mon with the ability, the inferred share for an opponent. */
function earlyBird(state: BattleState, side: SideId, idx: number): number {
  const m = state.sides[side].team[idx];
  if (side === 'me') return toMyCalcMon(m).ability === 'Early Bird' ? 1 : 0;
  if (m.revealed.ability) return m.revealed.ability === 'Early Bird' ? 1 : 0;
  return Math.min(1, abilityProbs(state, idx)['Early Bird'] ?? 0);
}

/**
 * What the mon's status and volatiles do to its attempt to move this turn. `move` lets Sleep Talk and Snore work asleep, and
 * a move that thaws the user (`DEFROST_MOVES`) work frozen.
 */
export function statusActs(state: BattleState, side: SideId, idx: number, move?: string): StatusActs {
  const m = state.sides[side].team[idx];
  const v = m.volatiles ?? {};
  let pass = 1;
  const id = move ? moveId(move) : '';
  if (m.status === 'slp' && !ASLEEP_OK.has(id)) {
    const k = Math.min(2, v.sleepTurns ?? 0);
    const eb = earlyBird(state, side, idx);
    pass = (1 - eb) * SLEEP_WAKE[k] + eb * SLEEP_WAKE_EARLY_BIRD[k];
  } else if (m.status === 'frz') {
    pass = DEFROST_MOVES.has(id) ? 1 : FREEZE_THAW[Math.min(2, v.freezeTurns ?? 0)];
  }
  const selfHit = v.confusion === undefined ? 0 : CONFUSION_SELF_HIT * CONFUSION_ROLLS[Math.min(4, v.confusion)];
  return {pass, selfHit, par: m.status === 'par' ? 1 - FULL_PARALYSIS : 1};
}

/**
 * One confusion self-hit as a share of the mon's max HP: the mean, and P(it KOs the mon at its current HP). My mons use their
 * set. An opponent uses the mean over its inferred sets (the same spreads as its attacks).
 */
export function confusionHit(state: BattleState, side: SideId, idx: number): {meanPct: number; koProb: number} {
  const m = state.sides[side].team[idx];
  const stats = (r: number[]) => ({mean: r.reduce((s, x) => s + x, 0) / r.length, ko: r.filter(x => x >= m.hpPct).length / r.length});
  if (side === 'me') {
    if (!m.set) return {meanPct: 0, koProb: 0};
    const r = stats(confusionRolls(toMyCalcMon(m)));
    return {meanPct: r.mean, koProb: r.ko};
  }
  const cands = candidatesOf(state, idx);
  if (!cands.length) return {meanPct: 0, koProb: 0};
  const tot = cands.reduce((s, c) => s + c.w, 0) || 1;
  let mean = 0, ko = 0;
  for (const c of cands) {
    const r = stats(confusionRolls({...oppAttacker(state, idx, c), boosts: m.boosts}));
    mean += (c.w / tot) * r.mean;
    ko += (c.w / tot) * r.ko;
  }
  return {meanPct: mean, koProb: ko};
}
