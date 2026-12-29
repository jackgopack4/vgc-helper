import {canonicalName} from '../dex';
import {initInference} from '../infer/update';
import {apply, initBattle} from '../state/reducer';
import {isMegaForme} from '../state/select';
import type {BattleState} from '../state/types';
import type {Warning} from '../types';
import {resolvePreviewConfig, type PreviewConfig} from './config';
import {moveRolesOf} from './roles';
import type {PreviewInput, PreviewOptions} from './types';

export interface PreviewState {
  /** Private to the preview call. Never returned to a caller: see the comment in buildPreviewState. */
  state: BattleState;
  config: PreviewConfig;
  warnings: Warning[];
  /** False when no option can be built (too few sets, no opponent). `options` must then be empty. */
  usable: boolean;
  /** My set's species is not in gen 0: its matrix row is zeros. Index-aligned with state.sides.me.team. */
  unusableMe: boolean[];
  /** The opponent species does not resolve in gen 0. Index-aligned with state.sides.opp.team. */
  unknownOpp: boolean[];
  /** Same state with every Mega holder in base forme. Present only when two or more holders are on my team. */
  baseState?: BattleState;
}

const MAX_TEAM = 6;

/**
 * Validate the input and build the battle state the M5 queries read. Never throws.
 * The inputs are not mutated and the returned state is not shared between calls.
 */
export function buildPreviewState(input: PreviewInput, opts: PreviewOptions = {}): PreviewState {
  const {config, warnings: cfgWarnings} = resolvePreviewConfig(opts);
  const warnings: Warning[] = [...cfgWarnings];
  let me = Array.isArray(input?.me) ? input.me : [];
  let opp = Array.isArray(input?.opp) ? input.opp : [];
  const sheets = Array.isArray(input?.oppSheets) ? input.oppSheets : [];
  let usable = true;

  if (me.length < 4) {
    warnings.push({code: 'TeamTooSmall', message: `need at least 4 sets to pick a bring-4, got ${me.length}`});
    usable = false;
  } else if (me.length > MAX_TEAM) {
    warnings.push({code: 'TeamTruncated', message: `team has ${me.length} sets; using the first ${MAX_TEAM}`});
    me = me.slice(0, MAX_TEAM);
  }
  if (opp.length > MAX_TEAM) {
    warnings.push({code: 'TeamTruncated', message: `opponent has ${opp.length} species; using the first ${MAX_TEAM}`});
    opp = opp.slice(0, MAX_TEAM);
  }

  let state = initBattle({me, opp});
  // The preview scores a Mega holder as its Mega (the player brings it to Mega Evolve), so undo the base forme
  // that initBattle gives it. A team with two holders also gets base-forme rows (`baseState`).
  const startForms = state.sides.me.team.map(m => m.form);
  state = {...state, sides: {...state.sides, me: {...state.sides.me, team: state.sides.me.team.map(m => (m.set && isMegaForme(m.set.species) ? {...m, form: undefined} : m))}}};
  const unusableMe = me.map((s, i) => {
    const bad = !canonicalName('species', s.species);
    if (bad) warnings.push({code: 'UnknownEntity', message: `species "${s.species}" is not in Champions data; its row is zeros`, index: i});
    return bad;
  });

  if (sheets.length) {
    const r = apply(state, {type: 'OpponentSheetSeen', sheets, source: 'cli', confidence: 1});
    if (r.ok) state = r.state;
    else warnings.push({code: 'SheetIgnored', message: `${r.error.code}: ${r.error.message}; continuing with a closed sheet`});
  }
  if (state.sides.opp.team.length > MAX_TEAM) state = {...state, sides: {...state.sides, opp: {...state.sides.opp, team: state.sides.opp.team.slice(0, MAX_TEAM)}}};
  if (state.sides.opp.team.length === 0) {
    warnings.push({code: 'NoOpponent', message: 'no opponent species and no usable sheet'});
    usable = false;
  }

  const unknownOpp = state.sides.opp.team.map((m, j) => {
    const bad = !canonicalName('species', m.species);
    if (bad) warnings.push({code: 'UnknownEntity', message: `opponent species "${m.species}" is not in Champions data; its column is neutral`, index: j});
    return bad;
  });

  // This writes BattleState.inference outside `step`, which M5 reserves for `step`. It is safe here:
  // the state is private to one preview call and is never returned. M8 must build its battle state with `step`.
  const init = initInference(state, {maxCandidates: config.candidateCap, ...opts.infer});
  state = {...state, inference: init.inference};
  warnings.push(...init.warnings);
  init.inference.opp.forEach((m, j) => {
    if (m.lowConfidence && !unknownOpp[j]) {
      warnings.push({code: 'LowConfidence', message: `${m.species}: low-confidence prior (${m.flags.join(', ') || m.mode})`, index: j});
    }
  });

  const holders = state.sides.me.team.filter(m => m.set && moveRolesOf(m.set).megaHolder).length;
  const baseState: BattleState | undefined = holders >= 2
    ? {...state, sides: {...state.sides, me: {...state.sides.me, team: state.sides.me.team.map((m, i) => (startForms[i] ? {...m, form: startForms[i]} : m))}}}
    : undefined;
  return {state, config, warnings, usable, unusableMe, unknownOpp, baseState};
}
