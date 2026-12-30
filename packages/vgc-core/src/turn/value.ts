import type {PairOutcome} from './resolve';
import type {StageDelta, ValueWeights} from './types';

/**
 * V(my, opp) for one resolved pair, in HP% points. Positive is good for me.
 * `dealt` already includes the HP a KO removes; `w.ko` is the extra worth of removing a mon's future actions.
 */
export function valueOf(o: PairOutcome, w: ValueWeights): number {
  const sum = (x: readonly number[]) => x.reduce((a, b) => a + b, 0);
  const stage = (side: 'me' | 'opp'): number => {
    let t = 0;
    for (const d of o.stages?.[side] ?? []) for (const [k, v] of Object.entries(d as StageDelta)) t += (w.stage[k as keyof typeof w.stage] ?? 0) * (v ?? 0);
    return t;
  };
  return w.hp * (sum(o.dealt) - sum(o.taken) + sum(o.eot?.me ?? [0, 0]) - sum(o.eot?.opp ?? [0, 0]))
    + stage('me') - stage('opp')
    + w.ko * (sum(o.koOpp) - sum(o.koMe))
    + w.field * (w.tailwind * o.fieldDelta.tailwind + w.trickRoom * o.fieldDelta.trickRoom)
    + w.status * o.statusValue
    + (o.hazardValue ?? 0);
}
