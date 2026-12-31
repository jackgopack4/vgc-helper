// The body of `units.ts`: the 160 decision states of the first 12 replays, device profile, cold calc cache per job.
import {cpus, loadavg} from 'node:os';
import {clearCalcCache, createTurnJob} from '../../packages/vgc-core/src';
import {legalJoints} from '../../packages/vgc-core/src/turn/actions';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {effectiveLevels} from '../../packages/vgc-core/src/turn/levels';
import {preScorePrefetch} from '../../packages/vgc-core/src/turn/job';
import {policyPrefetch} from '../../packages/vgc-core/src/turn/opponent';
import {DamageTable} from '../../packages/vgc-core/src/turn/table';
import {LEVELS, type TurnJobPhase} from '../../packages/vgc-core/src/turn/types';
import {withTopCandidates} from '../../packages/vgc-core/src/turn/view';
import {DEVICE, positions, type Position} from './test/positions';
import {advise as reference} from './test/reference-advise';

const FIRST = {maxMyJoints: 60, oppTopK: 2, maxPairs: 120};
const RULES = ['Wide Guard', 'Outsped if Scarf', 'Protect fails', 'Redirected', 'KO\'d first', 'Fake Out blocked', 'Feint', 'Crit risk'];
const PAIR_RULE = 'rule: Protect fails';
const PLAN_MAX = 7;

/** The units of an answer with `recs` recommendations. */
const answerLabels = (recs: number) => ['rank', ...Array.from({length: recs}, () => ['parts', ...RULES.map(r => `rule: ${r}`), 'pick']).flat(), 'build'];

/** What each unit before the answers is, in order, worked out apart from the job. */
function labels(p: Position): Partial<Record<TurnJobPhase, string[]>> {
  const cfg = resolveTurnConfig(DEVICE).config;
  const view = withTopCandidates(p.state, cfg.search.candidateMass, cfg.search.maxCandidates);
  const table = new DamageTable(view, cfg);
  const weights = effectiveLevels(p.state.levels?.posterior ?? cfg.prior, cfg);
  const calls = (n: number) => Array<string>(n).fill('table call');
  const policy = LEVELS.filter(l => cfg.levels[l].implemented && weights[l] > 0)
    .flatMap(l => ['list table calls', ...calls(policyPrefetch(view, l, cfg, table).length), 'oppPolicy']);
  const joints = legalJoints(view, cfg);
  return {
    setup: ['setup'], policy,
    joints: ['legalJoints', 'list table calls', ...calls(preScorePrefetch(view, table, cfg, joints).length),
      ...Array<string>(Math.ceil(joints.length / 20)).fill('preScore x20'), 'sort and pair plan'],
  };
}

interface Unit {phase: TurnJobPhase; kind: string; ms: number; at: string}
const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
const stats = (ms: number[]) => { const s = [...ms].sort((a, b) => a - b); return {n: s.length, p50: q(s, 0.5), p99: q(s, 0.99), max: s[s.length - 1]}; };
const f = (x: number) => x.toFixed(2);
const row = (name: string, ms: number[]) => { const s = stats(ms); return `| ${name} | ${s.n} | ${f(s.p50)} | ${f(s.p99)} | ${f(s.max)} |`; };
const header = (first: string) => `| ${first} | units | p50 ms | p99 ms | max ms |\n| --- | --- | --- | --- | --- |`;

const all = positions(i => i < 12);
const units: Unit[] = [];
const toFirst: number[] = [], toDone: number[] = [], plain: number[] = [], before: number[] = [];
const load = loadavg()[0];
for (const p of all) {
  const names = labels(p);
  const seen: Partial<Record<TurnJobPhase, number>> = {};
  clearCalcCache();
  const job = createTurnJob(p.state, {...DEVICE, first: FIRST});
  let total = 0, first = 0;
  const ran: {phase: TurnJobPhase; i: number; ms: number}[] = [];
  for (let progress = job.progress(); !progress.done;) {
    const phase = progress.phase;
    const i = seen[phase] ?? 0;
    seen[phase] = i + 1;
    const t0 = performance.now();
    progress = job.step(1);
    const ms = performance.now() - t0;
    total += ms;
    if (progress.provisionalReady && !first) first = total;
    ran.push({phase, i, ms});
  }
  names.firstAnswer = answerLabels(job.provisional()!.top.length);
  names.fullAnswer = answerLabels(job.result()!.top.length);
  for (const [phase, list] of Object.entries(names)) {
    const n = seen[phase as TurnJobPhase] ?? 0;
    if (n !== list.length) throw new Error(`${p.name} ${phase}: expected ${list.length} units, ran ${n}`);
  }
  for (const u of ran) units.push({phase: u.phase, kind: names[u.phase]?.[u.i] ?? 'pair', ms: u.ms, at: p.name});
  toFirst.push(first);
  toDone.push(total);
  // The whole search in one call, against the frozen old advise.
  clearCalcCache();
  let t0 = performance.now();
  createTurnJob(p.state, DEVICE).step(Infinity);
  plain.push(performance.now() - t0);
  clearCalcCache();
  t0 = performance.now();
  reference(p.state, DEVICE);
  before.push(performance.now() - t0);
}

const isPair = (u: Unit) => u.phase === 'firstPairs' || u.phase === 'fullPairs';
const pairs = stats(units.filter(isPair).map(u => u.ms));
const limit = {p99: 2 * pairs.p99, max: pairs.max};
console.log(`${all.length} states, ${units.length} units, Node ${process.version} --jitless, ${cpus()[0].model}, load average ${load.toFixed(1)} at start`);
console.log(`limit for a phase without pairs: p99 ${f(limit.p99)} ms (2 x pair p99), max ${f(limit.max)} ms (pair max)\n`);
console.log(header('phase'));
for (const phase of ['setup', 'policy', 'joints', 'firstPairs', 'firstAnswer', 'fullPairs', 'fullAnswer'] as const) {
  console.log(row(phase, units.filter(u => u.phase === phase && u.kind !== PAIR_RULE).map(u => u.ms)));
}
console.log(row('Protect fails rule (counted as a pair unit)', units.filter(u => u.kind === PAIR_RULE).map(u => u.ms)));
console.log(`\n${header('unit (without the pairs)')}`);
const groups = new Map<string, Unit[]>();
for (const u of units) if (!isPair(u)) {
  const key = `${u.phase.replace(/^(first|full)Answer$/, 'answer')}: ${u.kind}`;
  groups.set(key, [...(groups.get(key) ?? []), u]);
}
for (const [key, us] of groups) console.log(row(key, us.map(u => u.ms)));
console.log(`\n${header('all pairs together')}\n${row('pair', units.filter(isPair).map(u => u.ms))}`);
const over = units.filter(u => !isPair(u) && u.kind !== PAIR_RULE && u.ms > PLAN_MAX).sort((a, b) => b.ms - a.ms);
console.log(`\nunits without pairs above ${PLAN_MAX} ms, the plan's pair max: ${over.length}`);
for (const u of over) console.log(`  ${f(u.ms)} ms  ${u.phase}: ${u.kind}  (${u.at})`);
console.log('');
const share = ['setup', 'policy', 'joints', 'firstPairs', 'firstAnswer', 'fullPairs', 'fullAnswer']
  .map(p => `${p} ${f(units.filter(u => u.phase === p).reduce((a, u) => a + u.ms, 0) / all.length)}`);
console.log(`mean ms per state by phase: ${share.join(', ')}`);
for (const [name, ms] of [['time to the first answer', toFirst], ['time to the full answer, stepped', toDone], ['job with step(Infinity), no first answer', plain], ['old advise', before]] as const) {
  const s = stats(ms);
  console.log(`${name}: p50 ${s.p50.toFixed(0)} ms, max ${s.max.toFixed(0)} ms, total ${(ms.reduce((a, b) => a + b, 0) / 1000).toFixed(1)} s`);
}
