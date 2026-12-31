import {resolvePreviewConfig} from './config';
import {createPreviewJob, type JobProgress} from './matrix';
import {rankWith} from './rank';
import type {PreviewInput, PreviewOptions, PreviewResult} from './types';

/** A preview selection that runs in units: the matrix units of `createPreviewJob`, then ranking as one unit. */
export interface SelectJob {
  /**
   * Run at most `maxUnits` units. `Infinity` runs to the end. NaN, negative or 0 runs nothing. Never throws.
   * `done` in the answer means `result()` is ready; the cell counts are those of the matrix.
   */
  step(maxUnits: number): JobProgress;
  /** The result, or undefined before `done`. */
  result(): PreviewResult | undefined;
}

/**
 * Start a stepped `selectPreview`. Setup (reading the input and the options, building the battle state) runs
 * here, outside any unit. Never throws.
 */
export function createSelectJob(input: PreviewInput, opts: PreviewOptions = {}): SelectJob {
  const matrix = createPreviewJob(input, opts);
  const {config} = resolvePreviewConfig(opts);
  const topN = opts.topN ?? 3;
  let cells: JobProgress = matrix.step(0);
  let result: PreviewResult | undefined;

  const unit = () => {
    if (!cells.done) { cells = matrix.step(1); return; }
    const built = matrix.result()!;
    const ranked = built.usable ? rankWith(built.matrix, config, topN) : {options: [], scored: 0};
    result = {options: ranked.options, matrix: built.matrix, warnings: built.warnings, names: built.names, calcs: built.calcs, optionsScored: ranked.scored};
  };

  return {
    step(maxUnits: number): JobProgress {
      let left = typeof maxUnits === 'number' && maxUnits > 0 ? Math.floor(maxUnits) : 0;
      for (; left > 0 && !result; left--) unit();
      return {...cells, done: !!result};
    },
    result: () => result,
  };
}

/**
 * Pick the bring-4 and lead pair: matrix (M5 queries) then ranking (pure data). Never throws; every problem
 * is a warning. Warnings are ordered input, matrix, rank.
 *
 * Cache note: the calc cache is shared. M7's first turn reuses these entries only if its battle inference
 * is built with the same `maxCandidates` (the candidate subsets differ otherwise, so only some keys hit).
 * Weight changes need no new matrix: call `rankOptions(result.matrix, newConfig)`.
 */
export function selectPreview(input: PreviewInput, opts: PreviewOptions = {}): PreviewResult {
  const job = createSelectJob(input, opts);
  job.step(Infinity);
  return job.result()!;
}
