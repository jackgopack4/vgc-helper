/**
 * S7 group 3: fit the hazard, item and status weights with a full `advise` per trial, on the group 1 linear weights. Only a
 * weight that changes some EV on at least 2% of fit turns is fitted. Also checks that `itemGoneMin` 0 changes no top-1.
 *
 *   npx tsx tools/fit/group3.ts --machine "<cpu>" [--out tools/cli/out] [--workers 6]
 */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG, type TurnConfigOverride} from '../../packages/vgc-core/src';
import type {ValueWeights} from '../../packages/vgc-core/src/turn/types';
import type {RescoreWeights} from '../../packages/vgc-core/src/turn/rescore';
import {changedShare, decisions, trial} from './decisions';
import {bestTau, llDifference, loadFixtures, metrics, type FitTurn, type Split} from './lib';
import {startPool} from './pool';
import {groupRows, mdTable, num, pct, signed} from './report';
import {GROUP3, group3Value, type Point} from './search';

async function main(): Promise<void> {
const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
const workers = Number(flag('--workers') ?? 6);
const EXPOSURE_MIN = 0.02;
const now = () => Number(process.hrtime.bigint()) / 1e9;

const linear = (JSON.parse(readFileSync(join(out, 'fit', 'group1.json'), 'utf8')) as {value: RescoreWeights}).value;
const base: ValueWeights = TURN_CONFIG.value;
const configOf = (p: Point): TurnConfigOverride => ({value: {...linear, ...group3Value(p, base)}});
const start: Point = Object.fromEntries(GROUP3.map(g => [g.name, g.start]));

// The timed pass: cold, one process, the fit split.
const t0 = now();
const fitDecisions = decisions(loadFixtures().filter(f => f.split === 'fit'), configOf(start));
const passSeconds = now() - t0;
console.log(`one full pass over the fit split: ${passSeconds.toFixed(0)} s, ${fitDecisions.length} decisions, on ${machine}`);
if (passSeconds > 600) throw new Error('one pass takes more than 10 minutes: stop and ask');

const t1 = now();
const pool = await startPool(workers, {value: linear});
let trials = 0;
const seen = new Map<string, Promise<FitTurn[]>>();
const run = (p: Point, split: Split): Promise<FitTurn[]> => {
  const config = configOf(p), key = `${split} ${JSON.stringify(config)}`;
  let r = seen.get(key);
  if (!r) { seen.set(key, r = pool.run({config, split})); trials++; }
  return r;
};

const baseFit = await run(start, 'fit');
// The workers' states must score as the main process's do.
if (JSON.stringify(trial(fitDecisions, configOf(start))) !== JSON.stringify(baseFit)) throw new Error('a worker disagrees with the main process');

const exposure = Object.fromEntries(await Promise.all(GROUP3.map(async g => {
  const [low, high] = await Promise.all(g.probe.map(v => run({...start, [g.name]: v}, 'fit')));
  const any = new Set([...changedTurns(baseFit, low), ...changedTurns(baseFit, high)]);
  return [g.name, any.size / baseFit.length] as const;
}))) as Record<string, number>;
function changedTurns(a: FitTurn[], b: FitTurn[]): string[] {
  return a.filter(t => changedShare([t], b) > 0).map(t => `${t.replay} ${t.side} ${t.turn}`);
}
const fittable = GROUP3.filter(g => exposure[g.name] >= EXPOSURE_MIN);
console.log(GROUP3.map(g => `${g.name} ${pct(exposure[g.name])}`).join(', '));

// Coordinate descent, one parameter's grid at a time in parallel.
let point = {...start}, value = bestTau(baseFit).ll, sweeps = 0;
while (sweeps < 3) {
  let moved = false;
  for (const g of fittable) {
    const scores = await Promise.all(g.grid.map(async v => ({v, ll: bestTau(await run({...point, [g.name]: v}, 'fit')).ll})));
    for (const s of scores) {
      if (s.ll > value + 1e-6) { point = {...point, [g.name]: s.v}; value = s.ll; moved = true; }
    }
    console.log(`sweep ${sweeps + 1} ${g.name} = ${point[g.name]} (${value.toFixed(5)})`);
  }
  sweeps++;
  if (!moved) break;
}

const both = async (p: Point) => [...await run(p, 'fit'), ...await run(p, 'held')];
const [startScored, pointScored] = [await both(start), await both(point)];
const itemGone = await pool.run({config: {value: {...linear, itemGoneMin: 0}}, split: 'fit'});
pool.close();
const searchSeconds = now() - t1;

// The same weights on the default linear weights, which is what a changed default would run on. The states are folded again.
const t2 = now();
const plainDecisions = decisions(loadFixtures(), {});
const onDefaults = (p: Point) => trial(plainDecisions, {value: group3Value(p, base)});
const [plainStart, plainPoint] = [onDefaults(start), onDefaults(point)];
const defaultsFit = plainStart.filter(t => t.split === 'fit');
const itemGoneDefault = trial(plainDecisions.filter(d => d.split === 'fit'), {value: {itemGoneMin: 0}});
const plainSeconds = now() - t2;
const scorings = [
  {name: 'group 3 defaults on group 1 weights', turns: startScored},
  {name: 'group 3 fitted on group 1 weights', turns: pointScored},
  {name: 'all defaults', turns: plainStart},
  {name: 'group 3 fitted on default linear weights', turns: plainPoint},
].map(s => ({...s, tau: bestTau(s.turns.filter(t => t.split === 'fit')).tau}));
const topKey = (t: FitTurn) => t.keys[0];
const topChanges = (a: FitTurn[], b: FitTurn[]) => a.filter((t, i) => topKey(t) !== topKey(b[i])).length;

const held = (turns: FitTurn[], side?: 'winner' | 'loser') =>
  turns.filter(t => t.split === 'held' && (!side || t.winner === (side === 'winner')));
const diffRow = (label: string, after: typeof scorings[number], before: typeof scorings[number]) =>
  (['winner', 'loser', undefined] as const).map(side => {
    const d = llDifference(held(after.turns, side), after.tau, held(before.turns, side), before.tau);
    return [label, side ?? 'both', `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}]`];
  });

const md = [
  `Machine: ${machine}. One full pass over the fit split (cold, one process): ${passSeconds.toFixed(0)} s. `
  + `Exposure, search and checks: ${trials} distinct trials on ${workers} worker processes, ${searchSeconds.toFixed(0)} s. ${sweeps} sweeps. `
  + `Rerun on the default linear weights: ${plainSeconds.toFixed(0)} s.`,
  '',
  mdTable(['parameter', 'exposure (fit turns where it changes any EV)', 'default', 'fitted', 'grid'], GROUP3.map(g => [
    g.name === 'cure' ? 'cure (scale on the per-status weights)' : g.name, pct(exposure[g.name]), g.start,
    exposure[g.name] >= EXPOSURE_MIN ? point[g.name] : 'needs more data', g.grid.join(', '),
  ])),
  '',
  mdTable(['weights', 'split', 'side', 'turns', 'mean log-likelihood', 'top-1', 'top-3', 'τ'], scorings.flatMap(s => groupRows(s.turns).map(x => {
    const m = metrics(x.turns, s.tau);
    return [s.name, x.split, x.side, m.turns, num(m.ll, 4), pct(m.top1), pct(m.top3), num(s.tau, 1)];
  }))),
  '',
  mdTable(['held-out comparison', 'side', 'change in mean log-likelihood [95% bootstrap over replays]'], [
    ...diffRow('fitted vs default, on group 1 weights', scorings[1], scorings[0]),
    ...diffRow('fitted vs default, on default linear weights', scorings[3], scorings[2]),
  ]),
  '',
  `\`itemGoneMin\` set to 0 changes the top-1 of ${topChanges(baseFit, itemGone)} of ${baseFit.length} fit turns on the group 1 weights `
  + `and of ${topChanges(defaultsFit, itemGoneDefault)} of ${defaultsFit.length} on the default weights.`,
  '',
].join('\n');

mkdirSync(join(out, 'fit'), {recursive: true});
writeFileSync(join(out, 'fit', 'group3.json'), JSON.stringify({
  machine, point, value: group3Value(point, base), exposure, fitted: fittable.map(g => g.name),
}, null, 1));
writeFileSync(join(out, 'fit', 'group3.md'), md);
console.log(md);
}

main().catch(e => { console.error(e); process.exit(1); });
