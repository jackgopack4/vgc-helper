/** Opponent-level scoring for S7 group 2: `observe` folds only, no `advise`. */
import {initBattle, observe, updatePosterior, type BattleEvent, type BattleState, type TurnOptions} from '../../packages/vgc-core/src';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {effectiveLevels} from '../../packages/vgc-core/src/turn/levels';
import type {LevelTracker, Posterior, TurnConfig} from '../../packages/vgc-core/src/turn/types';
import {parseReplay, type ParsedReplay, type Player, type ReplayTurn} from '../replay/parse';
import {levelScores, OPTS, type LevelScore} from '../cli/eval-replays';
import type {Fixture, Split} from './lib';

export const FITTED_LEVELS = ['beginner', 'intermediate'] as const;
export type FittedLevel = (typeof FITTED_LEVELS)[number];

export interface LevelTurn {
  replay: string;
  side: Player;
  turn: number;
  winner: boolean;
  split: Split;
  scores: Partial<Record<FittedLevel, LevelScore>>;
  conf: number;
  /** False for a game's last turn when the log has no `TurnEnded`: it is predicted, but `observe` never updates from it. */
  closed: boolean;
}

/** One decided turn as the S8 measurement needs it. */
export interface TurnSeen {
  turn: ReplayTurn;
  pending: NonNullable<LevelTracker['pending']>;
  /** The state just before the event that first created `pending`: it holds the posterior from earlier turns. */
  before: BattleState;
  /** The state after the turn's events. */
  after: BattleState;
}

/**
 * The opponent turns of one side that carry evidence, in turn order. `onTurn` also receives the turns with no evidence,
 * such as one whose only action is unlisted.
 */
export function levelTurns(
  r: ParsedReplay, side: Player, split: Split, opts: TurnOptions = OPTS, onTurn?: (seen: TurnSeen) => void,
): LevelTurn[] {
  if (!r.sheets) return [];
  const sets = r.sheets[side].sets;
  let state = initBattle({me: sets});
  const view = side === 'p1' ? 'p1View' : 'p2View';
  const out: LevelTurn[] = [];
  let failed = false;
  const fold = (ev: BattleEvent) => {
    const x = observe(state, ev, opts);
    if (x.ok) state = x.state; else failed = true;
  };
  for (const t of r.turns) {
    const before = state.turn;
    let pending: LevelTracker['pending'];
    let decision: BattleState | undefined;
    for (const ev of t.events[view]) {
      if (ev.type === 'TurnEnded') pending = state.levels?.pending;
      const was = state;
      fold(ev);
      if (failed) return out;
      if (!decision && state.levels?.pending?.turn === before && was.levels?.pending?.turn !== before) decision = was;
    }
    const closed = pending !== undefined;
    pending ??= state.levels?.pending;
    if (t.n === 0 || !pending || pending.turn !== before || t.unreliable) continue;
    if (decision) onTurn?.({turn: t, pending, before: decision, after: state});
    const scores = levelScores(pending);
    if (scores.beginner || scores.intermediate) {
      out.push({replay: r.id, side, turn: t.n, winner: r.winner === side, split, scores, conf: pending.conf, closed});
    }
  }
  return out;
}

export function levelPass(fixtures: readonly Fixture[], opts: TurnOptions = OPTS): LevelTurn[] {
  return fixtures.flatMap(f => {
    const r = parseReplay(f.log, {id: f.id});
    return (['p1', 'p2'] as const).flatMap(side => levelTurns(r, side, f.split, opts));
  });
}

/** The prior for a beginner:intermediate ratio. `advanced` stays as stored. */
export function priorForRatio(ratio: number, stored: Posterior): Posterior {
  const room = stored.beginner + stored.intermediate;
  return {beginner: room * ratio / (1 + ratio), intermediate: room / (1 + ratio), advanced: stored.advanced};
}

export interface MixTurn {turn: LevelTurn; logLikelihood: number; top1Level: FittedLevel}

/**
 * The engine's sequential prediction: before each turn the posterior so far weights the two levels, then the turn updates it.
 * `final` holds each side's posterior after its last turn.
 */
export function mixture(turns: readonly LevelTurn[], prior: Posterior, cfg: TurnConfig = resolveTurnConfig().config):
  {turns: MixTurn[]; final: Posterior[]} {
  const post = new Map<string, Posterior>();
  const out: MixTurn[] = [];
  for (const t of turns) {
    const key = `${t.replay} ${t.side}`;
    const w = post.get(key) ?? effectiveLevels(prior, cfg);
    const L = {beginner: Math.exp(t.scores.beginner?.logLikelihood ?? 0), intermediate: Math.exp(t.scores.intermediate?.logLikelihood ?? 0)};
    out.push({
      turn: t, logLikelihood: Math.log(w.beginner * L.beginner + w.intermediate * L.intermediate),
      top1Level: w.beginner > w.intermediate ? 'beginner' : 'intermediate',
    });
    post.set(key, t.closed ? updatePosterior(w, L, t.conf, cfg) : w);
  }
  return {turns: out, final: [...post.values()]};
}
