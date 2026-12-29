import {bulkFor, spToRecord} from '../data/usage';
import type {CalcMon} from '../calc/types';
import type {BattleState, MonState} from '../state/types';
import type {Candidate} from './types';

const liveParts = (m: MonState) => ({hpPct: m.hpPct, status: m.status, boosts: m.boosts, itemConsumed: m.revealed.itemConsumed});

/**
 * The opponent as an attacker or a speed subject under one candidate. The forme is `state.form` once the
 * Pokémon has Mega Evolved, and the candidate's base forme before that: a stone holder is never
 * calculated as its Mega forme until the Mega Evolution is reported, and one that stays behind after
 * another mon used the Mega stays in base forme for good.
 */
export function oppAttacker(state: BattleState, idx: number, cand: Candidate): CalcMon {
  const m = state.sides.opp.team[idx];
  return {
    species: m.form ?? cand.baseForme, nature: cand.nature, statPoints: spToRecord(cand.sp),
    item: m.revealed.itemConsumed ? undefined : cand.item, ability: cand.ability, ...liveParts(m),
  };
}

/**
 * The opponent as a defender. Bulk always comes from `bulkFor` (the worst-case spread for the move's
 * category), never from a candidate's own stat points. Item and ability come from the reveal or the
 * sheet, else from the candidate (the only part of a candidate that matters for defense).
 */
export function oppDefender(state: BattleState, idx: number, category: 'Physical' | 'Special', cand?: Candidate): CalcMon {
  const m = state.sides.opp.team[idx];
  const species = m.form ?? (cand ? cand.baseForme : m.species);
  const bulk = bulkFor(species, m.sheet?.nature, category);
  const item = m.revealed.item ?? m.sheet?.item ?? cand?.item;
  return {
    species, nature: bulk.nature, statPoints: bulk.statPoints,
    item: m.revealed.itemConsumed ? undefined : item, ability: m.revealed.ability ?? m.sheet?.ability ?? cand?.ability, ...liveParts(m),
  };
}
