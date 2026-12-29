import type {PairOutcome} from './resolve';
import type {ValueWeights} from './types';

/**
 * V(my, opp) for one resolved pair, in HP% points. Positive is good for me.
 * `dealt` already includes the HP a KO removes; `w.ko` is the extra worth of removing a mon's future actions.
 */
export function valueOf(o: PairOutcome, w: ValueWeights): number {
  const sum = (x: readonly number[]) => x.reduce((a, b) => a + b, 0);
  return w.hp * (sum(o.dealt) - sum(o.taken))
    + w.ko * (sum(o.koOpp) - sum(o.koMe))
    + w.field * (w.tailwind * o.fieldDelta.tailwind + w.trickRoom * o.fieldDelta.trickRoom)
    + w.status * o.statusValue;
}
