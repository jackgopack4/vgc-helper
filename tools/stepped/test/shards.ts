// The bodies of the sharded replay tests. Each test file is one shard, so vitest runs them in parallel.
import {isDeepStrictEqual} from 'node:util';
import {describe, expect, it} from 'vitest';
import {advise, createTurnJob, type SearchResult, type TurnJob, type TurnOptions} from '../../../packages/vgc-core/src';
import {CLI, DEVICE, positions, replayFiles, type Position} from './positions';
import {advise as reference} from './reference-advise';

/** Every how many positions (over one replay) the `cli` profile is checked too. */
const CLI_EVERY = 10;
export const FIRST = {maxMyJoints: 60, oppTopK: 2, maxPairs: 120};

/** A result without the counters that depend on what ran before it. */
export const comparable = (r: SearchResult): SearchResult => ({...r, stats: {...r.stats, calcCalls: 0, calcComputed: 0, tableEntries: 0}});

/** `toStrictEqual`, reached only on a difference: it is slow on the kept outcomes. */
function same(actual: SearchResult, expected: SearchResult, label: string): void {
  const a = comparable(actual), b = comparable(expected);
  if (isDeepStrictEqual(a, b)) return;
  expect(a, label).toStrictEqual(b);
  throw new Error(`${label}: results differ`);
}

export function finish(job: TurnJob, size: number): SearchResult {
  while (!job.step(size).done);
  return job.result()!;
}

function checkEqual(p: Position, opts: TurnOptions): void {
  const want = reference(p.state, {...opts, keepOutcomes: true});
  for (const size of [1, 7, Infinity]) same(finish(createTurnJob(p.state, {...opts, keepOutcomes: true}), size), want, `${p.name}, step ${size}`);
  const {outcomes, ...plain} = want;
  expect(outcomes, p.name).toBeDefined();
  same(advise(p.state, opts), plain, `${p.name}, advise`);
}

function perReplay(title: string, shard: number, shards: number, check: (ps: Position[]) => void): void {
  describe(title, () => {
    replayFiles().forEach((file, index) => {
      if (index % shards !== shard) return;
      it(file, () => {
        const ps = positions(i => i === index);
        expect(ps.length).toBeGreaterThan(0);
        check(ps);
      }, 300_000);
    });
  });
}

export function equalShard(shard: number): void {
  perReplay(`stepped search equals the frozen advise, shard ${shard}`, shard, 6, ps => {
    ps.forEach((p, k) => {
      checkEqual(p, DEVICE);
      if (k % CLI_EVERY === 0) checkEqual(p, CLI);
    });
  });
}

export function firstShard(shard: number): void {
  perReplay(`first answer of the stepped search, shard ${shard}`, shard, 2, ps => {
    for (const p of ps) {
      const small = reference(p.state, {...DEVICE, config: {search: FIRST}});
      const job = createTurnJob(p.state, {...DEVICE, first: FIRST});
      let readyBeforeDone = false;
      for (let progress = job.progress(); !progress.done;) {
        progress = job.step(7);
        if (progress.provisionalReady && !progress.done) readyBeforeDone = true;
      }
      expect(readyBeforeDone, p.name).toBe(true);
      same(job.provisional()!, {...small, provisional: true}, `${p.name}, first`);
      same(job.result()!, reference(p.state, DEVICE), `${p.name}, full`);
    }
  });
}
