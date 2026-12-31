import {calcDamage} from '../calc/damage';
import {toId} from '../format';
import {movePriority, compareOrder} from '../calc/speed';
import type {Boosts, CalcMon, FieldState} from '../calc/types';
import {isDisguiseIntact} from '../state/reducer';
import {faintedCount, toFieldState, toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {SideId, Warning} from '../types';
import {formChoices, oppAttacker, oppDefender} from './calcmon';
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
  /** 'worst' (default): try every forme the opponent could be in and keep the one worst for me. 'actual': the current forme only. */
  forms?: 'worst' | 'actual';
  /** Calculate my attacking or defending Pokémon in this forme (a Mega Evolution this turn) instead of its current one. */
  myForm?: string;
  /**
   * Stage changes this turn: `atk` and `spa` go on the attacker (an Intimidate), `def` and `spd` on the defender
   * (a Dondozo that a Tatsugiri commands this turn gets +2 in every stat, M7c C10).
   */
  boost?: Boost;
  /** The defender has lost its item (Knock Off earlier this turn, M7c C12c). */
  noItem?: boolean;
  /** The defender has used Roost this turn, so its Flying type is off (M7c C12e). */
  roost?: boolean;
}
export interface Boost {atk?: number; spa?: number; def?: number; spd?: number}
export interface DamageSummary {
  /** Mean damage as % of the defender's max HP, over the candidate mixture and the 16 rolls. */
  meanPct: number;
  /** Lowest and highest roll over every candidate with weight, as % of max HP. */
  minPct: number;
  maxPct: number;
  /** P(the hit KOs the defender at its current HP). */
  koProb: number;
  /** Mean of (defender max HP / attacker max HP): damage dealt as a share of the attacker's HP is `meanPct * hpRatio`. Absent when unknown (read it as 1). */
  hpRatio?: number;
  warnings: Warning[];
}

const ZERO = (warnings: Warning[] = []): DamageSummary => ({meanPct: 0, minPct: 0, maxPct: 0, koProb: 0, warnings});

const calcKey = (m: CalcMon) => JSON.stringify([m.species, m.nature, m.statPoints, m.item, m.ability, m.hpPct, m.status, m.boosts, m.itemConsumed]);

interface Stats {mean: number; ko: number; lo: number; hi: number; ratio: number}

/**
 * Damage of `move` from `attacker` to `defender` as a mixture over the hidden set of the opponent mon.
 * Opponent attacker: the mixture runs over its candidates. Opponent defender: bulk is the worst case,
 * and only its item and ability vary. A candidate that can still Mega Evolve (and Aegislash, which
 * attacks as Blade) is calculated in each possible forme, and the one worst for me is kept: the higher
 * damage when it attacks, the lower damage (more bulk) when it defends. `opts.forms: 'actual'` uses only
 * the current forme. Status moves and same-side pairs give zeros (and a warning for the pair). Never throws.
 */
export function expectedDamage(state: BattleState, attacker: MonRef, move: string, defender: MonRef, opts: QueryOpts = {}): DamageSummary {
  if (attacker.side === defender.side) return ZERO([{code: 'BadQuery', message: 'attacker and defender are on the same side'}]);
  const cat = moveCategory(move);
  if (cat !== 'Physical' && cat !== 'Special') return ZERO();
  const field = opts.field ?? toFieldState(state);
  const inf = inferenceOf(state);
  const worst = opts.forms !== 'actual';
  // Disguise absorbs the first damaging hit and takes a 1/8 chip instead (the calc does not model this).
  const target = state.sides[defender.side].team[defender.idx];
  const breaker = attacker.side === 'me' && /^(mold breaker|teravolt|turboblaze)$/i.test(state.sides.me.team[attacker.idx]?.set?.ability ?? '');
  if (target && isDisguiseIntact(target) && !breaker) {
    return {meanPct: 12.5, minPct: 12.5, maxPct: 12.5, koProb: target.hpPct <= 12.5 ? 1 : 0,
      warnings: [{code: 'DisguiseIntact', message: `${target.species}'s Disguise absorbs this hit (1/8 chip); the next hit does full damage`}]};
  }
  const shifted = (a: CalcMon, keys: readonly ('atk' | 'spa' | 'def' | 'spd')[]): CalcMon => {
    if (!opts.boost || !keys.some(k => opts.boost![k])) return a;
    const b: Boosts = {...a.boosts};
    for (const k of keys) if (opts.boost[k]) b[k] = Math.max(-6, Math.min(6, (b[k] ?? 0) + opts.boost[k]!));
    return {...a, boosts: b};
  };
  const run = (a0: CalcMon, d0: CalcMon): Stats => {
    const a = shifted(a0, ['atk', 'spa']), d1 = shifted(d0, ['def', 'spd']);
    const d = opts.noItem || opts.roost ? {...d1, ...(opts.noItem ? {item: undefined} : {}), ...(opts.roost ? {roosted: true} : {})} : d1;
    const r = calcDamage(a, move, d, field, {attackerSide: attacker.side, targets: opts.targets, isCrit: opts.isCrit});
    const hp = Math.max(1, Math.ceil(r.defenderMaxHp * (d.hpPct ?? 100) / 100));
    const pcts = r.rolls.map(x => x / r.defenderMaxHp * 100);
    return {mean: pcts.reduce((s, x) => s + x, 0) / pcts.length, ko: r.rolls.filter(x => x >= hp).length / r.rolls.length, lo: pcts[0], hi: pcts[pcts.length - 1], ratio: r.defenderMaxHp / r.attackerMaxHp};
  };
  try {
    // One entry per distinct set of formes to try; `pick` chooses the form that is worst for me.
    const groups = new Map<string, {w: number; tries: [CalcMon, CalcMon][]}>();
    const add = (tries: [CalcMon, CalcMon][], w: number) => {
      const k = tries.map(([x, y]) => calcKey(x) + '>' + calcKey(y)).join('#');
      const g = groups.get(k);
      if (g) g.w += w; else groups.set(k, {w, tries});
    };
    let oppDefends = false;
    if (attacker.side === 'opp') {
      const mon = inf.opp[attacker.idx];
      const mine = state.sides.me.team[defender.idx];
      if (!mon || !mine) return ZERO([{code: 'BadQuery', message: 'no such Pokémon'}]);
      const d = toMyCalcMon(mine, {alliesFainted: faintedCount(state, 'me'), myForm: opts.myForm});
      for (const c of mon.candidates) {
        const forms = worst ? formChoices(state, attacker.idx, c, 'attack', move) : [undefined];
        add(forms.map(f => [oppAttacker(state, attacker.idx, c, f), d] as [CalcMon, CalcMon]), c.w);
      }
    } else {
      oppDefends = true;
      const mon = inf.opp[defender.idx];
      const mine = state.sides.me.team[attacker.idx];
      if (!mon || !mine) return ZERO([{code: 'BadQuery', message: 'no such Pokémon'}]);
      const a = toMyCalcMon(mine, {alliesFainted: faintedCount(state, 'me'), myForm: opts.myForm});
      for (const c of mon.candidates) {
        const forms = worst ? formChoices(state, defender.idx, c, 'defend') : [undefined];
        add(forms.map(f => [a, oppDefender(state, defender.idx, cat, c, f)] as [CalcMon, CalcMon]), c.w);
      }
    }
    const total = [...groups.values()].reduce((s, g) => s + g.w, 0) || 1;
    let mean = 0, ko = 0, ratio = 0, lo = Infinity, hi = -Infinity;
    for (const g of groups.values()) {
      const all = g.tries.map(([a, d]) => run(a, d));
      const st = all.reduce((best, x) => (oppDefends ? x.mean < best.mean : x.mean > best.mean) ? x : best);
      const w = g.w / total;
      mean += w * st.mean; ko += w * st.ko; ratio += w * st.ratio;
      lo = Math.min(lo, st.lo); hi = Math.max(hi, st.hi);
    }
    return {meanPct: mean, minPct: lo, maxPct: hi, koProb: ko, hpRatio: ratio, warnings: []};
  } catch (e) {
    return ZERO([{code: 'QueryFailed', message: (e as Error).message}]);
  }
}

/**
 * Damage of an opponent spread move (Earthquake, Surf) to the attacker's own partner (M7c C3). The mixture runs over the
 * attacker's candidates; the partner is calculated with the bulk worst case for the category and its reveal or sheet.
 * Zeros with a warning for a bad index. Never throws.
 */
export function expectedOppAllyDamage(state: BattleState, attackerIdx: number, move: string, partnerIdx: number, opts: Pick<QueryOpts, 'targets' | 'field'> = {}): DamageSummary {
  const cat = moveCategory(move);
  if (cat !== 'Physical' && cat !== 'Special') return ZERO();
  const mon = inferenceOf(state).opp[attackerIdx];
  const partner = state.sides.opp.team[partnerIdx];
  if (!mon || !partner || attackerIdx === partnerIdx) return ZERO([{code: 'BadQuery', message: 'no such Pokémon'}]);
  const field = opts.field ?? toFieldState(state);
  try {
    const d = oppDefender(state, partnerIdx, cat);
    let mean = 0, ko = 0, ratio = 0, lo = Infinity, hi = -Infinity, total = 0;
    for (const c of mon.candidates) {
      const r = calcDamage(oppAttacker(state, attackerIdx, c), move, d, field, {attackerSide: 'opp', targets: opts.targets ?? 2});
      const hp = Math.max(1, Math.ceil(r.defenderMaxHp * (d.hpPct ?? 100) / 100));
      const pcts = r.rolls.map(x => x / r.defenderMaxHp * 100);
      mean += c.w * pcts.reduce((a, x) => a + x, 0) / pcts.length;
      ko += c.w * r.rolls.filter(x => x >= hp).length / r.rolls.length;
      ratio += c.w * r.defenderMaxHp / r.attackerMaxHp;
      lo = Math.min(lo, pcts[0]); hi = Math.max(hi, pcts[pcts.length - 1]);
      total += c.w;
    }
    if (total <= 0) return ZERO();
    return {meanPct: mean / total, minPct: lo, maxPct: hi, koProb: ko / total, hpRatio: ratio / total, warnings: []};
  } catch (e) {
    return ZERO([{code: 'QueryFailed', message: (e as Error).message}]);
  }
}

export interface OutspeedOpts {
  /** Moves for priority (default: no priority on either side). */
  oppMove?: string;
  myMove?: string;
  field?: FieldState;
  /** 'worst' (default): a candidate that can still Mega Evolve counts as whichever forme acts first. 'actual': the current forme only. */
  forms?: 'worst' | 'actual';
  /** Calculate my Pokémon in this forme (a Mega Evolution this turn): its speed changes with the forme. */
  myForm?: string;
  /** An item eaten before any move this turn (a terrain seed, M7b A8): holders count as having used it, which Unburden reads. */
  consumes?: string;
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
    const me0 = toMyCalcMon(mine, {myForm: opts.myForm});
    const me = opts.consumes && toId(me0.item ?? '') === toId(opts.consumes) ? {...me0, item: undefined, itemConsumed: true} : me0;
    const myM = {priority: opts.myMove ? movePriority(me, opts.myMove, field) : 0, speed: speedOf(me, field, 'me')};
    for (const c of mon.candidates) {
      const forms = opts.forms === 'actual' ? [undefined] : formChoices(state, oppIdx, c, 'attack', opts.oppMove);
      let o: 'a' | 'b' | 'tie' = 'b';
      for (const f of forms) {
        const oc0 = oppAttacker(state, oppIdx, c, f);
        const oc = opts.consumes && toId(oc0.item ?? '') === toId(opts.consumes) ? {...oc0, item: undefined, itemConsumed: true} : oc0;
        const r = compareOrder({priority: opts.oppMove ? movePriority(oc, opts.oppMove, field) : 0, speed: speedOf(oc, field, 'opp')}, myM, tr);
        // Worst for me: the opponent first, then a tie, then second.
        if (r === 'a' || (r === 'tie' && o === 'b')) o = r;
        if (r === 'a') break;
      }
      if (o === 'a') out.oppFirst += c.w; else if (o === 'b') out.oppSecond += c.w; else out.tie += c.w;
    }
  } catch { return {oppFirst: 0, tie: 1, oppSecond: 0}; }
  const t = out.oppFirst + out.tie + out.oppSecond || 1;
  out = {oppFirst: out.oppFirst / t, tie: out.tie / t, oppSecond: out.oppSecond / t};
  return out;
}
