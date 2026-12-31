/**
 * The decision states of the fixtures, and a full `advise` of each with trial weights (S7 group 3). The states come from one
 * `evaluateSide` pass, so they are the states the evaluation advises from. A state depends on the config only through the
 * opponent posterior, which reads none of the group 3 weights, so one fold serves every trial.
 */
import {advise, matchJoint, type BattleState, type ObservedMine, type TurnConfigOverride} from '../../packages/vgc-core/src';
import {parseReplay} from '../replay/parse';
import {evaluateSide, OPTS} from '../cli/eval-replays';
import type {Fixture, FitTurn, Split} from './lib';

export interface Decision {
  replay: string;
  side: string;
  turn: number;
  winner: boolean;
  split: Split;
  full: boolean;
  real: [ObservedMine | undefined, ObservedMine | undefined];
  state: BattleState;
}

/** Turns with an observed action. `config` should carry the weights every trial keeps. */
export function decisions(fixtures: readonly Fixture[], config: TurnConfigOverride): Decision[] {
  const out: Decision[] = [];
  for (const f of fixtures) {
    const r = parseReplay(f.log, {id: f.id});
    for (const side of ['p1', 'p2'] as const) {
      evaluateSide(r, side, {
        keep: (t, _, state) => {
          if (t.completeness === 'none') return;
          out.push({
            replay: f.id, side, turn: t.turn, winner: r.winner === side, split: f.split, full: t.completeness === 'full',
            real: [t.real[0] ?? undefined, t.real[1] ?? undefined], state,
          });
        },
      }, {...OPTS, config});
    }
  }
  return out;
}

/** Every decision advised with `config`. A decision whose real action matches no evaluated joint is left out. */
export function trial(ds: readonly Decision[], config: TurnConfigOverride): FitTurn[] {
  return ds.flatMap(d => {
    const r = advise(d.state, {...OPTS, config, keepOutcomes: true});
    const joints = new Map((r.outcomes?.joints ?? []).map(j => [j.key, j]));
    const keys = r.ranked.map(x => x.key);
    const hit = keys.map(k => matchJoint(d.real, joints.get(k)!));
    if (!hit.includes(true)) return [];
    const {replay, side, turn, winner, split, full} = d;
    return [{replay, side, turn, winner, split, full, keys, hit, ev: r.ranked.map(x => x.ev)}];
  });
}

/** Share of turns where some joint's EV differs between the two scorings. */
export function changedShare(a: readonly FitTurn[], b: readonly FitTurn[], tolerance = 1e-9): number {
  const id = (t: FitTurn) => `${t.replay} ${t.side} ${t.turn}`;
  const other = new Map(b.map(t => [id(t), new Map(t.keys.map((k, i) => [k, t.ev[i]]))]));
  const changed = a.filter(t => {
    const o = other.get(id(t));
    return !o || o.size !== t.keys.length || t.keys.some((k, i) => !(Math.abs((o.get(k) ?? Infinity) - t.ev[i]) <= tolerance));
  }).length;
  return changed / (a.length || 1);
}
