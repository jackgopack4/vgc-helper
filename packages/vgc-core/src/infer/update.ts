import {canonicalName, lookupMove} from '../dex';
import type {BattleEvent} from '../events';
import {findMon} from '../state/reducer';
import {faintedCount, toMyCalcMon} from '../state/select';
import type {BattleState, MonState, StateIssue} from '../state/types';
import type {SideId, Warning} from '../types';
import {abilityFits} from './abilities';
import {buildMonInference} from './candidates';
import {INFER_CONFIG, withConfig, type InferConfig} from './config';
import {sameId, type Ctx} from './ctx';
import {inferField} from './field';
import {damageEvidence} from './evidence/damage';
import {speedEvidence} from './evidence/speed';
import {armTriggers, isMegaForme, megaDelayEvidence, onAbilityRevealed, onItemRevealed, onMegaEvolved, onOppMove, onOppSwitchIn, resolveArmed} from './evidence/reveal';
import {moveCategory} from './rules';
import type {InferenceState, LiveMon, MonInference, PendingHit} from './types';

export interface UpdateOpts {
  config?: Partial<InferConfig>;
  /** Warnings that `apply` returned for this event (MoveNotInSet marks a called or copied move). */
  applyWarnings?: readonly StateIssue[];
}

const live = (m: MonState): LiveMon => ({form: m.form, hpPct: m.hpPct, status: m.status, boosts: m.boosts, itemConsumed: m.revealed.itemConsumed});

/** Build the inference for the opponent team of `state` from scratch. */
export function initInference(state: BattleState, config?: Partial<InferConfig>): {inference: InferenceState; warnings: Warning[]} {
  const cfg = withConfig(config);
  const warnings: Warning[] = [];
  const opp: MonInference[] = state.sides.opp.team.map((m, i) => {
    const r = buildMonInference(m.species, m.sheet, cfg);
    warnings.push(...r.warnings.map(w => ({...w, index: i})));
    return seedFromReveals(r.mon, m);
  });
  return {inference: {opp, turn: {n: state.turn, moves: []}, armed: [], myHp: {}}, warnings};
}

/** A state that already has reveals (mid-battle start): fold them into a fresh candidate set. */
function seedFromReveals(mon: MonInference, m: MonState): MonInference {
  let out: MonInference = {...mon, revealedMoves: m.revealed.moves.map(x => canonicalName('move', x) ?? x)};
  if (out.mode === 'open') return out;
  const keep = (pred: (c: MonInference['candidates'][number]) => boolean) => {
    const kept = out.candidates.filter(pred);
    if (!kept.length) return;
    const t = kept.reduce((a, c) => a + c.w, 0);
    out = {...out, candidates: kept.map(c => ({...c, w: c.w / t}))};
  };
  if (m.revealed.item) keep(c => sameId(c.item, m.revealed.item));
  if (m.revealed.ability) keep(c => abilityFits(c, m.revealed.ability!));
  return out;
}

const notFullActives = (s: BattleState): string[] => (['me', 'opp'] as const).flatMap(side =>
  s.sides[side].actives.flatMap(i => (i !== null && s.sides[side].team[i].hpPct < 100 ? [`${side}:${i}`] : [])));

function makePending(c: Ctx, ev: Extract<BattleEvent, {type: 'MoveUsed'}>): PendingHit | undefined {
  const side: SideId = ev.side;
  const aIdx = findMon(c.before, side, ev.species);
  if (aIdx < 0) return undefined;
  const cat = moveCategory(ev.move);
  if (cat !== 'Physical' && cat !== 'Special') return undefined;
  const move = canonicalName('move', ev.move) ?? ev.move;
  const defSide: SideId = side === 'me' ? 'opp' : 'me';
  const def = c.before.sides[defSide];
  const actives = def.actives.filter((i): i is number => i !== null && !def.team[i].fainted);
  const target = (lookupMove(move) as {target?: string} | undefined)?.target;
  let targets: number[] = [];
  let ambiguous = false;
  if (target === 'allAdjacentFoes' || target === 'allAdjacent') targets = actives;
  else if (ev.target) {
    // A hit on the attacker's own side is not evidence about a foe, even when a foe has the same species.
    const t = ev.targetAlly ? -1 : findMon(c.before, defSide, ev.target);
    if (t >= 0) targets = [t];
  } else if (actives.length === 1) targets = actives;
  else if (actives.length > 1) { targets = actives; ambiguous = true; }
  const attacker = c.before.sides[side].team[aIdx];
  let attackerCalc;
  if (side === 'me') { try { attackerCalc = toMyCalcMon(attacker, {alliesFainted: faintedCount(c.before, 'me')}); } catch { attackerCalc = undefined; } }
  const field = inferField(c.before);
  if (c.inf.turn.helped?.some(h => h.side === side && h.idx === aIdx)) field.sides = {...field.sides, [side]: {...field.sides?.[side], helpingHand: true}};
  return {
    attackerSide: side, attackerIdx: aIdx, move, targets, targetCount: actives.length >= 2 ? 2 : 1, ambiguous,
    hpBefore: Object.fromEntries(targets.map(t => [t, def.team[t].hpPct])), attackerLive: live(attacker), attackerCalc,
    field, used: [],
  };
}

/**
 * Update the inference for one applied event. `before` and `after` are the states around `apply(before, ev)`.
 * Pure: neither state is changed, and the result is a new InferenceState.
 */
export function updateInference(before: BattleState, after: BattleState, ev: BattleEvent, opts: UpdateOpts = {}): {inference: InferenceState; warnings: Warning[]} {
  const cfg = opts.config ? withConfig(opts.config) : INFER_CONFIG;
  const warnings: Warning[] = [];
  let base = before.inference;
  if (!base) { const r = initInference(before, opts.config); base = r.inference; }

  if (ev.type === 'OpponentTeamSeen' || ev.type === 'OpponentSheetSeen') {
    const r = initInference(after, opts.config);
    return {inference: {...r.inference, myHp: base.myHp, megaUsed: base.megaUsed}, warnings: [...warnings, ...r.warnings]};
  }
  if (base.opp.length !== after.sides.opp.team.length) {
    const r = initInference(after, opts.config);
    base = {...r.inference, myHp: base.myHp};
    warnings.push(...r.warnings);
  }

  const c: Ctx = {before, after, ev, cfg, inf: {...base}, warnings, applyWarnings: opts.applyWarnings ?? []};

  if (ev.type === 'MoveUsed' || ev.type === 'TurnEnded') {
    resolveArmed(c);
    c.inf = {...c.inf, pending: undefined};
  }

  // Mega Evolution: the reducer set a Mega forme on an opponent mon.
  after.sides.opp.team.forEach((m, i) => {
    if (isMegaForme(m.form) && before.sides.opp.team[i]?.form !== m.form) onMegaEvolved(c, i, m.form);
  });

  switch (ev.type) {
    case 'ItemRevealed': onItemRevealed(c, ev); break;
    case 'AbilityRevealed': onAbilityRevealed(c, ev); break;
    case 'SwitchedIn':
      if (ev.side === 'opp') { const i = findMon(after, 'opp', ev.species); if (i >= 0) onOppSwitchIn(c, i); }
      break;
    case 'MoveUsed': {
      const idx = findMon(after, ev.side, ev.species);
      const moved = {side: ev.side, idx, move: canonicalName('move', ev.move) ?? ev.move, confidence: ev.confidence, ...(ev.outOfOrder ? {outOfOrder: true} : {})};
      if (idx >= 0) speedEvidence(c, moved);
      if (ev.side === 'opp') onOppMove(c, ev);
      if (!c.inf.turn.moves.length) c.inf = {...c.inf, turn: {...c.inf.turn, notFull: notFullActives(before)}};
      if (idx >= 0 && !ev.failed && sameId(ev.move, 'Helping Hand')) {
        const named = ev.target ? findMon(before, ev.side, ev.target) : -1;
        const ally = named >= 0 ? named : before.sides[ev.side].actives.find((i): i is number => i !== null && i !== idx);
        if (ally !== undefined) c.inf = {...c.inf, turn: {...c.inf.turn, helped: [...(c.inf.turn.helped ?? []), {side: ev.side, idx: ally}]}};
      }
      if (idx >= 0) c.inf = {...c.inf, turn: {...c.inf.turn, moves: [...c.inf.turn.moves, moved]}};
      const p = makePending(c, ev);
      if (p) c.inf = {...c.inf, pending: p};
      break;
    }
    case 'HpChanged': {
      damageEvidence(c);
      if (ev.side === 'me' && ev.hp !== undefined) {
        const i = findMon(after, 'me', ev.species);
        if (i >= 0) c.inf = {...c.inf, myHp: {...c.inf.myHp, [i]: ev.hp}};
      }
      break;
    }
    case 'Revived': {
      // The exact HP recorded before the faint is stale.
      const i = ev.side === 'me' ? findMon(after, 'me', ev.species) : -1;
      if (i < 0) break;
      const myHp = {...c.inf.myHp};
      if (ev.hp === undefined) delete myHp[i]; else myHp[i] = ev.hp;
      c.inf = {...c.inf, myHp};
      break;
    }
    case 'VolatileChanged': {
      // Champions Encore queues the new move again, so earlier moves did not move ahead of it.
      const idx = findMon(after, ev.side, ev.species);
      if (idx < 0 || !after.sides[ev.side].team[idx].volatiles?.encore || before.sides[ev.side].team[idx].volatiles?.encore) break;
      const mon = {side: ev.side, idx};
      c.inf = {...c.inf, turn: {...c.inf.turn, moves: c.inf.turn.moves.map(m => ({...m, requeued: [...(m.requeued ?? []), mon]}))}};
      break;
    }
    case 'TurnEnded':
      megaDelayEvidence(c);
      c.inf = {...c.inf, turn: {n: after.turn, moves: []}, pending: undefined, armed: []};
      break;
    default: break;
  }
  if (ev.type === 'HpChanged' || ev.type === 'StatChanged' || ev.type === 'SwitchedIn' || ev.type === 'FieldChanged') armTriggers(c);
  return {inference: c.inf, warnings: c.warnings};
}
