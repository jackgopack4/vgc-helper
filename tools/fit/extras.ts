/**
 * The S7 extra measures: `view: 'actual'` against `view: 'worst'`, overall and per level, and the stat-point sensitivity
 * with the fitted weights. "Current defaults" is whatever `TURN_CONFIG` holds when it runs.
 *
 *   npx tsx tools/fit/extras.ts --machine "<cpu>" [--out tools/cli/out]
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {TurnConfigOverride} from '../../packages/vgc-core/src';
import type {Level, Posterior} from '../../packages/vgc-core/src/turn/types';
import {OPTS, sensitivity} from '../cli/eval-replays';
import {mean} from '../cli/eval-stats';
import {bestTau, fullRun, loadFixtures, metrics} from './lib';
import {FITTED_LEVELS, levelPass} from './levels';
import {mdTable, num, pct} from './report';

const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
const now = () => Number(process.hrtime.bigint()) / 1e9;
const fixtures = loadFixtures();
const t0 = now();

const VIEWS = ['worst', 'actual'] as const;
const MODES: {name: string; mode: NonNullable<TurnConfigOverride['mode']>}[] = [
  {name: 'posterior (overall)', mode: {kind: 'posterior'}},
  ...FITTED_LEVELS.map(level => ({name: level as Level as string, mode: {kind: 'fixed' as const, level}})),
];
const viewRows = MODES.flatMap(m => VIEWS.flatMap(view => {
  const turns = fullRun(fixtures, {...OPTS, config: {view, mode: m.mode}}).turns;
  const tau = bestTau(turns.filter(t => t.split === 'fit')).tau;
  console.log(`${m.name} ${view} done`);
  return (['fit', 'held'] as const).flatMap(split => (['winner', 'loser'] as const).map(side => {
    const x = metrics(turns.filter(t => t.split === split && t.winner === (side === 'winner')), tau);
    return [m.name, view, split, side, x.turns, num(x.ll, 4), pct(x.top1), pct(x.top3)];
  }));
}));

const levelRows = VIEWS.flatMap(view => {
  const turns = levelPass(fixtures, {...OPTS, config: {view}});
  return FITTED_LEVELS.flatMap(level => (['fit', 'held'] as const).map(split => {
    const xs = turns.filter(t => t.split === split);
    return [view, level, split, num(mean(xs.map(t => t.scores[level]!.logLikelihood)), 4), pct(mean(xs.map(t => (t.scores[level]!.top1 ? 1 : 0))))];
  }));
});

const read = <T>(f: string): T => JSON.parse(readFileSync(join(out, 'fit', f), 'utf8')) as T;
const g2 = read<{fitted: {beginner: number; intermediate: number}; prior: Posterior}>('group2.json');
const allFitted: TurnConfigOverride = {
  levels: {beginner: {temperature: g2.fitted.beginner}, intermediate: {temperature: g2.fitted.intermediate}}, prior: g2.prior,
  value: {...read<{value: object}>('group1.json').value, ...read<{value: object}>('group3.json').value},
};
const five = fixtures.slice(0, 5);
const logs = new Map(five.map(f => [f.id, f.log]));
const sensRows = ([['current defaults', {}], ['every fitted value of groups 1 to 3', allFitted]] as const).map(([name, config]) => {
  const opts = {...OPTS, config};
  const s = sensitivity(fullRun(five, opts).sides, logs, five.map(f => f.id), 'archetype', opts);
  return [name, `${pct(s.changed / (s.turns || 1))} (${s.changed}/${s.turns}, ${s.replays.length} replays)`];
});

const md = [
  `Machine: ${machine}. ${(now() - t0).toFixed(0)} s. τ is fitted on the fit split for each row group.`,
  '',
  '`view: \'actual\'` against `view: \'worst\'`, turn advice:',
  '',
  mdTable(['level', 'view', 'split', 'side', 'turns', 'turn log-likelihood', 'top-1', 'top-3'], viewRows),
  '',
  'Opponent actions, both sides:',
  '',
  mdTable(['view', 'level', 'split', 'log-likelihood', 'top-1'], levelRows),
  '',
  'Top-1 change with archetype stat points:',
  '',
  mdTable(['weights', 'change'], sensRows),
  '',
].join('\n');
writeFileSync(join(out, 'fit', 'extras.md'), md);
console.log(md);
