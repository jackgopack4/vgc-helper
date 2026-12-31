/**
 * S8: how well the engine's opponent levels explain switches and Protects, and whether threatened mons do either more often
 * than the engine's own pattern says. `observe` folds only, no `advise`. The bars were fixed before the first run
 * (`.claude/plans/m8-batch3.md`): do not change one after seeing a result.
 *
 *   npx tsx tools/fit/kinds.ts --machine "<cpu>" [--out tools/cli/out]
 */
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {lookupMove} from '../../packages/vgc-core/src/dex';
import {moveCategory} from '../../packages/vgc-core/src/infer/rules';
import type {TurnOptions} from '../../packages/vgc-core/src';
import type {BattleState} from '../../packages/vgc-core/src/state/types';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {effectiveLevels, observedInList} from '../../packages/vgc-core/src/turn/levels';
import {STALL_MOVES, moveId, targetClass} from '../../packages/vgc-core/src/turn/movedata';
import {onPsychicTerrain} from '../../packages/vgc-core/src/turn/order';
import {DamageTable} from '../../packages/vgc-core/src/turn/table';
import {LEVELS, type LevelTracker, type ObservedOpp, type OppAction, type Posterior} from '../../packages/vgc-core/src/turn/types';
import {withTopCandidates} from '../../packages/vgc-core/src/turn/view';
import {OPTS} from '../cli/eval-replays';
import {mean, prng} from '../cli/eval-stats';
import {parseReplay, type ActionRecord, type Player} from '../replay/parse';
import {FITTED_LEVELS, levelTurns, type LevelTurn} from './levels';
import {bootstrapMean, loadFixtures, type Fixture, type Interval, type Split} from './lib';
import {mdTable, num, pct, signed} from './report';

export const KINDS = ['switch', 'protect'] as const;
export type Kind = (typeof KINDS)[number];
/** The headline group is the runs where "me" lost: the opponent being predicted won the game. */
export type Group = 'headline' | 'other';

export const BARS = {
  /** List fault: more than this share of a kind's observed actions is in no level's list. */
  list: 0.1,
  /** Rate fault: a rate error at least this large, with an interval that excludes 0. */
  rate: 0.03,
  /** Design needed: a contrast at least this large, with an interval above 0. */
  contrast: 0.05,
  /** No design needed: the contrast interval's upper end is under this. */
  upper: 0.1,
  /** A mon is threatened when my best damaging move on it has at least this KO probability. */
  threat: 0.5,
} as const;

/** `y` is the outcome of a yes/no test; `left` is why the slot is not in it. */
export type Outcome = {y: 0 | 1} | {left: string};

export const kindOf = (o: ObservedOpp): Kind | 'other' =>
  o.kind === 'switch' ? 'switch' : STALL_MOVES.has(moveId(o.move)) ? 'protect' : 'other';

/**
 * One opponent slot's outcome in both tests. A mon with no observed action had neither switched nor used Protect when it
 * fainted or was held back, because both happen first. The rows apply in order: `cant` before fainting.
 */
export function classify(obs: ObservedOpp | undefined, cant: string | undefined, fainted: boolean): Record<Kind, Outcome> {
  const both = (s: 0 | 1, p: 0 | 1): Record<Kind, Outcome> => ({switch: {y: s}, protect: {y: p}});
  if (obs) { const k = kindOf(obs); return both(k === 'switch' ? 1 : 0, k === 'protect' ? 1 : 0); }
  if (cant !== undefined) {
    const reason = cant.toLowerCase();
    if (reason === 'flinch' || reason === 'recharge' || reason === 'disable') return both(0, 0);
    return {switch: {y: 0}, protect: {left: `cant: ${reason}`}};
  }
  if (fainted) return both(0, 0);
  return {switch: {left: 'hidden, did not faint'}, protect: {left: 'hidden, did not faint'}};
}

const actionKind = (a: OppAction): Kind | 'other' =>
  a.kind === 'switch' ? 'switch' : a.kind === 'move' && STALL_MOVES.has(moveId(a.move)) ? 'protect' : 'other';

/** The engine's forecast for one slot: each level's joint policy, weighted by the posterior before the turn. */
export function forecast(
  dists: NonNullable<LevelTracker['pending']>['dists'], w: Posterior, slot: 0 | 1,
): Record<Kind | 'other', number> {
  const out = {switch: 0, protect: 0, other: 0};
  for (const l of LEVELS) {
    for (const e of dists[l] ?? []) out[actionKind(e.joint.actions[slot])] += w[l] * e.p;
  }
  return out;
}

/** The best KO probability of my live actives' damaging moves on opponent mon `i`. Mirrors `threatKO` in `turn/opponent.ts`. */
function threat(view: BattleState, table: DamageTable, i: number): number {
  const mine = view.sides.me.actives.flatMap(idx => {
    const mon = idx === null || idx === undefined ? undefined : view.sides.me.team[idx];
    return mon && !mon.fainted ? [{idx: idx!, mon}] : [];
  });
  const spread = mine.length >= 2 ? 2 : 1;
  let best = 0;
  for (const {idx, mon} of mine) {
    for (const m of mon.set?.moves ?? []) {
      if (!lookupMove(m) || moveCategory(m) === 'Status') continue;
      const cls = targetClass(m, onPsychicTerrain(view, {side: 'me', idx}));
      if (cls !== 'foe' && cls !== 'spreadFoes' && cls !== 'spreadAll') continue;
      best = Math.max(best, table.mine(idx, m, i, {targets: cls === 'foe' ? 1 : spread}).koProb);
    }
  }
  return best;
}

export interface SlotRow {
  replay: string; side: Player; turn: number; slot: 0 | 1; group: Group; split: Split;
  species: string;
  threatened: boolean;
  /** `protectStreak` at the decision. */
  streak: number;
  p: Record<Kind | 'other', number>;
  observed?: Kind | 'other';
  /** The observed move or the species switched to, for listing unlisted actions. */
  action?: string;
  /** Observed, and in no level's list. */
  unlisted: boolean;
  outcome: Record<Kind, Outcome>;
}

/** A turn that carries level evidence, for the contract's raw number. */
export interface TurnRow {group: Group; kind: Kind | 'other'; scores: LevelTurn['scores']}

export function collect(fixtures: readonly Fixture[], opts: TurnOptions = OPTS): {slots: SlotRow[]; turns: TurnRow[]} {
  const cfg = resolveTurnConfig(opts).config;
  const slots: SlotRow[] = [];
  const turns: TurnRow[] = [];
  for (const f of fixtures) {
    const r = parseReplay(f.log, {id: f.id});
    for (const side of ['p1', 'p2'] as const) {
      const group: Group = r.winner !== side ? 'headline' : 'other';
      const oppSide: Player = side === 'p1' ? 'p2' : 'p1';
      const kinds = new Map<number, Kind | 'other'>();
      const scored = levelTurns(r, side, f.split, opts, ({turn, pending, before, after}) => {
        const seen = pending.obs.flatMap(o => (o ? [kindOf(o)] : []));
        kinds.set(turn.n, seen.includes('switch') ? 'switch' : seen.includes('protect') ? 'protect' : 'other');
        const w = before.levels?.posterior ?? effectiveLevels(cfg.prior, cfg);
        const view = withTopCandidates(before, cfg.search.candidateMass, cfg.search.maxCandidates);
        const table = new DamageTable(view, cfg);
        for (const slot of [0, 1] as const) {
          const i = before.sides.opp.actives[slot];
          if (i === null || i === undefined || before.sides.opp.team[i].fainted) continue;
          const mon = before.sides.opp.team[i];
          const o = pending.obs[slot];
          const cant = turn.actions[oppSide].find((a: ActionRecord) => a.slot === slot && a.kind === 'cant');
          slots.push({
            replay: r.id, side, turn: turn.n, slot, group, split: f.split, species: mon.species,
            threatened: threat(view, table, i) >= BARS.threat,
            streak: mon.protectStreak,
            p: forecast(pending.dists, w, slot),
            ...(o ? {observed: kindOf(o), action: o.kind === 'move' ? o.move : `switch to ${after.sides.opp.team[o.to].species}`} : {}),
            unlisted: !!o && !LEVELS.some(l => observedInList(pending.dists[l] ?? [], slot, o)),
            outcome: classify(o, cant ? cant.reason ?? '' : undefined, after.sides.opp.team[i].fainted),
          });
        }
      });
      for (const t of scored) turns.push({group, kind: kinds.get(t.turn)!, scores: t.scores});
    }
  }
  return {slots, turns};
}

export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const logit = (p: number): number => { const c = Math.min(1 - 1e-6, Math.max(1e-6, p)); return Math.log(c / (1 - c)); };
export const shift = (p: number, b: number): number => sigmoid(logit(p) + b);

/** The `b` that makes the mean of the shifted forecasts equal the mean outcome, by bisection. */
export function fitShift(xs: readonly {p: number; y: number}[]): number {
  if (!xs.length) return 0;
  const want = mean(xs.map(x => x.y));
  let lo = -40, hi = 40;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (mean(xs.map(x => shift(x.p, mid))) < want) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Mean value of the threatened items minus that of the others, with a 95% interval from resampling whole replays.
 * A resample with an empty side has no difference and is dropped.
 */
export function bootstrapContrast(
  items: readonly {replay: string; threatened: boolean; value: number}[], samples = 2000, seed = 1,
): Interval {
  const groups = new Map<string, [number, number, number, number]>();
  for (const x of items) {
    const g = groups.get(x.replay) ?? [0, 0, 0, 0];
    g[x.threatened ? 0 : 2] += x.value;
    g[x.threatened ? 1 : 3] += 1;
    groups.set(x.replay, g);
  }
  const gs = [...groups.values()];
  const diff = (s: readonly number[]) => s[0] / s[1] - s[2] / s[3];
  const add = (into: number[], g: readonly number[]) => { for (let k = 0; k < 4; k++) into[k] += g[k]; };
  const all = [0, 0, 0, 0];
  for (const g of gs) add(all, g);
  if (!all[1] || !all[3]) return {mean: NaN, lo: NaN, hi: NaN};
  const rnd = prng(seed);
  const diffs: number[] = [];
  for (let s = 0; s < samples; s++) {
    const sum = [0, 0, 0, 0];
    for (let k = 0; k < gs.length; k++) add(sum, gs[Math.floor(rnd() * gs.length)]);
    if (sum[1] && sum[3]) diffs.push(diff(sum));
  }
  diffs.sort((a, b) => a - b);
  return {mean: diff(all), lo: diffs[Math.floor(0.025 * diffs.length)], hi: diffs[Math.floor(0.975 * diffs.length)]};
}

export interface Arm {n: number; events: number; meanP: number; meanQ: number}

export interface KindResult {
  /** Observed actions of this kind, listed or not. */
  observed: number;
  unlisted: number;
  /** Slots in the test and the number that did it. */
  slots: number;
  events: number;
  /** Slots where the option was not open (`P = 0`) and nothing was observed of this kind. */
  closed: number;
  left: Record<string, number>;
  shift: number;
  rate: Interval;
  contrast: Interval;
  threatened: Arm;
  rest: Arm;
}

/** One yes/no test over some slots. For Protect, the contrast and `b` use only slots with no Protect the turn before. */
export function testKind(rows: readonly SlotRow[], kind: Kind): KindResult {
  const left: Record<string, number> = {};
  const inTest: {replay: string; threatened: boolean; streak: number; p: number; y: number}[] = [];
  let closed = 0;
  for (const r of rows) {
    const o = r.outcome[kind];
    if ('left' in o) left[o.left] = (left[o.left] ?? 0) + 1;
    else if (r.p[kind] > 0) inTest.push({replay: r.replay, threatened: r.threatened, streak: r.streak, p: r.p[kind], y: o.y});
    else if (!o.y) closed++;
  }
  const timed = kind === 'protect' ? inTest.filter(x => x.streak === 0) : inTest;
  const b = fitShift(timed);
  const shifted = timed.map(x => ({...x, q: shift(x.p, b)}));
  const arm = (threatened: boolean): Arm => {
    const xs = shifted.filter(x => x.threatened === threatened);
    return {n: xs.length, events: xs.reduce((a, x) => a + x.y, 0), meanP: mean(xs.map(x => x.p)), meanQ: mean(xs.map(x => x.q))};
  };
  const observed = rows.filter(r => r.observed === kind);
  return {
    observed: observed.length, unlisted: observed.filter(r => r.unlisted).length,
    slots: inTest.length, events: inTest.reduce((a, x) => a + x.y, 0), closed, left, shift: b,
    rate: bootstrapMean(inTest.map(x => ({replay: x.replay, value: x.y - x.p}))),
    contrast: bootstrapContrast(shifted.map(x => ({replay: x.replay, threatened: x.threatened, value: x.y - x.q}))),
    threatened: arm(true), rest: arm(false),
  };
}

export type Verdict = 'design needed' | 'no design needed' | 'undecided';

export const listFault = (observed: number, unlisted: number): boolean => observed > 0 && unlisted / observed > BARS.list;

export const rateFault = (rate: Interval): boolean => Math.abs(rate.mean) >= BARS.rate && (rate.lo > 0 || rate.hi < 0);

export function timing(contrast: Interval): Verdict {
  if (contrast.mean >= BARS.contrast && contrast.lo > 0) return 'design needed';
  return contrast.hi < BARS.upper ? 'no design needed' : 'undecided';
}

export function overall(verdicts: readonly Verdict[]): Verdict {
  return verdicts.includes('design needed') ? 'design needed' : verdicts.includes('undecided') ? 'undecided' : 'no design needed';
}

export interface LevelMeans {group: Group; turnsWith: Kind | 'other'; level: string; turns: number; ll: number}

export interface Analysis {
  tests: {group: Group; split: Split | 'all'; kind: Kind; result: KindResult}[];
  levels: LevelMeans[];
  unlisted: {replay: string; side: Player; turn: number; species: string; kind: Kind | 'other'; action: string}[];
  /** Observed opponent slots by group, to check against the S8 table. */
  observed: Record<Group, Record<Kind | 'other', number>>;
  verdict: Verdict;
  kinds: Record<Kind, {verdict: Verdict; listFault: boolean; rateFault: boolean}>;
}

const GROUPS: readonly Group[] = ['headline', 'other'];

export function analyze({slots, turns}: {slots: readonly SlotRow[]; turns: readonly TurnRow[]}): Analysis {
  const tests = GROUPS.flatMap(group => (['all', 'fit', 'held'] as const).flatMap(split => KINDS.map(kind => ({
    group, split, kind,
    result: testKind(slots.filter(s => s.group === group && (split === 'all' || s.split === split)), kind),
  }))));
  const levels = GROUPS.flatMap(group => (['switch', 'protect', 'other'] as const).flatMap(turnsWith => FITTED_LEVELS.map(level => {
    const xs = turns.filter(t => t.group === group && t.kind === turnsWith).flatMap(t => (t.scores[level] ? [t.scores[level]!.logLikelihood] : []));
    return {group, turnsWith, level, turns: xs.length, ll: mean(xs)};
  })));
  const count = (group: Group, k: Kind | 'other') => slots.filter(s => s.group === group && s.observed === k).length;
  const headline = (kind: Kind) => tests.find(t => t.group === 'headline' && t.split === 'all' && t.kind === kind)!.result;
  const of = (kind: Kind) => {
    const r = headline(kind);
    return {verdict: timing(r.contrast), listFault: listFault(r.observed, r.unlisted), rateFault: rateFault(r.rate)};
  };
  const kinds = {switch: of('switch'), protect: of('protect')};
  return {
    tests, levels,
    unlisted: slots.filter(s => s.unlisted).map(s => ({replay: s.replay, side: s.side, turn: s.turn, species: s.species, kind: s.observed!, action: s.action!})),
    observed: {
      headline: {switch: count('headline', 'switch'), protect: count('headline', 'protect'), other: count('headline', 'other')},
      other: {switch: count('other', 'switch'), protect: count('other', 'protect'), other: count('other', 'other')},
    },
    verdict: overall(KINDS.map(k => kinds[k].verdict)),
    kinds,
  };
}

const ci = (x: Interval): string => `${signed(x.mean, 3)} [${signed(x.lo, 3)}, ${signed(x.hi, 3)}]`;
const NAMES: Record<Kind, string> = {switch: 'switch', protect: 'Protect'};
const GROUP_NAMES: Record<Group, string> = {headline: 'headline (opponent won)', other: 'other (opponent lost)'};
const rate = (a: Arm): string => `${pct(a.events / (a.n || 1))} (${a.events}/${a.n})`;

export function render(a: Analysis, machine: string, seconds: number): string {
  const pooled = a.tests.filter(t => t.split === 'all');
  return [
    '# S8: opponent switches and Protects',
    '',
    `Verdict: **${a.verdict}** (switch: ${a.kinds.switch.verdict}; Protect: ${a.kinds.protect.verdict}). ${seconds.toFixed(1)} s on ${machine}.`,
    '',
    '## Observed slots',
    '',
    mdTable(['group', 'switch', 'Protect', 'other move', 'total'], GROUPS.map(g => {
      const o = a.observed[g];
      return [GROUP_NAMES[g], o.switch, o.protect, o.other, o.switch + o.protect + o.other];
    })),
    '',
    '## Tests',
    '',
    mdTable(['group', 'kind', 'slots', 'events', 'unlisted / observed', 'option closed', 'left out'], pooled.map(t => [
      GROUP_NAMES[t.group], NAMES[t.kind], t.result.slots, t.result.events, `${t.result.unlisted} / ${t.result.observed}`, t.result.closed,
      Object.entries(t.result.left).sort().map(([k, v]) => `${k} ${v}`).join(', ') || 'none',
    ])),
    '',
    '## Threatened against other slots',
    '',
    'Protect counts only slots with no Protect the turn before. `q` is the forecast with the rate error taken out.',
    '',
    mdTable(['group', 'kind', 'slots', 'real rate', 'engine mean P', 'mean q'], pooled.flatMap(t => ([['threatened', t.result.threatened], ['other', t.result.rest]] as const)
      .map(([name, arm]) => [GROUP_NAMES[t.group], `${NAMES[t.kind]}, ${name}`, arm.n, rate(arm), pct(arm.meanP), pct(arm.meanQ)]))),
    '',
    '## Rate error and timing contrast',
    '',
    mdTable(['group', 'split', 'kind', 'rate error', 'timing contrast'], a.tests.map(t =>
      [GROUP_NAMES[t.group], t.split === 'all' ? 'pooled' : t.split === 'held' ? 'held out' : 'fit', NAMES[t.kind], ci(t.result.rate), ci(t.result.contrast)])),
    '',
    '## Level log-likelihood by kind of turn',
    '',
    mdTable(['group', 'turns with', 'level', 'turns', 'mean joint log-likelihood'], a.levels.map(l =>
      [GROUP_NAMES[l.group], l.turnsWith === 'other' ? 'neither' : l.turnsWith === 'protect' ? 'a Protect, no switch' : 'a switch', l.level, l.turns, num(l.ll)])),
    '',
    '## Unlisted actions',
    '',
    a.unlisted.length ? mdTable(['replay', 'side', 'turn', 'mon', 'action'], a.unlisted.map(u => [u.replay, u.side, u.turn, u.species, u.action])) : 'None.',
    '',
  ].join('\n');
}

export function main(argv: readonly string[]): void {
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
  const now = () => Number(process.hrtime.bigint()) / 1e9;
  const t0 = now();
  const analysis = analyze(collect(loadFixtures()));
  const md = render(analysis, machine, now() - t0);
  mkdirSync(join(out, 'fit'), {recursive: true});
  writeFileSync(join(out, 'fit', 'kinds.md'), md);
  writeFileSync(join(out, 'fit', 'kinds.json'), JSON.stringify({machine, ...analysis}, null, 1));
  console.log(md);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
