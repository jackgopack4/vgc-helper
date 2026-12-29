import {calcDamage} from '../calc/damage';
import {movePriority, compareOrder} from '../calc/speed';
import type {CalcMon, FieldState} from '../calc/types';
import {toFieldState, toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {SideId, Warning} from '../types';
import {oppAttacker, oppDefender} from './calcmon';
import {speedOf} from './evidence/speed';
import {monMoveProbs} from './moves';
import {moveCategory} from './rules';
import type {Candidate, InferenceState, MonInference} from './types';
import {initInference} from './update';

/** One Pokémon on the field or on a team. */
export interface MonRef {side: SideId; idx: number}

/** The inference of `state`, built from the team and sheets when `step` has not run yet. Pure. */
function inferenceOf(state: BattleState): InferenceState {
  return state.inference ?? initInference(state).inference;
}

function monOf(state: BattleState, idx: number): MonInference | undefined {
  return inferenceOf(state).opp[idx];
}

/** The weighted candidate sets of opponent Pokémon `oppIdx`, heaviest first. Empty for a bad index. */
export function candidatesOf(state: BattleState, oppIdx: number): Candidate[] {
  const m = monOf(state, oppIdx);
  return m ? [...m.candidates].sort((a, b) => b.w - a.w || (a.key < b.key ? -1 : 1)) : [];
}

/** P(the Pokémon has each move). Values are not normalized: they sum to about 4. */
export function moveProbs(state: BattleState, oppIdx: number): Record<string, number> {
  const m = monOf(state, oppIdx);
  return m ? monMoveProbs(m) : {};
}

function sumBy(cands: readonly Candidate[], key: (c: Candidate) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cands) { const k = key(c); out[k] = (out[k] ?? 0) + c.w; }
  return out;
}
const NONE = '(none)';
/** P(item), summing to 1. The key '(none)' stands for no item. */
export function itemProbs(state: BattleState, oppIdx: number): Record<string, number> {
  return sumBy(monOf(state, oppIdx)?.candidates ?? [], c => c.item ?? NONE);
}
/** P(ability), summing to 1. The key '(none)' stands for an unknown ability. */
export function abilityProbs(state: BattleState, oppIdx: number): Record<string, number> {
  return sumBy(monOf(state, oppIdx)?.candidates ?? [], c => c.ability ?? NONE);
}

export interface QueryOpts {
  /** Force a critical hit. */
  isCrit?: boolean;
  /** Targets of a spread move (default 2). */
  targets?: 1 | 2;
  /** Use this field instead of the state's. */
  field?: FieldState;
}
export interface DamageSummary {
  /** Mean damage as % of the defender's max HP, over the candidate mixture and the 16 rolls. */
  meanPct: number;
  /** Lowest and highest roll over every candidate with weight, as % of max HP. */
  minPct: number;
  maxPct: number;
  /** P(the hit KOs the defender at its current HP). */
  koProb: number;
  warnings: Warning[];
}

const ZERO = (warnings: Warning[] = []): DamageSummary => ({meanPct: 0, minPct: 0, maxPct: 0, koProb: 0, warnings});

const calcKey = (m: CalcMon) => JSON.stringify([m.species, m.nature, m.statPoints, m.item, m.ability, m.hpPct, m.status, m.boosts, m.itemConsumed]);

/**
 * Damage of `move` from `attacker` to `defender` as a mixture over the hidden set of the opponent mon.
 * Opponent attacker: the mixture runs over its candidates. Opponent defender: bulk is the worst case,
 * and only its item and ability vary. Status moves and same-side pairs give zeros (and a warning for
 * the pair). Never throws.
 */
export function expectedDamage(state: BattleState, attacker: MonRef, move: string, defender: MonRef, opts: QueryOpts = {}): DamageSummary {
  if (attacker.side === defender.side) return ZERO([{code: 'BadQuery', message: 'attacker and defender are on the same side'}]);
  const cat = moveCategory(move);
  if (cat !== 'Physical' && cat !== 'Special') return ZERO();
  const field = opts.field ?? toFieldState(state);
  const inf = inferenceOf(state);
  try {
    // Each entry: weight, attacker CalcMon, defender CalcMon.
    const parts: {w: number; a: CalcMon; d: CalcMon}[] = [];
    if (attacker.side === 'opp') {
      const mon = inf.opp[attacker.idx];
      const mine = state.sides.me.team[defender.idx];
      if (!mon || !mine) return ZERO([{code: 'BadQuery', message: 'no such Pokémon'}]);
      const d = toMyCalcMon(mine);
      const groups = new Map<string, {w: number; a: CalcMon}>();
      for (const c of mon.candidates) {
        const a = oppAttacker(state, attacker.idx, c);
        const k = calcKey(a);
        const g = groups.get(k);
        if (g) g.w += c.w; else groups.set(k, {w: c.w, a});
      }
      for (const g of groups.values()) parts.push({w: g.w, a: g.a, d});
    } else {
      const mon = inf.opp[defender.idx];
      const mine = state.sides.me.team[attacker.idx];
      if (!mon || !mine) return ZERO([{code: 'BadQuery', message: 'no such Pokémon'}]);
      const a = toMyCalcMon(mine);
      const groups = new Map<string, {w: number; d: CalcMon}>();
      for (const c of mon.candidates) {
        const d = oppDefender(state, defender.idx, cat, c);
        const k = calcKey(d);
        const g = groups.get(k);
        if (g) g.w += c.w; else groups.set(k, {w: c.w, d});
      }
      for (const g of groups.values()) parts.push({w: g.w, a, d: g.d});
    }
    const total = parts.reduce((s, p) => s + p.w, 0) || 1;
    let mean = 0, ko = 0, lo = Infinity, hi = -Infinity;
    for (const p of parts) {
      const r = calcDamage(p.a, move, p.d, field, {attackerSide: attacker.side, targets: opts.targets, isCrit: opts.isCrit});
      const hp = Math.max(1, Math.ceil(r.defenderMaxHp * (p.d.hpPct ?? 100) / 100));
      const pcts = r.rolls.map(x => x / r.defenderMaxHp * 100);
      const w = p.w / total;
      mean += w * pcts.reduce((s, x) => s + x, 0) / pcts.length;
      ko += w * r.rolls.filter(x => x >= hp).length / r.rolls.length;
      lo = Math.min(lo, pcts[0]);
      hi = Math.max(hi, pcts[pcts.length - 1]);
    }
    return {meanPct: mean, minPct: lo, maxPct: hi, koProb: ko, warnings: []};
  } catch (e) {
    return ZERO([{code: 'QueryFailed', message: (e as Error).message}]);
  }
}

export interface OutspeedOpts {
  /** Moves for priority (default: no priority on either side). */
  oppMove?: string;
  myMove?: string;
  field?: FieldState;
}
export interface OutspeedProb {oppFirst: number; tie: number; oppSecond: number}

/** P(opponent Pokémon `oppIdx` moves before, with, or after my Pokémon `versus`). The three sum to 1. */
export function outspeedProb(state: BattleState, oppIdx: number, versus: MonRef, opts: OutspeedOpts = {}): OutspeedProb {
  const mon = inferenceOf(state).opp[oppIdx];
  const mine = state.sides.me.team[versus.idx];
  if (!mon || !mine || versus.side !== 'me') return {oppFirst: 0, tie: 1, oppSecond: 0};
  const field = opts.field ?? toFieldState(state);
  const tr = !!field.trickRoom;
  let out = {oppFirst: 0, tie: 0, oppSecond: 0};
  try {
    const me = toMyCalcMon(mine);
    const myM = {priority: opts.myMove ? movePriority(me, opts.myMove, field) : 0, speed: speedOf(me, field, 'me')};
    for (const c of mon.candidates) {
      const oc = oppAttacker(state, oppIdx, c);
      const o = compareOrder({priority: opts.oppMove ? movePriority(oc, opts.oppMove, field) : 0, speed: speedOf(oc, field, 'opp')}, myM, tr);
      if (o === 'a') out.oppFirst += c.w; else if (o === 'b') out.oppSecond += c.w; else out.tie += c.w;
    }
  } catch { return {oppFirst: 0, tie: 1, oppSecond: 0}; }
  const t = out.oppFirst + out.tie + out.oppSecond || 1;
  out = {oppFirst: out.oppFirst / t, tie: out.tie / t, oppSecond: out.oppSecond / t};
  return out;
}
