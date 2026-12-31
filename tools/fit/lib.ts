/** Shared scoring for the S7 fits: a turn's joint EVs, which joints agree with the real action, and the softmax likelihood. */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {matchJoint, type ObservedMine, type TurnOptions} from '../../packages/vgc-core/src';
import {byEvThenKey, rescore, type RescoreWeights} from '../../packages/vgc-core/src/turn/rescore';
import type {SearchResult} from '../../packages/vgc-core/src/turn/types';
import {parseReplay} from '../replay/parse';
import {evaluateSide, OPTS, type SideRecord, type TurnRecord} from '../cli/eval-replays';
import {prng} from '../cli/eval-stats';

export type Outcomes = NonNullable<SearchResult['outcomes']>;
export type Split = 'fit' | 'held';

/** One side of one replay turn that has a real action the engine listed. */
export interface FitTurn {
  replay: string;
  side: string;
  turn: number;
  winner: boolean;
  split: Split;
  full: boolean;
  keys: string[];
  /** `hit[i]`: joint `keys[i]` agrees with the real action. */
  hit: boolean[];
  ev: number[];
}

export interface Excluded {unmatched: number; noAction: number}

/** Which joints of `outcomes` agree with the observed slots. */
export const hitsOf = (rec: TurnRecord, outcomes: Outcomes): boolean[] => {
  const real: [ObservedMine | undefined, ObservedMine | undefined] = [rec.real[0] ?? undefined, rec.real[1] ?? undefined];
  return outcomes.joints.map(j => matchJoint(real, j));
};

/** log Σ exp(x), stable. */
export function logSumExp(xs: readonly number[]): number {
  let top = -Infinity;
  for (const x of xs) if (x > top) top = x;
  if (top === -Infinity) return -Infinity;
  let s = 0;
  for (const x of xs) s += Math.exp(x - top);
  return top + Math.log(s);
}

/** log P(real action) under softmax(EV / tau). */
export function turnLogLikelihood(t: Pick<FitTurn, 'ev' | 'hit'>, tau: number): number {
  const all: number[] = [], hits: number[] = [];
  for (let i = 0; i < t.ev.length; i++) {
    const x = t.ev[i] / tau;
    all.push(x);
    if (t.hit[i]) hits.push(x);
  }
  return logSumExp(hits) - logSumExp(all);
}

export const meanLogLikelihood = (turns: readonly FitTurn[], tau: number): number =>
  turns.reduce((a, t) => a + turnLogLikelihood(t, tau), 0) / (turns.length || 1);

/** 40 temperatures a constant ratio apart, 2 to 200. */
export const TAUS: readonly number[] = Array.from({length: 41}, (_, i) => 2 * Math.pow(100, i / 40));

export function bestTau(turns: readonly FitTurn[]): {tau: number; ll: number} {
  let best = {tau: TAUS[0], ll: -Infinity};
  for (const tau of TAUS) {
    const ll = meanLogLikelihood(turns, tau);
    if (ll > best.ll) best = {tau, ll};
  }
  return best;
}

/** 1 = the engine's first choice agrees. Ties in EV fall in key order, as in `advise`. */
export function rankOfTurn(t: Pick<FitTurn, 'ev' | 'hit' | 'keys'>): number {
  const order = t.keys.map((key, i) => ({key, ev: t.ev[i], hit: t.hit[i]})).sort(byEvThenKey);
  return order.findIndex(x => x.hit) + 1;
}

export interface Metrics {turns: number; ll: number; full: number; top1: number; top3: number}

/** Likelihood over every turn; top-1 and top-3 over the fully observed ones. */
export function metrics(turns: readonly FitTurn[], tau: number): Metrics {
  const full = turns.filter(t => t.full).map(rankOfTurn);
  return {
    turns: turns.length, ll: meanLogLikelihood(turns, tau), full: full.length,
    top1: full.filter(r => r === 1).length / (full.length || 1), top3: full.filter(r => r >= 1 && r <= 3).length / (full.length || 1),
  };
}

export interface Interval {mean: number; lo: number; hi: number}

/** Mean of per-item values with a 95% interval from resampling whole replays. */
export function bootstrapMean(items: readonly {replay: string; value: number}[], samples = 2000, seed = 1): Interval {
  const groups = new Map<string, {sum: number; n: number}>();
  for (const x of items) {
    const g = groups.get(x.replay) ?? {sum: 0, n: 0};
    groups.set(x.replay, {sum: g.sum + x.value, n: g.n + 1});
  }
  const gs = [...groups.values()];
  if (!gs.length) return {mean: 0, lo: 0, hi: 0};
  const rnd = prng(seed);
  const means: number[] = [];
  for (let s = 0; s < samples; s++) {
    let sum = 0, n = 0;
    for (let k = 0; k < gs.length; k++) {
      const g = gs[Math.floor(rnd() * gs.length)];
      sum += g.sum;
      n += g.n;
    }
    means.push(sum / n);
  }
  means.sort((a, b) => a - b);
  return {
    mean: gs.reduce((a, g) => a + g.sum, 0) / gs.reduce((a, g) => a + g.n, 0),
    lo: means[Math.floor(0.025 * samples)], hi: means[Math.floor(0.975 * samples)],
  };
}

/** The S7 change in log-likelihood, turn by turn, between two scorings of the same turns. */
export function llDifference(after: readonly FitTurn[], tauAfter: number, before: readonly FitTurn[], tauBefore: number): Interval {
  const id = (t: FitTurn) => `${t.replay} ${t.side} ${t.turn}`;
  const was = new Map(before.map(t => [id(t), turnLogLikelihood(t, tauBefore)]));
  return bootstrapMean(after.flatMap(t => {
    const b = was.get(id(t));
    return b === undefined ? [] : [{replay: t.replay, value: turnLogLikelihood(t, tauAfter) - b}];
  }));
}

export interface Fixture {id: string; log: string; split: Split}

/** The replay fixtures with their split. A replay marked `excludeFromFit` is left out. */
export function loadFixtures(dir = 'fixtures/replays', excluded: readonly string[] = []): Fixture[] {
  const index = join(dir, 'index.json');
  if (!existsSync(index)) return [];
  const rows = (JSON.parse(readFileSync(index, 'utf8')) as {rows: {id: string; split: string; excludeFromFit?: boolean}[]}).rows;
  return rows.filter(r => !r.excludeFromFit && !excluded.includes(r.id)).sort((a, b) => (a.id < b.id ? -1 : 1))
    .map(r => ({id: r.id, split: r.split === 'fit' ? 'fit' : 'held', log: readFileSync(join(dir, `${r.id}.log`), 'utf8')}));
}

export interface Run {turns: FitTurn[]; excluded: Excluded; sides: SideRecord[]}

/** A turn record and its outcomes as a fit turn, or why it is left out. */
export function fitTurn(rec: TurnRecord, outcomes: Outcomes, winner: boolean, split: Split, ev: number[]): FitTurn | keyof Excluded {
  if (rec.completeness === 'none') return 'noAction';
  const hit = hitsOf(rec, outcomes);
  if (!hit.includes(true)) return 'unmatched';
  return {
    replay: rec.replay, side: rec.side, turn: rec.turn, winner, split, full: rec.completeness === 'full',
    keys: outcomes.joints.map(j => j.key), hit, ev,
  };
}

/** A full `advise` run of the fixtures with `opts`, scored from both sides. */
export function fullRun(fixtures: readonly Fixture[], opts: TurnOptions = OPTS): Run {
  const run: Run = {turns: [], excluded: {unmatched: 0, noAction: 0}, sides: []};
  for (const f of fixtures) {
    const r = parseReplay(f.log, {id: f.id});
    for (const side of ['p1', 'p2'] as const) {
      const rec = evaluateSide(r, side, {
        keep: (t, outcomes) => {
          const x = fitTurn(t, outcomes, r.winner === side, f.split, []);
          if (typeof x === 'string') { run.excluded[x]++; return; }
          x.ev = evsOf(outcomes);
          run.turns.push(x);
        },
      }, opts);
      run.sides.push({...rec, split: f.split});
    }
  }
  return run;
}

/** The EV of each kept joint with the weights the search used, in the joints' order. */
export function evsOf(outcomes: Outcomes, weights: RescoreWeights = {}): number[] {
  const {ranked} = rescore({outcomes} as SearchResult, weights);
  const byKey = new Map(ranked.map(x => [x.key, x.ev]));
  return outcomes.joints.map(j => byKey.get(j.key)!);
}
