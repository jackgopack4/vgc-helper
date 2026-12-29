import {initBattle, type Action, type BattleEvent, type BattleState, type JointAction, type PokemonSet, type Slot, type TargetRef} from '../../src';
import {jointKey} from '../../src/turn/actions';
import {TURN_CONFIG} from '../../src/turn/config';
import type {OppActionInfo} from '../../src/turn/opponent';
import {orderCtx} from '../../src/turn/order';
import type {ResolveCtx} from '../../src/turn/resolve';
import {DamageTable} from '../../src/turn/table';
import type {TurnConfig} from '../../src/turn/types';
import {mySets, run} from '../infer/helpers';

export {mySets, mkSet, run, ev, inf, sumW} from '../infer/helpers';

const baseName = (species: string): string => species.replace(/-Mega(-[XYZ])?$/, '');

export interface ScenarioOpts {
  /** My team (default: the fixture paste). */
  me?: PokemonSet[];
  /** Opponent team species. */
  opp: string[];
  /** My bring-4 as team indices (default 0..3). The first two lead. */
  bring?: number[];
  /** Opponent leads as indices into `opp` (default 0, 1). */
  oppLead?: [number, number];
  /** Events applied after the leads (plain objects; `source` and `confidence` are filled in). */
  events?: Record<string, unknown>[];
}

/** A battle at the start of turn 1: both sides' leads in, my bring-4 known. */
export function scenario(o: ScenarioOpts): BattleState {
  const me = o.me ?? mySets;
  const bring = o.bring ?? [0, 1, 2, 3];
  const oppLead = o.oppLead ?? [0, 1];
  let s = initBattle({me, opp: o.opp});
  s = run(s, {type: 'BroughtRevealed', side: 'me', species: bring.map(i => baseName(me[i].species))});
  s = run(s,
    {type: 'SwitchedIn', side: 'me', species: baseName(me[bring[0]].species), slot: 0},
    {type: 'SwitchedIn', side: 'me', species: baseName(me[bring[1]].species), slot: 1},
    {type: 'SwitchedIn', side: 'opp', species: o.opp[oppLead[0]], slot: 0},
    {type: 'SwitchedIn', side: 'opp', species: o.opp[oppLead[1]], slot: 1});
  return o.events?.length ? run(s, ...o.events) : s;
}

export type {BattleEvent};

export const ctxOf = (state: BattleState, cfg: TurnConfig = TURN_CONFIG): ResolveCtx => {
  const table = new DamageTable(state, cfg);
  return {state, cfg, table, order: orderCtx(state, cfg, table.baseField)};
};

export const mv = (slot: Slot, move: string, target: TargetRef, mega?: true): Action => ({kind: 'move', slot, move, target, ...(mega ? {mega} : {})});
export const sw = (slot: Slot, to: number): Action => ({kind: 'switch', slot, to});
export const pass = (slot: Slot): Action => ({kind: 'pass', slot});
export const joint = (a: Action, b: Action): JointAction => ({actions: [a, b], key: jointKey([a, b])});
export const FOE0: TargetRef = {kind: 'foe', slot: 0};
export const FOE1: TargetRef = {kind: 'foe', slot: 1};
export const SELF: TargetRef = {kind: 'self'};
export const SIDE: TargetRef = {kind: 'side'};

/** An opponent action for the resolver (the policy fields are not read there). */
export function oppMove(state: BattleState, slot: Slot, move: string, target: TargetRef): OppActionInfo {
  const idx = state.sides.opp.actives[slot]!;
  const protect = /^(protect|detect)$/i.test(move);
  return {action: {kind: 'move', slot, idx, move, target}, weight: 1, kind: protect ? 'protect' : 'move', hits: [], score: 0};
}
export function oppSwitch(state: BattleState, slot: Slot, to: number | 'unknown'): OppActionInfo {
  const idx = state.sides.opp.actives[slot]!;
  return {action: {kind: 'switch', slot, idx, to}, weight: 1, kind: 'switch', hits: [], score: 0};
}
export const oppPass = (slot: Slot): OppActionInfo => ({action: {kind: 'pass', slot}, weight: 1, kind: 'pass', hits: [], score: 0});
