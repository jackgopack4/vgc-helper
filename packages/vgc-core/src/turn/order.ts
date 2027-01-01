import {fieldKey} from '../calc';
import type {CalcMon, FieldState} from '../calc/types';
import {compareOrder, movePriority} from '../calc/speed';
import {lookupMove, lookupSpecies} from '../dex';
import {oppAttacker} from '../infer/calcmon';
import {speedOf} from '../infer/evidence/speed';
import {candidatesOf, itemProbs, outspeedProb, type DamageSummary, type MonRef} from '../infer/query';
import {currentForme, heldItem, toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {SideId} from '../types';
import {oppAbilities} from './oppability';
import type {TurnConfig} from './types';

/** P(a Protect-family move works) after `streak` working uses in a row: 1, 1/3, 1/9, ... */
export const protectSuccess = (streak: number): number => Math.pow(1 / 3, Math.max(0, Math.floor(streak)));

/**
 * P(X + Y >= hp) for X uniform on `a` and Y uniform on `b` (intervals in HP%). An interval with equal ends is a
 * fixed value. Closed form, no sampling.
 */
export function sumUniformTail(hp: number, a: readonly [number, number], b: readonly [number, number]): number {
  const [a0, a1] = a[0] <= a[1] ? a : [a[1], a[0]];
  const [b0, b1] = b[0] <= b[1] ? b : [b[1], b[0]];
  const wa = a1 - a0, wb = b1 - b0;
  const x = hp - a0 - b0;
  if (wa === 0 && wb === 0) return x <= 0 ? 1 : 0;
  if (wa === 0 || wb === 0) {
    const w = Math.max(wa, wb);
    return Math.min(1, Math.max(0, 1 - x / w));
  }
  const lo = Math.min(wa, wb), hi = Math.max(wa, wb);
  let cdf: number;
  if (x <= 0) cdf = 0;
  else if (x >= wa + wb) cdf = 1;
  else if (x <= lo) cdf = x * x / (2 * lo * hi);
  else if (x <= hi) cdf = (2 * x - lo) / (2 * hi);
  else cdf = 1 - Math.pow(wa + wb - x, 2) / (2 * lo * hi);
  return 1 - cdf;
}

/** One hit as a uniform interval in HP%: [min, max] scaled so its midpoint equals the mean. */
export function hitInterval(d: DamageSummary): [number, number] {
  const mid = (d.minPct + d.maxPct) / 2;
  const k = mid > 0 && d.meanPct > 0 ? d.meanPct / mid : 1;
  return [d.minPct * k, d.maxPct * k];
}

/** Is the mon grounded on Psychic Terrain (Expanding Force then spreads)? A mon that may or may not be grounded counts at half or more. */
export function onPsychicTerrain(state: BattleState, ref: MonRef): boolean {
  return /psychic/i.test(state.field.terrain?.name ?? '') && isGrounded(state, ref) >= 0.5;
}

/** P(the Pokémon touches the ground). Opponents: the mixture over their candidates. */
export function isGrounded(state: BattleState, ref: MonRef, share = 0): number {
  const mon = state.sides[ref.side].team[ref.idx];
  if (!mon || state.field.gravity) return 1; // Gravity grounds everything (M7b A12)
  const types = (lookupSpecies(currentForme(mon)) as {types?: string[]} | undefined)?.types ?? [];
  if (types.includes('Flying')) return 0;
  if (ref.side === 'me') {
    const item = heldItem(mon);
    return mon.set?.ability === 'Levitate' || item === 'Air Balloon' ? 0 : 1;
  }
  const lev = oppAbilities(state, ref.idx, share)['Levitate'] ?? 0;
  const bal = mon.revealed.itemConsumed ? 0 : itemProbs(state, ref.idx)['Air Balloon'] ?? 0;
  return Math.max(0, 1 - Math.min(1, lev + bal));
}

/**
 * P(an opponent move has priority above 0 once its holder's ability counts): Prankster on a status move,
 * Gale Wings on a Flying move at full HP. A move with natural priority is 1 and a negative one is 0.
 */
export function oppPositivePriorityProb(state: BattleState, oppIdx: number, move: string, field?: FieldState, share = 1): number {
  const mon = state.sides.opp.team[oppIdx];
  if (!mon) return 0;
  const nat = movePriority({species: mon.species}, move, field);
  if (nat !== 0) return nat > 0 ? 1 : 0;
  const m = lookupMove(move) as {category?: string; basePower?: number; type?: string} | undefined;
  if (!m) return 0;
  const ap = oppAbilities(state, oppIdx, share);
  const status = m.category === 'Status' || (!m.category && !m.basePower);
  if (status) return ap['Prankster'] ?? 0;
  if (m.type === 'Flying' && mon.hpPct >= 100) return ap['Gale Wings'] ?? 0;
  return 0;
}

/** `fieldKey` plus Trick Room, which the damage cache key leaves out because damage does not depend on it. */
export const orderFieldKey = (f: FieldState): string => fieldKey(f) + (f.trickRoom ? '/TR' : '');

export interface OrderCtx {
  state: BattleState;
  cfg: TurnConfig;
  field: FieldState;
  cache: Map<string, number>;
}
export const orderCtx = (state: BattleState, cfg: TurnConfig, field: FieldState): OrderCtx => ({state, cfg, field, cache: new Map()});

/**
 * P(opponent `oppIdx` acts before my `myIdx`): `oppFirst + tie / 2`. Priority, Trick Room, Tailwind, Scarf
 * candidates and my Mega forme are in `outspeedProb`. Cached per call.
 */
export function beforeProb(ctx: OrderCtx, oppIdx: number, myIdx: number, oppMove?: string, myMove?: string, myForm?: string, field?: FieldState, consumes?: string): number {
  const f = field ?? ctx.field;
  const key = `${oppIdx}|${myIdx}|${oppMove ?? ''}|${myMove ?? ''}|${myForm ?? ''}|${orderFieldKey(f)}|${consumes ?? ''}`;
  const hit = ctx.cache.get(key);
  if (hit !== undefined) return hit;
  const o = outspeedProb(ctx.state, oppIdx, {side: 'me', idx: myIdx}, {oppMove, myMove, field: f, forms: ctx.cfg.view, myForm, consumes});
  const v = o.oppFirst + 0.5 * o.tie;
  ctx.cache.set(key, v);
  return v;
}

/**
 * P(the holder of a berry is knocked out by hit `a` and then hit `b`), uniform rolls in HP%. A first hit that takes it from
 * above `at` to `at` or lower without a KO makes the berry heal `heal` before the second one.
 */
export function berryTail(hp: number, at: number, heal: number, a: readonly [number, number], b: readonly [number, number]): number {
  const t = hp - at;
  if (t <= 0) return sumUniformTail(hp, a, b);
  const lo = Math.min(a[0], a[1]), hi = Math.max(a[0], a[1]);
  if (hi === lo) return lo >= hp ? 1 : sumUniformTail(lo >= t ? hp + heal : hp, a, b);
  const part = (from: number, to: number, f: (iv: [number, number]) => number): number => {
    const x = Math.max(lo, from), y = Math.min(hi, to);
    return y > x ? (y - x) / (hi - lo) * f([x, y]) : 0;
  };
  return part(lo, t, iv => sumUniformTail(hp, iv, b)) + part(t, hp, iv => sumUniformTail(hp + heal, iv, b)) + part(hp, hi, () => 1);
}

/** What decides when a Pokémon moves, one entry per candidate set (my own: one). */
function movers(ctx: OrderCtx, side: SideId, idx: number, move: string | undefined, myForm: string | undefined, field: FieldState): {w: number; priority: number; speed: number}[] {
  const of = (w: number, m: CalcMon) => ({w, priority: move ? movePriority(m, move, field) : 0, speed: speedOf(m, field, side)});
  if (side === 'me') return [of(1, toMyCalcMon(ctx.state.sides.me.team[idx], {myForm}))];
  return candidatesOf(ctx.state, idx).map(c => of(c.w, oppAttacker(ctx.state, idx, c)));
}

/** P(Pokémon `i` moves before its own partner `j`), a tie counting half. `beforeProb` covers opposite sides. */
export function sameSideBeforeProb(ctx: OrderCtx, side: SideId, i: number, j: number, moveI?: string, moveJ?: string, formI?: string, formJ?: string, field?: FieldState): number {
  const f = field ?? ctx.field;
  const key = `same|${side}|${i}|${j}|${moveI ?? ''}|${moveJ ?? ''}|${formI ?? ''}|${formJ ?? ''}|${orderFieldKey(f)}`;
  const hit = ctx.cache.get(key);
  if (hit !== undefined) return hit;
  let first = 0, all = 0;
  for (const a of movers(ctx, side, i, moveI, formI, f)) {
    for (const b of movers(ctx, side, j, moveJ, formJ, f)) {
      const r = compareOrder(a, b, !!f.trickRoom);
      first += a.w * b.w * (r === 'a' ? 1 : r === 'tie' ? 0.5 : 0);
      all += a.w * b.w;
    }
  }
  const v = all > 0 ? first / all : 0.5;
  ctx.cache.set(key, v);
  return v;
}

/** One hit that lands with probability `p` and takes a uniform amount from `iv` (HP%). */
export interface HitLoad { p: number; iv: readonly [number, number] }

/**
 * P(a sum of independent uniform draws on `ivs` is at least `t`). Exact (Irwin-Hall with unequal widths); fixed values
 * (zero-width intervals) only shift the sum.
 */
export function sumTail(t: number, ivs: readonly (readonly [number, number])[]): number {
  let shift = 0;
  const w: number[] = [];
  for (const [a, b] of ivs) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    shift += lo;
    if (hi > lo) w.push(hi - lo);
  }
  const x = t - shift;
  const k = w.length;
  if (k === 0) return x <= 0 ? 1 : 0;
  if (x <= 0) return 1;
  if (x >= w.reduce((s, v) => s + v, 0)) return 0;
  let fact = 1;
  for (let i = 2; i <= k; i++) fact *= i;
  const den = fact * w.reduce((p, v) => p * v, 1);
  let cdf = 0;
  for (let m = 0; m < 1 << k; m++) {
    let sub = 0, bits = 0;
    for (let j = 0; j < k; j++) if (m & (1 << j)) { sub += w[j]; bits++; }
    const r = x - sub;
    if (r > 0) cdf += (bits % 2 ? -1 : 1) * Math.pow(r, k);
  }
  return Math.min(1, Math.max(0, 1 - cdf / den));
}

/** The most hits `thresholdHit` enumerates (2^n subsets); weaker hits beyond this are dropped. */
export const MAX_THRESHOLD_HITS = 4;

/**
 * P(a mon at `hp`% falls to `at`% or lower and is not KO'd) over `hits` that each land with their own probability.
 * A mon already at or below `at` does not "fall" to it, so the answer is 0. Used for Sitrus Berry, Emergency Exit and
 * Wimp Out. Same hit intervals as `sumUniformTail`.
 */
export function thresholdHit(hp: number, hits: readonly HitLoad[], at: number): number {
  if (hp <= at || at < 0) return 0;
  const hs = [...hits].filter(h => h.p > 0).sort((a, b) => b.p - a.p).slice(0, MAX_THRESHOLD_HITS);
  const n = hs.length;
  let total = 0;
  for (let m = 1; m < 1 << n; m++) {
    let pr = 1;
    const ivs: (readonly [number, number])[] = [];
    for (let j = 0; j < n; j++) {
      if (m & (1 << j)) { pr *= hs[j].p; ivs.push(hs[j].iv); } else pr *= 1 - hs[j].p;
    }
    total += pr * Math.max(0, sumTail(hp - at, ivs) - sumTail(hp, ivs));
  }
  return Math.min(1, Math.max(0, total));
}
