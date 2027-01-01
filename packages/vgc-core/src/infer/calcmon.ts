import {bulkFor, spToRecord} from '../data/usage';
import type {CalcMon} from '../calc/types';
import {faintedCount, megaAbility} from '../state/select';
import type {BattleState, MonState} from '../state/types';
import {formeFamily} from '../data/formes';
import {unevolvedAbility} from './abilities';
import {moveCategory} from './rules';
import type {Candidate} from './types';

const liveParts = (m: MonState) => ({hpPct: m.hpPct, status: m.status, boosts: m.boosts, itemConsumed: m.revealed.itemConsumed});

/**
 * The opponent as an attacker or a speed subject under one candidate. The forme is `state.form` once the
 * Pokémon has Mega Evolved, and the candidate's base forme before that: a stone holder is never
 * calculated as its Mega forme until the Mega Evolution is reported, and one that stays behind after
 * another mon used the Mega stays in base forme for good.
 */
export function oppAttacker(state: BattleState, idx: number, cand: Candidate, form?: string): CalcMon {
  const m = state.sides.opp.team[idx];
  const species = form ?? m.form ?? cand.baseForme;
  return {
    species, nature: cand.nature, statPoints: spToRecord(cand.sp),
    item: m.revealed.itemConsumed ? undefined : cand.item, ability: megaAbility(species) ?? unevolvedAbility(m, cand), ...liveParts(m),
    alliesFainted: faintedCount(state, 'opp'),
  };
}

/**
 * The opponent as a defender. Bulk always comes from `bulkFor` (the worst-case spread for the move's
 * category), never from a candidate's own stat points. Item and ability come from the reveal or the
 * sheet, else from the candidate (the only part of a candidate that matters for defense).
 */
export function oppDefender(state: BattleState, idx: number, category: 'Physical' | 'Special', cand?: Candidate, form?: string): CalcMon {
  const m = state.sides.opp.team[idx];
  const species = form ?? m.form ?? (cand ? cand.baseForme : m.species);
  const bulk = bulkFor(species, m.sheet?.nature, category);
  const item = m.revealed.item ?? m.sheet?.item ?? cand?.item;
  return {
    species, nature: bulk.nature, statPoints: bulk.statPoints,
    item: m.revealed.itemConsumed ? undefined : item, ability: megaAbility(species) ?? m.revealed.ability ?? m.sheet?.ability ?? (cand && unevolvedAbility(m, cand)), ...liveParts(m),
  };
}

const isMega = (f: string | undefined) => !!f && /-Mega(-[XYZ])?$/.test(f);

/** Can this candidate still Mega Evolve? Not once it has, not once another opponent Pokémon used the Mega, not once it fainted. */
export function megaPossible(state: BattleState, idx: number, cand: Candidate): boolean {
  const m = state.sides.opp.team[idx];
  if (!m || m.fainted || isMega(m.form) || !isMega(cand.forme) || cand.forme === cand.baseForme) return false;
  const used = state.inference?.megaUsed;
  return used === undefined || used === idx;
}

/**
 * The formes the opponent Pokémon could be in when its move lands, for worst-case queries. Callers
 * calculate each and keep the one that is most dangerous to me. Evidence updates never use this: they use
 * the forme that actually acted (`oppAttacker` and `oppDefender` without `form`).
 * - A candidate that can still Mega Evolve: the current forme and its Mega forme.
 * - Aegislash with an attacking move: Blade, because Stance Change acts before damage.
 * - Morpeko with Aura Wheel: both formes, because its type depends on Hunger Switch.
 */
export function formChoices(state: BattleState, idx: number, cand: Candidate, role: 'attack' | 'defend', move?: string): string[] {
  const m = state.sides.opp.team[idx];
  const current = m.form ?? cand.baseForme;
  // Aura Wheel is Electric as Full Belly Morpeko and Dark as Hangry; Hunger Switch flips it every turn.
  if (role === 'attack' && move && formeFamily(current)?.preview === 'Morpeko' && move.toLowerCase().replace(/[^a-z]/g, '') === 'aurawheel') return ['Morpeko', 'Morpeko-Hangry'];
  if (role === 'attack' && move && formeFamily(current)?.preview === 'Aegislash') {
    const c = moveCategory(move);
    if (c === 'Physical' || c === 'Special') return ['Aegislash-Blade'];
  }
  return megaPossible(state, idx, cand) ? [current, cand.forme] : [current];
}
