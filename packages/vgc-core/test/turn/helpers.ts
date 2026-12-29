import {initBattle, type BattleEvent, type BattleState, type PokemonSet} from '../../src';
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
