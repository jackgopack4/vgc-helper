import type {BattleEvent} from '../events';
import type {BattleState, StateIssue} from '../state/types';
import type {Warning} from '../types';
import {buildMonInference, type Fixed} from './candidates';
import type {InferConfig} from './config';
import {conflictUpdate} from './normalize';
import type {Candidate, InferenceState, MonInference} from './types';

/** Working state of one `updateInference` call. Nothing here is shared with an earlier state. */
export interface Ctx {
  before: BattleState;
  after: BattleState;
  ev: BattleEvent;
  cfg: InferConfig;
  /** Shallow copy of the inference state. Replace fields, never mutate what they point at. */
  inf: InferenceState;
  warnings: Warning[];
  applyWarnings: readonly StateIssue[];
}

export const setMon = (c: Ctx, idx: number, mon: MonInference): void => {
  if (mon === c.inf.opp[idx]) return;
  const opp = [...c.inf.opp];
  opp[idx] = mon;
  c.inf = {...c.inf, opp};
};

export const warn = (c: Ctx, code: string, message: string, index?: number): void => {
  c.warnings.push(index === undefined ? {code, message} : {code, message, index});
};

export const sameId = (a: string | undefined, b: string | undefined): boolean => (a ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') === (b ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Rebuild one mon from its sheet and reveals after a hard conflict removed every candidate. */
export function resetMon(c: Ctx, idx: number, extra: Fixed): void {
  const old = c.inf.opp[idx];
  const m = c.after.sides.opp.team[idx];
  const fixed: Fixed = {item: m.revealed.item, ability: m.revealed.ability, ...extra};
  const {mon: built} = buildMonInference(m.species, m.sheet, c.cfg, fixed);
  const mon: MonInference = {
    ...built, revealedMoves: old.revealedMoves, stint: old.stint, lowConfidence: true,
    flags: [...new Set([...old.flags, ...built.flags, 'InferenceReset'])],
  };
  setMon(c, idx, mon);
  warn(c, 'InferenceReset', `every candidate for ${old.species} conflicts with what was revealed; candidates rebuilt from the reveals (low confidence)`, idx);
}

/**
 * Eliminate (confidence >= hardConfidence) or down-weight the candidates for which `conflicts` is true.
 * `reset` says what to pin if that would remove every candidate; without it the update is skipped.
 */
export function applyConflict(c: Ctx, idx: number, conflicts: (cand: Candidate) => boolean, confidence: number, reset?: Fixed): void {
  const mon = c.inf.opp[idx];
  const r = conflictUpdate(mon, mon.candidates.map(conflicts), confidence, c.cfg, idx);
  c.warnings.push(...r.warnings);
  if (r.allRemoved) {
    if (reset) resetMon(c, idx, reset);
    else warn(c, 'InferenceContradiction', `the evidence conflicts with every candidate for ${mon.species}; weights were not changed`, idx);
    return;
  }
  setMon(c, idx, r.mon);
}
