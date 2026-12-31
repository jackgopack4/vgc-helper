/**
 * S7 group 1: fit the linear value weights (`ko`, a scale on `stage`, `tailwind`, `trickRoom`, `status`) and the softmax
 * temperature by coordinate descent over `rescore` of the S5 cache, then confirm the best point with full `advise` runs.
 *
 *   npx tsx tools/fit/group1.ts --run-id <S5 run id> --machine "<cpu>" [--out tools/cli/out] [--no-confirm]
 */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG} from '../../packages/vgc-core/src';
import type {ValueWeights} from '../../packages/vgc-core/src/turn/types';
import {OPTS, type TurnRecord} from '../cli/eval-replays';
import {
  bestTau, evsOf, fitTurn, fullRun, llDifference, loadFixtures, meanLogLikelihood, metrics,
  type Excluded, type FitTurn, type Outcomes, type Split,
} from './lib';
import {GROUP1_GRIDS, GROUP1_START, coordinateDescent, valueOfPoint, type Point} from './search';
import {groupRows, mdTable, num, pct, signed} from './report';

const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const runId = flag('--run-id'), machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
if (!runId) throw new Error('--run-id is required');
const now = () => Number(process.hrtime.bigint()) / 1e9;
const base: ValueWeights = TURN_CONFIG.value;

const t0 = now();
const data = JSON.parse(readFileSync(join(out, `eval-${runId}.json`), 'utf8')) as
  {sides: {replay: string; side: string; winner: boolean; turns: TurnRecord[]}[]};
const splits = new Map(loadFixtures().map(f => [f.id, f.split]));
const excluded: Excluded = {unmatched: 0, noAction: 0};
const cached: {turn: FitTurn; outcomes: Outcomes}[] = [];
for (const s of data.sides) {
  const split: Split | undefined = splits.get(s.replay);
  if (!split) continue;
  for (const rec of s.turns) {
    if (rec.topKey === undefined) continue;
    const outcomes = JSON.parse(readFileSync(join(out, 'cache', runId, `${s.replay}-${s.side}-t${rec.turn}.json`), 'utf8')) as Outcomes;
    const x = fitTurn(rec, outcomes, s.winner, split, []);
    if (typeof x === 'string') excluded[x]++;
    else cached.push({turn: x, outcomes});
  }
}
const loadSeconds = now() - t0;

const scored = (p: Point): FitTurn[] => cached.map(c => ({...c.turn, ev: evsOf(c.outcomes, valueOfPoint(p, base))}));
const t1 = now();
const startTurns = scored(GROUP1_START);
const passSeconds = now() - t1;
console.log(`load ${loadSeconds.toFixed(1)} s, one rescore pass ${passSeconds.toFixed(2)} s over ${cached.length} turns on ${machine}`);
if (passSeconds > 600) throw new Error('one pass takes more than 10 minutes: stop and ask');

const onFit = (turns: readonly FitTurn[]) => turns.filter(t => t.split === 'fit');
const objective = (p: Point) => bestTau(onFit(scored(p))).ll;
const t2 = now();
const fitted = coordinateDescent(GROUP1_START, GROUP1_GRIDS, objective, console.log);
const searchSeconds = now() - t2;

const fittedTurns = scored(fitted.point);
const tauDefault = bestTau(onFit(startTurns)).tau, tauFitted = bestTau(onFit(fittedTurns)).tau;
const held = (turns: readonly FitTurn[]) => turns.filter(t => t.split === 'held');

const params = mdTable(['parameter', 'default', 'fitted', 'grid'], [
  ...Object.keys(GROUP1_GRIDS).map(k => [k === 'stage' ? 'stage (scale on the per-stat weights)' : k, GROUP1_START[k], fitted.point[k], GROUP1_GRIDS[k].join(', ')]),
  ['τ (fitted on the fit split)', num(tauDefault, 1), num(tauFitted, 1), '41 values, 2 to 200'],
]);
const compare = (rows: {name: string; turns: FitTurn[]; tau: number}[]) => mdTable(
  ['weights', 'split', 'side', 'turns', 'mean log-likelihood', 'top-1', 'top-3'],
  rows.flatMap(r => groupRows(r.turns).map(g => {
    const m = metrics(g.turns, r.tau);
    return [r.name, g.split, g.side, m.turns, num(m.ll, 4), pct(m.top1), pct(m.top3)];
  })),
);
const diffs = mdTable(['held-out side', 'change in mean log-likelihood [95% bootstrap over replays]'], (['winner', 'loser', 'both'] as const).map(side => {
  const pick = (turns: FitTurn[]) => held(turns).filter(t => side === 'both' || t.winner === (side === 'winner'));
  const d = llDifference(pick(fittedTurns), tauFitted, pick(startTurns), tauDefault);
  return [side, `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}]`];
}));
// One parameter at a time from the fitted point, to show how flat the objective is.
const profile = mdTable(['parameter', 'value: fit mean log-likelihood'], Object.entries(GROUP1_GRIDS).map(([k, grid]) =>
  [k, grid.map(v => `${v}: ${num(objective({...fitted.point, [k]: v}), 4)}`).join(', ')]));

const md = [
  `Cache of run \`${runId}\`, ${cached.length} turns (both sides); left out: ${excluded.unmatched} unmatched, ${excluded.noAction} with no observed action.`,
  `Machine: ${machine}. Load ${loadSeconds.toFixed(1)} s; one rescore pass ${passSeconds.toFixed(2)} s; search ${searchSeconds.toFixed(0)} s (${fitted.sweeps} sweeps).`,
  '', params, '', 'Rescored (the joint set and the opponent mix are those of the default run):', '',
  compare([{name: 'default', turns: startTurns, tau: tauDefault}, {name: 'fitted', turns: fittedTurns, tau: tauFitted}]),
  '', diffs, '', profile, '',
];

if (!process.argv.includes('--no-confirm')) {
  const heldFixtures = loadFixtures().filter(f => f.split === 'held');
  const t3 = now();
  const full = fullRun(heldFixtures, {...OPTS, config: {value: valueOfPoint(fitted.point, base)}});
  const fullSeconds = now() - t3;
  md.push(
    `Full \`advise\` run on the held-out split with the fitted weights (${fullSeconds.toFixed(0)} s on ${machine}), next to the rescore prediction. τ is the fit-split τ.`,
    `Left out of the full run: ${full.excluded.unmatched} unmatched, ${full.excluded.noAction} with no observed action.`, '',
    compare([{name: 'rescore prediction', turns: held(fittedTurns), tau: tauFitted}, {name: 'full run', turns: full.turns, tau: tauFitted}]),
    '', `Full run against the default on the same turns: ${(() => {
      const d = llDifference(full.turns, tauFitted, held(startTurns), tauDefault);
      return `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}] (both sides)`;
    })()}, ${(() => {
      const d = llDifference(full.turns.filter(t => t.winner), tauFitted, held(startTurns).filter(t => t.winner), tauDefault);
      return `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}] (winner)`;
    })()}.`, '',
  );
}
console.log(`fit mean LL: default ${num(meanLogLikelihood(onFit(startTurns), tauDefault), 4)}, fitted ${num(fitted.value, 4)}`);
mkdirSync(join(out, 'fit'), {recursive: true});
writeFileSync(join(out, 'fit', 'group1.json'), JSON.stringify({runId, machine, point: fitted.point, value: valueOfPoint(fitted.point, base), tauDefault, tauFitted}, null, 1));
writeFileSync(join(out, 'fit', 'group1.md'), md.join('\n'));
console.log(md.join('\n'));
