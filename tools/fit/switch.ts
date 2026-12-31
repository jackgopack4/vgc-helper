/**
 * The switch threat term (stage 1 of the `advanced` design in `.claude/plans/m8-results.md`): fit it with the other switch
 * and Protect rates of `intermediate` to real opponent actions, on replays that were not used to find the effect.
 *
 *   npm run replays:fetch -- --count 150 --out fixtures/replays-fresh
 *   npx tsx tools/fit/switch.ts --machine "<cpu>" [--dir fixtures/replays-fresh] [--out tools/cli/out]
 *
 * A replay that is also in `fixtures/replays` is left out. `observe` folds only, no `advise`. Nothing is applied: it reports.
 *
 * The rule, fixed before any fresh replay was fetched: the term earns its place when, on the held-out fresh replays with both
 * sides pooled, the fit with it has a higher opponent log-likelihood than the fit without it, and the 95% interval of the
 * difference is above 0.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TURN_CONFIG, type TurnOptions} from '../../packages/vgc-core/src';
import {OPTS} from '../cli/eval-replays';
import {mean} from '../cli/eval-stats';
import {analyze, collect, type Analysis} from './kinds';
import {levelPass, mixture, type MixTurn} from './levels';
import {bootstrapMean, loadFixtures, type Fixture, type Interval} from './lib';
import {mdTable, num, signed} from './report';

export const KEYS = ['switchRate', 'switchThreat', 'protectBase', 'protectMax', 'protectThreat'] as const;
export type Key = (typeof KEYS)[number];
export type Params = Record<Key, number>;
export type Grid = Record<Key, readonly number[]>;

const level = TURN_CONFIG.levels.intermediate;
export const DEFAULTS: Params = {
  switchRate: level.switchRate, switchThreat: level.features.switchThreat, protectBase: level.protectBase,
  protectMax: level.protectMax, protectThreat: level.features.protectThreat,
};

/** No value is 0 for a rate: a listed action must stay listed, or the two fits would score different turns. */
export const GRID: Grid = {
  switchRate: [0.02, 0.05, 0.08, 0.12, 0.16, 0.2],
  switchThreat: [0, 0.02, 0.05, 0.08, 0.12, 0.18],
  protectBase: [0.03, 0.05, 0.08, 0.12, 0.16],
  protectMax: [0.3, 0.45, 0.6],
  protectThreat: [0, 0.05, 0.1, 0.2, 0.35, 0.5],
};
/** The fewest fresh replays worth a fit (the contract's line for wide intervals). */
export const MIN_REPLAYS = 30;

export const options = (p: Params): TurnOptions => ({...OPTS, config: {levels: {intermediate: {
  switchRate: p.switchRate, protectBase: p.protectBase, protectMax: p.protectMax,
  features: {switchThreat: p.switchThreat, protectThreat: p.protectThreat},
}}}});

/** Coordinate descent over the grid: one key at a time, in `keys` order, until a round changes nothing. Ties keep the value. */
export function descend(
  start: Params, grid: Grid, keys: readonly Key[], score: (p: Params) => number, maxRounds = 6,
): {params: Params; score: number; rounds: number} {
  let params = {...start}, best = score(params), rounds = 0;
  for (let moved = true; moved && rounds < maxRounds; rounds++) {
    moved = false;
    for (const key of keys) {
      for (const value of grid[key]) {
        if (value === params[key]) continue;
        const next = {...params, [key]: value};
        const s = score(next);
        if (s > best + 1e-9) { params = next; best = s; moved = true; }
      }
    }
  }
  return {params, score: best, rounds};
}

/** The level-weighted prediction of every opponent turn with evidence, with `p`'s values. */
const scored = (fixtures: readonly Fixture[], p: Params): MixTurn[] =>
  mixture(levelPass(fixtures, options(p)), TURN_CONFIG.prior).turns;

const llOf = (turns: readonly MixTurn[]): number => mean(turns.map(t => t.logLikelihood));

/** `after` minus `before`, turn by turn, over the turns both scored. */
export function difference(after: readonly MixTurn[], before: readonly MixTurn[]): Interval {
  const id = (x: MixTurn) => `${x.turn.replay} ${x.turn.side} ${x.turn.turn}`;
  const was = new Map(before.map(x => [id(x), x.logLikelihood]));
  return bootstrapMean(after.flatMap(x => {
    const b = was.get(id(x));
    return b === undefined ? [] : [{replay: x.turn.replay, value: x.logLikelihood - b}];
  }));
}

export const earnsItsPlace = (heldThreatOverPlain: Interval): boolean => heldThreatOverPlain.lo > 0;

export interface Named {name: string; params: Params}
export interface Comparison {name: string; group: 'headline' | 'other' | 'both'; change: Interval}
export interface Result {
  replays: {fit: number; held: number};
  /** S8 on the fresh replays at the current defaults: does the effect show up again? */
  replication: Analysis;
  fits: Named[];
  ll: {name: string; split: 'fit' | 'held'; turns: number; ll: number}[];
  comparisons: Comparison[];
  /** S8 on the held-out fresh replays with the fitted values: the contrast should be near 0. */
  after: Analysis;
  earns: boolean;
}

export function evaluate(fixtures: readonly Fixture[], grid: Grid = GRID, log: (line: string) => void = () => {}): Result {
  const fit = fixtures.filter(f => f.split === 'fit'), held = fixtures.filter(f => f.split === 'held');
  const objective = (p: Params) => llOf(scored(fit, p));
  // Without the term first, then with it from there, so the comparison is between two fits of the same kind.
  const plain = descend({...DEFAULTS, switchThreat: 0}, grid, KEYS.filter(k => k !== 'switchThreat'), objective);
  log(`fit without the term: ${JSON.stringify(plain.params)} after ${plain.rounds} rounds`);
  const threat = descend(plain.params, grid, KEYS, objective);
  log(`fit with the term: ${JSON.stringify(threat.params)} after ${threat.rounds} rounds`);
  const fits: Named[] = [{name: 'defaults', params: DEFAULTS}, {name: 'fit without term', params: plain.params}, {name: 'fit with term', params: threat.params}];

  const passes = new Map(fits.map(f => [f.name, {fit: scored(fit, f.params), held: scored(held, f.params)}]));
  const ll = fits.flatMap(f => (['fit', 'held'] as const).map(split => {
    const turns = passes.get(f.name)![split];
    return {name: f.name, split, turns: turns.length, ll: llOf(turns)};
  }));
  // Headline: the runs where "me" lost, so the opponent being predicted won.
  const of = (turns: readonly MixTurn[], group: Comparison['group']) =>
    turns.filter(t => group === 'both' || t.turn.winner === (group === 'other'));
  const comparisons = ([['fit with term', 'fit without term'], ['fit with term', 'defaults'], ['fit without term', 'defaults']] as const)
    .flatMap(([a, b]) => (['both', 'headline', 'other'] as const).map(group => ({
      name: `${a} minus ${b}`, group, change: difference(of(passes.get(a)!.held, group), of(passes.get(b)!.held, group)),
    })));
  return {
    replays: {fit: fit.length, held: held.length},
    replication: analyze(collect(fixtures)),
    fits, ll, comparisons,
    after: analyze(collect(held, options(threat.params))),
    earns: earnsItsPlace(comparisons[0].change),
  };
}

const ci = (x: Interval): string => `${signed(x.mean, 4)} [${signed(x.lo, 4)}, ${signed(x.hi, 4)}]`;

export function render(r: Result, machine: string, seconds: number): string {
  const contrast = (a: Analysis) => a.tests.filter(t => t.split === 'all')
    .map(t => [t.group, t.kind, ci(t.result.rate), ci(t.result.contrast)]);
  return [
    '# Switch threat term',
    '',
    `**The term ${r.earns ? 'earns' : 'does not earn'} its place** by the rule in \`tools/fit/switch.ts\`. ${r.replays.fit} fit and ${r.replays.held} held-out fresh replays. ${seconds.toFixed(0)} s on ${machine}.`,
    '',
    '## Values (intermediate)',
    '',
    mdTable(['', ...KEYS], r.fits.map(f => [f.name, ...KEYS.map(k => String(f.params[k]))])),
    '',
    '## Opponent log-likelihood',
    '',
    mdTable(['values', 'split', 'turns', 'mean'], r.ll.map(x => [x.name, x.split, x.turns, num(x.ll, 4)])),
    '',
    mdTable(['held-out change [95%]', 'group', 'mean'], r.comparisons.map(c => [c.name, c.group, ci(c.change)])),
    '',
    '## S8 on the fresh replays, current defaults',
    '',
    `Verdict there: ${r.replication.verdict}.`,
    '',
    mdTable(['group', 'kind', 'rate error', 'timing contrast'], contrast(r.replication)),
    '',
    '## S8 on the held-out fresh replays, fitted values with the term',
    '',
    mdTable(['group', 'kind', 'rate error', 'timing contrast'], contrast(r.after)),
    '',
  ].join('\n');
}

export function main(argv: readonly string[]): number {
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out', dir = flag('--dir') ?? 'fixtures/replays-fresh';
  const used = 'fixtures/replays/index.json';
  const seen = existsSync(used) ? (JSON.parse(readFileSync(used, 'utf8')) as {rows: {id: string}[]}).rows.map(r => r.id) : [];
  const fixtures = loadFixtures(dir, seen);
  if (fixtures.length < MIN_REPLAYS) {
    console.log(`${fixtures.length} fresh replays in ${dir}; at least ${MIN_REPLAYS} are needed. Run: npm run replays:fetch -- --count 150 --out ${dir}`);
    return 1;
  }
  const now = () => Number(process.hrtime.bigint()) / 1e9;
  const t0 = now();
  levelPass(fixtures);
  const pass = now() - t0;
  console.log(`one pass over ${fixtures.length} replays: ${pass.toFixed(1)} s on ${machine}`);
  // The two descents are about 150 passes over the fit split, near 100 passes over everything.
  if (pass * 100 > 600) { console.log('the fit would take more than 10 minutes: stop and ask'); return 1; }
  const result = evaluate(fixtures, GRID, line => console.log(line));
  const md = render(result, machine, now() - t0);
  mkdirSync(join(out, 'fit'), {recursive: true});
  writeFileSync(join(out, 'fit', 'switch.md'), md);
  writeFileSync(join(out, 'fit', 'switch.json'), JSON.stringify({machine, ...result}, null, 1));
  console.log(md);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
