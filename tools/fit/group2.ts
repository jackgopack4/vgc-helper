/**
 * S7 group 2: fit the beginner and intermediate temperatures and the beginner:intermediate prior ratio to the opponent's real
 * actions, and measure what the joint terms add (correction 15). Folds with `observe`; no `advise`.
 *
 *   npx tsx tools/fit/group2.ts --machine "<cpu>" [--out tools/cli/out]
 */
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG, type TurnOptions} from '../../packages/vgc-core/src';
import {OPTS} from '../cli/eval-replays';
import {mean} from '../cli/eval-stats';
import {bootstrapMean, loadFixtures} from './lib';
import {FITTED_LEVELS, levelPass, mixture, priorForRatio, type LevelTurn} from './levels';
import {mdTable, num, pct, signed} from './report';

const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
const now = () => Number(process.hrtime.bigint()) / 1e9;

const GRID = {
  beginner: [8, 12, 18, 25, 36, 50, 75, 110, 160],
  intermediate: [4, 6, 9, 12, 18, 27, 40, 60, 90],
  ratio: [0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8],
};
const DEFAULT = {
  beginner: TURN_CONFIG.levels.beginner.temperature, intermediate: TURN_CONFIG.levels.intermediate.temperature,
  ratio: TURN_CONFIG.prior.beginner / TURN_CONFIG.prior.intermediate,
};

const fixtures = loadFixtures();
const temps = (beginner: number, intermediate: number): TurnOptions =>
  ({...OPTS, config: {levels: {beginner: {temperature: beginner}, intermediate: {temperature: intermediate}}}});

const t0 = now();
const base = levelPass(fixtures);
const passSeconds = now() - t0;
console.log(`one observe pass ${passSeconds.toFixed(1)} s over ${base.length} turns on ${machine}`);
if (passSeconds > 600) throw new Error('one pass takes more than 10 minutes: stop and ask');

// A level's likelihoods depend only on its own temperature, so pass k sets both levels to their k-th grid value.
const passes = GRID.beginner.map((b, k) => levelPass(fixtures, temps(b, GRID.intermediate[k])));
const combine = (b: number, i: number): LevelTurn[] => {
  const bs = passes[GRID.beginner.indexOf(b)] ?? base, is = passes[GRID.intermediate.indexOf(i)] ?? base;
  return bs.map((t, n) => {
    const u = is[n];
    if (u.replay !== t.replay || u.side !== t.side || u.turn !== t.turn) throw new Error('passes are out of step');
    return {...t, scores: {beginner: t.scores.beginner, intermediate: u.scores.intermediate}};
  });
};

const onFit = <T extends {split: string}>(xs: readonly T[]) => xs.filter(x => x.split === 'fit');
const score = (turns: readonly LevelTurn[], ratio: number) =>
  mean(mixture(onFit(turns), priorForRatio(ratio, TURN_CONFIG.prior)).turns.map(x => x.logLikelihood));

let best = {...DEFAULT, ll: score(base, DEFAULT.ratio)};
const defaultFitLL = best.ll;
for (const beginner of GRID.beginner) {
  for (const intermediate of GRID.intermediate) {
    const turns = combine(beginner, intermediate);
    for (const ratio of GRID.ratio) {
      const ll = score(turns, ratio);
      if (ll > best.ll + 1e-9) best = {beginner, intermediate, ratio, ll};
    }
  }
}
const fitted = combine(best.beginner, best.intermediate);
const prior = {default: priorForRatio(DEFAULT.ratio, TURN_CONFIG.prior), fitted: priorForRatio(best.ratio, TURN_CONFIG.prior)};
const mixed = {default: mixture(base, prior.default), fitted: mixture(fitted, prior.fitted)};

const splits = ['fit', 'held'] as const, sides = ['winner', 'loser'] as const;
const pick = <T>(xs: readonly T[], turn: (x: T) => LevelTurn, split: string, side: string) =>
  xs.filter(x => turn(x).split === split && turn(x).winner === (side === 'winner'));

const rows = (['default', 'fitted'] as const).flatMap(name => splits.flatMap(split => sides.map(side => {
  const turns = pick(name === 'default' ? base : fitted, t => t, split, side);
  const m = pick(mixed[name].turns, x => x.turn, split, side);
  return [name, split, side, turns.length,
    ...FITTED_LEVELS.flatMap(l => [
      num(mean(turns.flatMap(t => (t.scores[l] ? [t.scores[l]!.logLikelihood] : []))), 4),
      pct(mean(turns.map(t => (t.scores[l]?.top1 ? 1 : 0)))),
    ]),
    num(mean(m.map(x => x.logLikelihood)), 4)];
})));

const difference = (split: string, side: string | undefined) => {
  const keep = (x: {turn: LevelTurn}) => x.turn.split === split && (side === undefined || x.turn.winner === (side === 'winner'));
  const before = mixed.default.turns.filter(keep);
  const after = mixed.fitted.turns.filter(keep);
  const d = bootstrapMean(after.map((x, n) => ({replay: x.turn.replay, value: x.logLikelihood - before[n].logLikelihood})));
  return `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}]`;
};

// Joint terms (correction 15), at the default temperatures.
const ablation = FITTED_LEVELS.flatMap(level => (['focusFire', 'overkill', 'doubleProtect'] as const).flatMap(feature => {
  const weight = TURN_CONFIG.levels[level].features[feature];
  if (weight === 0) return [[level, feature, weight, 'all', 'already 0: no change', '']];
  const off = levelPass(fixtures, {...OPTS, config: {levels: {[level]: {features: {[feature]: 0}}}}});
  return splits.map(split => {
    const was = base.filter(t => t.split === split), is = off.filter(t => t.split === split);
    const d = bootstrapMean(is.map((t, n) => ({replay: t.replay, value: t.scores[level]!.logLikelihood - was[n].scores[level]!.logLikelihood})));
    const top = mean(is.map(t => (t.scores[level]!.top1 ? 1 : 0))) - mean(was.map(t => (t.scores[level]!.top1 ? 1 : 0)));
    return [level, feature, weight, split, `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}]`, `${signed(100 * top, 1)} points`];
  });
}));

const md = [
  `${base.length} opponent turns with evidence (both sides). Machine: ${machine}. One observe pass ${passSeconds.toFixed(1)} s; ${passes.length} passes for the temperature grid.`,
  '',
  mdTable(['parameter', 'default', 'fitted', 'grid'], [
    ['beginner temperature', DEFAULT.beginner, best.beginner, GRID.beginner.join(', ')],
    ['intermediate temperature', DEFAULT.intermediate, best.intermediate, GRID.intermediate.join(', ')],
    ['prior ratio beginner:intermediate', DEFAULT.ratio, best.ratio, GRID.ratio.join(', ')],
  ]),
  '',
  `Fit objective (mean log-likelihood of the posterior-weighted mixture): default ${num(defaultFitLL, 4)}, fitted ${num(best.ll, 4)}.`,
  '',
  mdTable(['weights', 'split', 'side', 'turns', 'beginner LL', 'beginner top-1', 'intermediate LL', 'intermediate top-1', 'mixture LL'], rows),
  '',
  mdTable(['held-out side', 'change in mixture log-likelihood [95% bootstrap over replays]'],
    [['winner', difference('held', 'winner')], ['loser', difference('held', 'loser')], ['both', difference('held', undefined)]]),
  '',
  `Mean final posterior (beginner / intermediate): default ${FITTED_LEVELS.map(l => num(mean(mixed.default.final.map(p => p[l])))).join(' / ')}, `
  + `fitted ${FITTED_LEVELS.map(l => num(mean(mixed.fitted.final.map(p => p[l])))).join(' / ')}.`,
  '',
  '#### Joint-term ablation (correction 15)',
  '',
  'Each term set to 0 one at a time at the default temperatures; the change is that level\'s own likelihood and top-1, both sides.',
  '',
  mdTable(['level', 'term', 'default weight', 'split', 'change in log-likelihood', 'change in top-1'], ablation),
  '',
].join('\n');

mkdirSync(join(out, 'fit'), {recursive: true});
writeFileSync(join(out, 'fit', 'group2.json'), JSON.stringify({machine, fitted: best, prior: prior.fitted}, null, 1));
writeFileSync(join(out, 'fit', 'group2.md'), md);
console.log(md);
const lv = (l: 'beginner' | 'intermediate') => mean(base.map(t => t.scores[l]!.logLikelihood));
console.log(`check against the baseline: ${base.length} turns, beginner ${lv('beginner').toFixed(3)}, intermediate ${lv('intermediate').toFixed(3)}`);
