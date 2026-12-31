import type {BattleEvent} from '../events';
import {initInference} from '../infer/update';
import {step} from '../infer/step';
import {findMon} from '../state/reducer';
import type {ApplyResult, BattleState, Slot, StateIssue} from '../state/types';
import {resolveTurnConfig} from './config';
import {effectiveLevels, levelLikelihood, observedInList, updatePosterior} from './levels';
import {oppPolicy} from './opponent';
import {
  LEVELS, type Level, type LevelTracker, type ObservedOpp, type OppJointProb, type TargetRef, type TurnConfig, type TurnOptions,
} from './types';

type Pending = NonNullable<LevelTracker['pending']>;
const SLOTS: readonly Slot[] = [0, 1];

const init = (cfg: TurnConfig): LevelTracker => ({posterior: effectiveLevels(cfg.prior, cfg), history: []});

/** The first action of a turn: any move, or a switch that replaces a live mon. */
function isActionEvent(state: BattleState, ev: BattleEvent): boolean {
  if (ev.type === 'MoveUsed') return true;
  if (ev.type !== 'SwitchedIn' || !ev.replaces) return false;
  const i = findMon(state, ev.side, ev.replaces);
  return i >= 0 && !state.sides[ev.side].team[i].fainted;
}

/** Resolve a move's target species to a target from the opponent's view. `ally`: the target is on the opponent's side. */
function targetOf(state: BattleState, species: string | undefined, selfIdx: number, ally: boolean): TargetRef | undefined {
  if (!species) return undefined;
  const mine = ally ? -1 : findMon(state, 'me', species);
  if (mine >= 0) {
    const s = state.sides.me.actives.indexOf(mine);
    return s >= 0 ? {kind: 'foe', slot: s as Slot} : undefined;
  }
  const theirs = findMon(state, 'opp', species);
  if (theirs < 0) return undefined;
  return theirs === selfIdx ? {kind: 'self'} : {kind: 'ally'};
}

/** Record this event's opponent observation into `p`, when it is one. Pure; returns the new pending. */
function record(state: BattleState, ev: BattleEvent, p: Pending): Pending {
  const conf = Math.min(p.conf, ev.confidence);
  if (ev.type === 'MoveUsed' && ev.side === 'opp') {
    const idx = findMon(state, 'opp', ev.species);
    const slot = p.actives.indexOf(idx);
    if (idx < 0 || slot < 0 || p.obs[slot]) return p;
    const mine = ev.target && !ev.targetAlly ? findMon(state, 'me', ev.target) : -1;
    const targetIdx = ev.target ? (mine >= 0 ? mine : findMon(state, 'opp', ev.target)) : -1;
    const target = targetOf(state, ev.target, idx, !!ev.targetAlly);
    const o: ObservedOpp = {kind: 'move', move: ev.move, ...(targetIdx >= 0 ? {targetIdx} : {}), ...(target ? {target} : {})};
    const obs: Pending['obs'] = [p.obs[0], p.obs[1]];
    obs[slot] = o;
    return {...p, obs, conf};
  }
  if (ev.type === 'SwitchedIn' && ev.side === 'opp' && ev.replaces) {
    const from = findMon(state, 'opp', ev.replaces);
    const slot = p.actives.indexOf(from);
    // A replacement for a fainted Pokémon is a refill, not the choice of this turn.
    if (from < 0 || slot < 0 || p.obs[slot] || state.sides.opp.team[from].fainted) return p;
    const to = findMon(state, 'opp', ev.species);
    if (to < 0) return p;
    const obs: Pending['obs'] = [p.obs[0], p.obs[1]];
    obs[slot] = {kind: 'switch', to, ...(state.sides.opp.team[to].brought ? {} : {unseen: true as const})};
    return {...p, obs, conf};
  }
  return p;
}

/** Close the turn: likelihood per level, posterior update, history. */
function finish(t: LevelTracker, p: Pending, cfg: TurnConfig, warnings: StateIssue[]): LevelTracker {
  const obs: Pending['obs'] = [p.obs[0], p.obs[1]];
  let unmodeled = p.unmodeled;
  for (const s of SLOTS) {
    const o = obs[s];
    if (!o) continue;
    const known = LEVELS.some(l => observedInList(p.dists[l] ?? [], s, o));
    if (!known) {
      obs[s] = undefined;
      unmodeled += 1;
      warnings.push({code: 'ObservedActionUnmodeled', message: `opponent slot ${s} action is outside the modeled list`});
    }
  }
  const likelihood: Partial<Record<Level, number>> = {};
  for (const l of LEVELS) if (p.dists[l]) likelihood[l] = levelLikelihood(p.dists[l] as OppJointProb[], obs);
  const any = obs[0] || obs[1];
  const posterior = any ? updatePosterior(t.posterior, likelihood, p.conf, cfg) : t.posterior;
  return {posterior, history: [...t.history, {turn: p.turn, likelihood, posterior, unmodeled}]};
}

/**
 * `step` plus the opponent level update. Same pattern as inference: the result's `prev` is the input state,
 * which carries the old `levels`, so `undo` restores the posterior with no replay.
 */
export function observe(state: BattleState, ev: BattleEvent, opts: TurnOptions = {}): ApplyResult {
  const resolved = resolveTurnConfig(opts);
  const cfg = resolved.config;
  const base: BattleState = state.inference ? state : {...state, inference: initInference(state, opts.infer).inference};
  const r = step(base, ev, opts.infer);
  if (!r.ok) return r;
  let t = base.levels ?? init(cfg);
  const warnings: StateIssue[] = [...r.warnings];
  let pending = t.pending;
  if (isActionEvent(base, ev) && pending?.turn !== base.turn) {
    const dists: Pending['dists'] = {};
    for (const l of LEVELS) if (cfg.levels[l].implemented) dists[l] = oppPolicy(base, l, cfg).full;
    pending = {turn: base.turn, actives: [...base.sides.opp.actives], dists, obs: [undefined, undefined], conf: 1, unmodeled: 0};
  }
  if (pending) pending = record(base, ev, pending);
  if (ev.type === 'TurnEnded' && pending) {
    t = finish({...t, pending: undefined}, pending, cfg, warnings);
    pending = undefined;
  }
  const levels: LevelTracker = pending ? {...t, pending} : {posterior: t.posterior, history: t.history};
  return {ok: true, state: {...r.state, levels}, warnings};
}

/** Like `stepAll`, with the level update. Stops at the first error and reports its index. */
export function observeAll(state: BattleState, events: BattleEvent[], opts: TurnOptions = {}): {state: BattleState; warnings: StateIssue[]; error?: StateIssue & {index: number}} {
  let cur = state;
  const warnings: StateIssue[] = [];
  for (let i = 0; i < events.length; i++) {
    const r = observe(cur, events[i], opts);
    if (!r.ok) return {state: cur, warnings, error: {...r.error, index: i}};
    cur = r.state;
    warnings.push(...r.warnings);
  }
  return {state: cur, warnings};
}
