import {resolvePreviewConfig} from './config';
import {buildPreviewMatrix} from './matrix';
import {rankWith} from './rank';
import type {PreviewInput, PreviewOptions, PreviewResult} from './types';

/**
 * Pick the bring-4 and lead pair: matrix (M5 queries) then ranking (pure data). Never throws; every problem
 * is a warning. Warnings are ordered input, matrix, rank.
 *
 * Cache note: the calc cache is shared. M7's first turn reuses these entries only if its battle inference
 * is built with the same `maxCandidates` (the candidate subsets differ otherwise, so only some keys hit).
 * Weight changes need no new matrix: call `rankOptions(result.matrix, newConfig)`.
 */
export function selectPreview(input: PreviewInput, opts: PreviewOptions = {}): PreviewResult {
  const built = buildPreviewMatrix(input, opts);
  const {config} = resolvePreviewConfig(opts);
  const ranked = built.usable ? rankWith(built.matrix, config, opts.topN ?? 3) : {options: [], scored: 0};
  return {options: ranked.options, matrix: built.matrix, warnings: built.warnings, names: built.names, calcs: built.calcs, optionsScored: ranked.scored};
}
