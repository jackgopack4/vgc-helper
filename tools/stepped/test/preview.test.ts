// The stepped team preview against the frozen `selectPreview`, on the team previews of the replay fixtures.
import {isDeepStrictEqual} from 'node:util';
import {describe, expect, it} from 'vitest';
import {createPreviewJob, createSelectJob, selectPreview, type PreviewOptions, type PreviewResult, type SelectJob} from '../../../packages/vgc-core/src';
import {previewInputs} from './positions';
import {createPreviewJob as referenceJob} from './reference-matrix';
import {selectPreview as reference} from './reference-preview';

const inputs = previewInputs();
const PROFILES: PreviewOptions[] = [{profile: 'cli'}, {profile: 'device'}];

/** The calc cache is shared, so only the number of calc calls (computed plus hits) does not depend on what ran before. */
const comparable = (r: PreviewResult) => ({...r, calcs: r.calcs.computed + r.calcs.hits});

/** `toStrictEqual`, reached only on a difference: it is slow on a whole matrix. */
function same(actual: unknown, expected: unknown, label: string): void {
  if (isDeepStrictEqual(actual, expected)) return;
  expect(actual, label).toStrictEqual(expected);
  throw new Error(`${label}: results differ`);
}

function finish(job: SelectJob, size: number): PreviewResult {
  while (!job.step(size).done);
  return job.result()!;
}

/** Every answer of `run(maxCells)` until done. */
function runs(job: {run(maxCells: number): {done: boolean}}, maxCells: number): {done: boolean}[] {
  const out = [job.run(maxCells)];
  while (!out[out.length - 1].done) out.push(job.run(maxCells));
  return out;
}

describe('stepped team preview', () => {
  it('has both sides of every replay with open sheets', () => {
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.length % 2).toBe(0);
  });

  for (const opts of PROFILES) {
    it(`equals the frozen selectPreview for step sizes 1, 7 and Infinity, ${opts.profile} profile`, () => {
      for (const {name, input} of inputs) {
        const want = comparable(reference(input, opts));
        expect(want.options.length, name).toBeGreaterThan(0);
        for (const size of [1, 7, Infinity]) same(comparable(finish(createSelectJob(input, opts), size)), want, `${name}, step ${size}`);
        same(comparable(selectPreview(input, opts)), want, `${name}, selectPreview`);
      }
    }, 600_000);
  }

  it('run(maxCells) answers as before, for 1 and 5 cells', () => {
    for (const {name, input} of inputs) {
      for (const maxCells of [1, 5]) {
        const want = referenceJob(input);
        const got = createPreviewJob(input);
        same(runs(got, maxCells), runs(want, maxCells), `${name}, run(${maxCells})`);
        same(got.result()!.matrix, want.result()!.matrix, `${name}, run(${maxCells}) matrix`);
        same(got.result()!.warnings, want.result()!.warnings, `${name}, run(${maxCells}) warnings`);
      }
    }
  }, 600_000);

  it('two jobs stepped in turn give the same results as alone', () => {
    const [a, b] = inputs;
    const jobs = [createSelectJob(a.input), createSelectJob(b.input)];
    while (!jobs.map(j => j.step(5).done).every(Boolean));
    same(comparable(jobs[0].result()!), comparable(reference(a.input)), a.name);
    same(comparable(jobs[1].result()!), comparable(reference(b.input)), b.name);
  });

  it('runs nothing for 0, a negative count or NaN, and ranks in a unit of its own', () => {
    const {input} = inputs[0];
    const job = createSelectJob(input);
    for (const n of [0, -1, NaN, 0.5]) expect(job.step(n).cellsDone).toBe(0);
    const matrix = createPreviewJob(input);
    let units = 0;
    do units++; while (!matrix.step(1).done);
    const before = job.step(units);
    expect(before).toEqual({done: false, cellsDone: before.cellsTotal, cellsTotal: before.cellsTotal});
    expect(job.result()).toBeUndefined();
    expect(job.step(1).done).toBe(true);
    const result = job.result();
    job.step(1);
    expect(job.result()).toBe(result);
  });

  it('passes topN and the config on to the ranking', () => {
    const {input} = inputs[0];
    const opts: PreviewOptions = {topN: 5, config: {maxPerBring4: 1}};
    same(comparable(finish(createSelectJob(input, opts), 7)), comparable(reference(input, opts)), inputs[0].name);
  });

  it('gives no options for an unusable input, in two units', () => {
    const input = {me: inputs[0].input.me.slice(0, 3), opp: inputs[0].input.opp};
    const job = createSelectJob(input);
    expect(job.step(1).done).toBe(false);
    expect(job.step(1).done).toBe(true);
    expect(job.result()).toStrictEqual(reference(input));
    expect(job.result()!.options).toEqual([]);
  });
});
