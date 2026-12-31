import type {BattleState} from '../state/types';
import {createTurnJob} from './job';
import type {SearchResult, TurnOptions} from './types';

/**
 * Depth-1 expectimax over my joint actions against the opponent joint distribution, in one call: a turn job run to the end.
 * Pure and deterministic. Never throws on game input.
 */
export function advise(state: BattleState, opts: TurnOptions = {}): SearchResult {
  // No first answer, so no provisional work.
  const job = createTurnJob(state, {...opts, first: undefined});
  job.step(Infinity);
  return job.result()!;
}
