import type {BattleState} from '../state/types';
import type {Candidate} from '../infer/types';

/**
 * A shallow copy of `state` whose opponent candidate lists keep only the heaviest candidates:
 * enough to reach cumulative weight `mass`, at most `max`, at least one. The kept weights are
 * renormalized to sum to 1 and keep their original order. The input is never changed.
 */
export function withTopCandidates(state: BattleState, mass: number, max: number): BattleState {
  const inf = state.inference;
  if (!inf) return state;
  const opp = inf.opp.map(m => {
    const cs = m.candidates;
    if (cs.length <= 1) return m;
    const ranked = cs.map((c, i) => ({c, i})).sort((a, b) => b.c.w - a.c.w || (a.c.key < b.c.key ? -1 : a.c.key > b.c.key ? 1 : 0));
    const keep = new Set<number>();
    let cum = 0;
    for (const {c, i} of ranked) {
      if (keep.size >= Math.max(1, max) || (keep.size >= 1 && cum >= mass)) break;
      keep.add(i); cum += c.w;
    }
    if (keep.size === cs.length) return m;
    const kept: Candidate[] = cs.filter((_, i) => keep.has(i));
    const total = kept.reduce((a, c) => a + c.w, 0);
    return {...m, candidates: kept.map(c => ({...c, w: total > 0 ? c.w / total : 1 / kept.length}))};
  });
  return {...state, inference: {...inf, opp}};
}
