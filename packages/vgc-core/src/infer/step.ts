import type {BattleEvent} from '../events';
import {apply} from '../state/reducer';
import type {ApplyResult, BattleState, StateIssue} from '../state/types';
import type {InferConfig} from './config';
import {initInference, updateInference} from './update';

/**
 * `apply` plus inference. Returns the reducer's error unchanged (inference is not touched on error).
 * Battles with turn advice use `observe` (turn/track.ts), which calls this and then updates the opponent level posterior.
 * `after.prev` is `before`, and `before` carries the old inference, so `undo` restores it for free.
 */
export function step(state: BattleState, ev: BattleEvent, config?: Partial<InferConfig>): ApplyResult {
  const before: BattleState = state.inference ? state : {...state, inference: initInference(state, config).inference};
  const r = apply(before, ev);
  if (!r.ok) return r;
  const u = updateInference(before, r.state, ev, {config, applyWarnings: r.warnings});
  return {ok: true, state: {...r.state, inference: u.inference}, warnings: [...r.warnings, ...u.warnings]};
}

/** Like applyAll, with inference. Stops at the first error and reports its index. */
export function stepAll(state: BattleState, events: BattleEvent[], config?: Partial<InferConfig>): {state: BattleState; warnings: StateIssue[]; error?: StateIssue & {index: number}} {
  let cur = state;
  const warnings: StateIssue[] = [];
  for (let i = 0; i < events.length; i++) {
    const r = step(cur, events[i], config);
    if (!r.ok) return {state: cur, warnings, error: {...r.error, index: i}};
    cur = r.state;
    warnings.push(...r.warnings);
  }
  return {state: cur, warnings};
}
