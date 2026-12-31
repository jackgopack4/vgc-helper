import {describe, expect, it} from 'vitest';
import {advise as reference} from '../../../../tools/stepped/test/reference-advise';
import {calcDamage, initBattle, type BattleState, type SearchResult, type TurnJob, type TurnJobOptions} from '../../src';
import {createTurnJob} from '../../src/turn/job';
import {advise} from '../../src/turn/search';
import {mkSet, mySets, scenario} from './helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const FIRST = {maxMyJoints: 60, oppTopK: 2, maxPairs: 120};
const stateA = () => scenario({opp: OPP});
const stateB = () => scenario({opp: OPP, events: [{type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 15}]});

const comparable = (r: SearchResult): SearchResult => ({...r, stats: {...r.stats, calcCalls: 0, calcComputed: 0, tableEntries: 0}});
function finish(job: TurnJob, size = Infinity): SearchResult {
  while (!job.step(size).done);
  return job.result()!;
}
const codes = (r: SearchResult) => r.warnings.map(w => w.code);

describe('createTurnJob', () => {
  it('does no work until it is stepped, and keeps the input state by reference', () => {
    const s = stateA();
    const job = createTurnJob(s);
    expect(job.state).toBe(s);
    expect(job.progress()).toEqual({phase: 'setup', units: 0, provisionalReady: false, done: false, pairsTotal: 0, pairsDone: 0});
    expect(job.result()).toBeUndefined();
    expect(job.provisional()).toBeUndefined();
  });

  it('step(0), step(-1) and step(NaN) run nothing', () => {
    const job = createTurnJob(stateA());
    job.step(3);
    const at = job.progress();
    for (const n of [0, -1, NaN, 0.5, -Infinity, undefined as unknown as number]) expect(job.step(n)).toEqual(at);
    expect(at.units).toBe(3);
  });

  it('goes through its phases in order, with pair counts that only rise', () => {
    const job = createTurnJob(stateA(), {first: FIRST});
    const phases: string[] = [];
    let pairsDone = 0;
    for (let p = job.progress(); !p.done;) {
      if (phases[phases.length - 1] !== p.phase) phases.push(p.phase);
      const next = job.step(1);
      expect(next.units).toBe(p.units + 1);
      expect(next.pairsDone).toBeGreaterThanOrEqual(pairsDone);
      pairsDone = next.pairsDone;
      if (next.done) expect(next.phase).toBe('done');
      p = next;
    }
    expect(phases).toEqual(['setup', 'policy', 'joints', 'firstPairs', 'firstAnswer', 'fullPairs', 'fullAnswer']);
    const end = job.progress();
    expect(end.pairsDone).toBe(end.pairsTotal);
    expect(end.pairsTotal).toBe(job.result()!.stats.pairs);
  });

  it('without first caps there is no provisional answer', () => {
    const job = createTurnJob(stateA());
    let seen = false;
    for (let p = job.progress(); !p.done; p = job.step(50)) seen ||= p.provisionalReady || p.phase === 'firstPairs';
    expect(seen).toBe(false);
    expect(job.provisional()).toBeUndefined();
    expect(job.result()).not.toHaveProperty('provisional');
  });

  it('the first answer is marked, and keeps outcomes when asked', () => {
    const job = createTurnJob(stateA(), {first: FIRST, keepOutcomes: true});
    finish(job, 7);
    const first = job.provisional()!;
    expect(first.provisional).toBe(true);
    expect(first.outcomes!.joints.length).toBeGreaterThan(0);
    expect(comparable(first)).toStrictEqual(comparable({...reference(stateA(), {config: {search: FIRST}, keepOutcomes: true}), provisional: true}));
  });

  it('cancel and restart: a second job does not disturb the first', () => {
    const a = stateA(), b = stateB();
    const jobA = createTurnJob(a, {first: FIRST});
    jobA.step(40);
    const jobB = createTurnJob(b);
    expect(comparable(finish(jobB))).toStrictEqual(comparable(advise(b)));
    expect(comparable(finish(jobA))).toStrictEqual(comparable(advise(a)));
  });

  it('two jobs stepped in turn give the same results as alone', () => {
    const a = stateA(), b = stateB();
    const jobs = [createTurnJob(a, {first: FIRST}), createTurnJob(b, {first: FIRST})];
    while (!jobs.every(j => j.progress().done)) for (const j of jobs) j.step(1);
    for (const [k, s] of [a, b].entries()) {
      const alone = createTurnJob(s, {first: FIRST});
      expect(comparable(jobs[k].result()!)).toStrictEqual(comparable(finish(alone)));
      expect(comparable(jobs[k].provisional()!)).toStrictEqual(comparable(alone.provisional()!));
    }
  });

  it('counts only the calcs of its own steps', () => {
    const s = stateA();
    const opts: TurnJobOptions = {first: FIRST};
    finish(createTurnJob(s, opts));
    const alone = finish(createTurnJob(s, opts)).stats;
    const job = createTurnJob(s, opts);
    while (!job.step(5).done) calcDamage({species: 'Garchomp'}, 'Earthquake', {species: 'Rillaboom'}, {}, {attackerSide: 'me'});
    expect(job.result()!.stats.calcCalls).toBe(alone.calcCalls);
    expect(alone.calcCalls).toBeGreaterThan(0);
  });

  it('a state with no live mon gives the NoDecision result in one step', () => {
    const job = createTurnJob(initBattle({me: mySets}), {first: FIRST});
    const p = job.step(1);
    expect(p).toMatchObject({done: true, units: 1, phase: 'done', provisionalReady: false});
    expect(codes(job.result()!)).toEqual(['NoDecision']);
    expect(job.result()).toStrictEqual(reference(initBattle({me: mySets})));
    expect(job.provisional()).toBeUndefined();
  });

  it('a state with no inference runs initInference', () => {
    const s: BattleState = {...stateA(), inference: undefined};
    const r = finish(createTurnJob(s), 1);
    expect(r.ranked.length).toBeGreaterThan(0);
    expect(comparable(r)).toStrictEqual(comparable(reference(s)));
  });

  it('bad first caps warn in both results and never throw', () => {
    const s = stateA();
    const job = createTurnJob(s, {first: {maxMyJoints: -1, oppTopK: NaN, maxPairs: 120, depth: 2} as TurnJobOptions['first']});
    const full = finish(job);
    for (const r of [job.provisional()!, full]) expect(codes(r).filter(c => c === 'BadConfig').length).toBe(3);
    expect(job.provisional()!.stats.pairs).toBeLessThanOrEqual(120);
    expect(full.ranked).toEqual(reference(s).ranked);
    for (const bad of ['x', 5, true, []]) {
      const other = createTurnJob(s, {first: bad as unknown as TurnJobOptions['first']});
      expect(codes(finish(other))).toContain('BadConfig');
      expect(other.provisional()).toBeUndefined();
    }
  });

  it('advise ignores first caps', () => {
    const s = stateA();
    const r = advise(s, {first: {depth: 2}} as TurnJobOptions);
    expect(codes(r)).not.toContain('BadConfig');
  });

  it('a pair cap truncates the same joints at every step size, also when the first search has the larger cap', () => {
    const s = stateA();
    for (const maxPairs of [0, 7, 50, 333]) {
      const opts = {config: {search: {maxPairs}}};
      const want = reference(s, opts);
      expect(codes(want)).toContain('SearchTruncated');
      for (const size of [1, 7, Infinity]) {
        const job = createTurnJob(s, {...opts, first: FIRST});
        const got = finish(job, size);
        expect(comparable(got)).toStrictEqual(comparable(want));
        expect(got.ranked.map(x => x.key)).toEqual(want.ranked.map(x => x.key));
        expect(job.progress().pairsDone).toBe(job.progress().pairsTotal);
        expect(comparable(job.provisional()!)).toStrictEqual(comparable({...reference(s, {config: {search: FIRST}}), provisional: true}));
      }
    }
  });

  it('with no level in use it still ranks as advise did', () => {
    const s = stateA();
    const opts = {config: {mode: {kind: 'fixed' as const, level: 'advanced' as const}}};
    expect(comparable(finish(createTurnJob(s, opts), 1))).toStrictEqual(comparable(reference(s, opts)));
  });

  it('a move set with nothing to score is handled', () => {
    const me = [mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Protect']}), mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Protect']})];
    const s = scenario({me, opp: OPP, bring: [0, 1]});
    expect(comparable(finish(createTurnJob(s, {first: FIRST}), 1))).toStrictEqual(comparable(reference(s)));
  });
});
