/**
 * S7f: the change rule on the held-out split. Each unit (one default, or weights that only move together) gets a full `advise`
 * run and an opponent-level pass next to the current defaults; the units that pass are then run together. Run it before the
 * defaults are edited.
 *
 * A unit passes when, on the held-out winner side, the log-likelihood it was fitted on improves and the top-3 does not drop.
 * A weight whose optimum was not bracketed on the fit split (`confusion`) is not a unit.
 *
 *   npx tsx tools/fit/check.ts --machine "<cpu>" [--out tools/cli/out] [--hold "<unit>,<unit>"]
 *
 * `--hold` keeps a unit that passes the rule out of the combined run and of check.json.
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG, type TurnConfigOverride} from '../../packages/vgc-core/src';
import type {Posterior} from '../../packages/vgc-core/src/turn/types';
import {OPTS} from '../cli/eval-replays';
import {mean} from '../cli/eval-stats';
import {bestTau, bootstrapMean, fullRun, llDifference, loadFixtures, metrics, type FitTurn} from './lib';
import {levelPass, mixture, type MixTurn} from './levels';
import {mdTable, num, pct, signed} from './report';

const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
const read = <T>(f: string): T => JSON.parse(readFileSync(join(out, 'fit', f), 'utf8')) as T;
const now = () => Number(process.hrtime.bigint()) / 1e9;

interface Unit {name: string; objective: 'turn' | 'opponent'; config: TurnConfigOverride}
const g2 = read<{fitted: {beginner: number; intermediate: number}; prior: Posterior}>('group2.json');
const g3 = read<{value: NonNullable<TurnConfigOverride['value']>}>('group3.json').value;
const value = (name: string, ...keys: (keyof typeof g3)[]): Unit =>
  ({name, objective: 'turn', config: {value: Object.fromEntries(keys.map(k => [k, g3[k]]))}});
const units: Unit[] = [
  {name: 'level temperatures and prior', objective: 'opponent', config: {
    levels: {beginner: {temperature: g2.fitted.beginner}, intermediate: {temperature: g2.fitted.intermediate}}, prior: g2.prior,
  }},
  value('itemLoss', 'itemLoss'),
  value('screen and screenHorizon', 'screen', 'screenHorizon'),
  value('delayed', 'delayed'),
  value('perishSwitchCost', 'perishSwitchCost'),
  value('cure', 'cure'),
];

const fixtures = loadFixtures();
const t0 = now();
const evaluate = (name: string, config: TurnConfigOverride) => {
  const run = fullRun(fixtures, {...OPTS, config});
  const cfg = {...TURN_CONFIG.prior, ...config.prior} as Posterior;
  const mix = mixture(levelPass(fixtures, {...OPTS, config}), cfg);
  console.log(`${name} done`);
  return {name, turns: run.turns, tau: bestTau(run.turns.filter(t => t.split === 'fit')).tau, mix: mix.turns};
};
const base = evaluate('defaults', {});
const runs = [base, ...units.map(u => evaluate(u.name, u.config))];

const SIDES = ['winner', 'loser', 'both'] as const;
const heldTurns = (turns: readonly FitTurn[], side: string) =>
  turns.filter(t => t.split === 'held' && (side === 'both' || t.winner === (side === 'winner')));
const heldMix = (turns: readonly MixTurn[], side: string) =>
  turns.filter(t => t.turn.split === 'held' && (side === 'both' || t.turn.winner === (side === 'winner')));

/** The two held-out changes of a run on the winner side, and its top-3 before and after. */
function onWinner(r: typeof base) {
  const was = heldMix(base.mix, 'winner'), is = heldMix(r.mix, 'winner');
  return {
    turn: llDifference(heldTurns(r.turns, 'winner'), r.tau, heldTurns(base.turns, 'winner'), base.tau).mean,
    opponent: mean(is.map((x, i) => x.logLikelihood - was[i].logLikelihood)),
    top3: [metrics(heldTurns(base.turns, 'winner'), base.tau).top3, metrics(heldTurns(r.turns, 'winner'), r.tau).top3],
  };
}
const held = (flag('--hold') ?? '').split(',').filter(Boolean);
for (const h of held) if (!units.some(u => u.name === h)) throw new Error(`no unit named ${h}`);
const passing = units.filter((u, i) => {
  if (held.includes(u.name)) return false;
  const d = onWinner(runs[i + 1]);
  return d[u.objective] > 1e-9 && d.top3[1] >= d.top3[0] - 1e-12;
});
let verdict = 'No unit passes.';
if (passing.length) {
  // Each unit sets its own keys, so a merge one level deep keeps every one.
  const together: TurnConfigOverride = {};
  for (const u of passing) {
    for (const [k, v] of Object.entries(u.config)) {
      const key = k as keyof TurnConfigOverride;
      Object.assign(together, {[key]: {...(together[key] as object), ...(v as object)}});
    }
  }
  const r = evaluate('together', together);
  runs.push(r);
  const d = onWinner(r);
  const ok = passing.every(u => d[u.objective] > 1e-9) && d.top3[1] >= d.top3[0] - 1e-12;
  verdict = `Passing units: ${passing.map(u => u.name).join(', ')}. Together they ${ok ? 'pass' : 'DO NOT pass'}.${held.length ? ` Held back by hand: ${held.join(', ')}.` : ''}`;
  writeFileSync(join(out, 'fit', 'check.json'), JSON.stringify({pass: ok, units: passing.map(u => u.name), config: together}, null, 1));
}
const seconds = now() - t0;

const rows = runs.flatMap(r => SIDES.map(side => {
  const m = metrics(heldTurns(r.turns, side), r.tau);
  return [r.name, side, num(m.ll, 4), pct(m.top1), pct(m.top3), num(mean(heldMix(r.mix, side).map(x => x.logLikelihood)), 4)];
}));
const interval = (d: {mean: number; lo: number; hi: number}) => `${signed(d.mean)} [${signed(d.lo)}, ${signed(d.hi)}]`;
const diffs = runs.slice(1).flatMap(r => SIDES.map(side => {
  const base = runs[0];
  const was = heldMix(base.mix, side), is = heldMix(r.mix, side);
  return [r.name, side,
    interval(llDifference(heldTurns(r.turns, side), r.tau, heldTurns(base.turns, side), base.tau)),
    interval(bootstrapMean(is.map((x, i) => ({replay: x.turn.replay, value: x.logLikelihood - was[i].logLikelihood}))))];
}));

const md = [
  `Held-out split, full runs. Machine: ${machine}. ${runs.length} runs in ${seconds.toFixed(0)} s. τ is fitted on the fit split for each.`,
  '',
  mdTable(['weights', 'side', 'turn log-likelihood', 'top-1', 'top-3', 'opponent log-likelihood'], rows),
  '',
  mdTable(['weights against the defaults', 'side', 'change in turn log-likelihood [95%]', 'change in opponent log-likelihood [95%]'], diffs),
  '',
  verdict,
  '',
].join('\n');
writeFileSync(join(out, 'fit', 'check.md'), md);
console.log(md);
