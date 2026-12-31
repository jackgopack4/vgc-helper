import type {PairOutcome} from './resolve';
import {
  LEVELS, type JointAction, type Level, type LevelMode, type OppJointProb, type Posterior, type SearchResult, type TurnWarning,
  type ValueWeights,
} from './types';
import {valueOf} from './value';

/** What `advise(state, {keepOutcomes: true})` keeps for `rescore`. Plain data, so a tool can store it as JSON. Callers treat it as opaque. */
export interface SearchOutcomes {
  /** The evaluated joints, in the order they were evaluated. */
  joints: JointAction[];
  oppKeys: string[];
  /** The levels in use, and each level's opponent distribution. */
  used: Level[];
  dists: Partial<Record<Level, OppJointProb[]>>;
  weights: Posterior;
  mode: LevelMode;
  /** The value weights the search used. */
  value: ValueWeights;
  /** `pairs[j][k]` is the outcome of `joints[j]` against `oppKeys[k]`. */
  pairs: PairOutcome[][];
}

/** The EV of one joint from its value against each opponent key: per level, then the minimum (worst case) or the weighted sum. */
export function aggregate(
  values: ReadonlyMap<string, number>, used: readonly Level[], dists: Partial<Record<Level, OppJointProb[]>>, weights: Posterior,
  mode: LevelMode,
): {ev: number; byLevel: Partial<Record<Level, number>>} {
  const byLevel: Partial<Record<Level, number>> = {};
  for (const l of used) byLevel[l] = (dists[l] ?? []).reduce((a, e) => a + e.p * (values.get(e.joint.key) ?? 0), 0);
  const ev = mode.kind === 'worstCase'
    ? Math.min(...used.map(l => byLevel[l] as number))
    : used.reduce((a, l) => a + weights[l] * (byLevel[l] as number), 0);
  return {ev, byLevel};
}

/** EV descending, then joint key ascending. */
export const byEvThenKey = (a: {key: string; ev: number}, b: {key: string; ev: number}): number =>
  b.ev - a.ev || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

const LINEAR = ['ko', 'stage', 'tailwind', 'trickRoom', 'status'] as const;
export type RescoreWeights = Partial<Pick<ValueWeights, (typeof LINEAR)[number]>>;

/**
 * Ranks the joints of a kept search again with other linear value weights (M8 S7a). Pure; never throws.
 *
 * This is an approximation of a new `advise`, because two things stay fixed:
 * 1. The joint set. `advise` prunes to `maxMyJoints` with a score that uses `value.ko`.
 * 2. The opponent distribution. The opponent policy uses `tailwind` and `trickRoom` through `speedValue`.
 * Confirm chosen weights with a full `advise` run before you change a default.
 */
export function rescore(result: SearchResult, w: RescoreWeights): {ranked: SearchResult['ranked']; warnings: TurnWarning[]} {
  const warnings: TurnWarning[] = [];
  const o = result.outcomes;
  if (!o) {
    return {ranked: result.ranked, warnings: [{code: 'RescoreNoOutcomes', message: 'the result has no kept outcomes'}]};
  }
  const value: ValueWeights = {...o.value, stage: {...o.value.stage}};
  for (const [k, v] of Object.entries(w ?? {})) {
    if (!(LINEAR as readonly string[]).includes(k)) {
      warnings.push({code: 'RescoreUnknownWeight', message: `${k} cannot be re-scored; ignored`});
    } else if (v === undefined) {
      continue;
    } else if (k === 'stage') {
      Object.assign(value.stage, v);
    } else {
      value[k as Exclude<(typeof LINEAR)[number], 'stage'>] = v as number;
    }
  }
  const used = LEVELS.filter(l => o.used.includes(l));
  const ranked = o.joints.map((j, i) => {
    const values = new Map(o.oppKeys.map((key, k) => [key, valueOf(o.pairs[i][k], value)]));
    return {key: j.key, ev: aggregate(values, used, o.dists, o.weights, o.mode).ev};
  });
  ranked.sort(byEvThenKey);
  return {ranked, warnings};
}
