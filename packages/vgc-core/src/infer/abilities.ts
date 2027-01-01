/**
 * Abilities of a stone holder. A Mega candidate carries the Mega forme's ability, but an ability shows when a Pokémon comes
 * out and it Mega Evolves after that: until then it has its base forme's ability.
 */
import legalData from '../../data/legal-abilities.json';
import {usageFor} from '../data/usage';
import {canonicalName, lookupSpecies} from '../dex';
import {toId} from '../format';
import type {MonState} from '../state/types';
import {isMegaForme} from '../state/select';
import type {Candidate} from './types';

const LEGAL = legalData.species as Record<string, string[]>;

export const holdsStone = (c: Pick<Candidate, 'forme' | 'baseForme'>): boolean => isMegaForme(c.forme) && c.forme !== c.baseForme;

/** Can this species, before any Mega Evolution, have the ability? All slots, including the hidden one. */
export function formeCanHave(species: string, ability: string): boolean {
  const list = LEGAL[species] ?? LEGAL[(lookupSpecies(species) as {baseSpecies?: string} | undefined)?.baseSpecies ?? ''] ?? [];
  return list.some(a => toId(a) === toId(ability));
}

/** Does a revealed ability leave this candidate possible? A base forme's ability says nothing against its Mega. */
export function abilityFits(c: Candidate, ability: string): boolean {
  return toId(c.ability ?? '') === toId(ability) || (holdsStone(c) && formeCanHave(c.baseForme, ability));
}

/** The species' abilities from usage data, else its first ability. Shares sum to 1. */
export function baseAbilities(species: string): [string, number][] {
  const list = usageFor(species)?.abilities ?? [];
  const total = list.reduce((t, [, w]) => t + w, 0);
  if (total > 0) return list.map(([a, w]) => [a, w / total]);
  const first = (lookupSpecies(species) as {abilities?: Record<string, string>} | undefined)?.abilities?.['0'];
  return first === undefined ? [] : [[first, 1]];
}

/**
 * The one ability to calculate for a candidate whose Pokémon is not in a Mega forme. For a Mega candidate without a team
 * sheet that is the revealed ability, else the base forme's most used one, never the Mega's.
 */
export function unevolvedAbility(m: MonState, c: Candidate): string | undefined {
  if (m.sheet || !holdsStone(c)) return c.ability;
  const raw = m.revealed.ability;
  if (raw) return canonicalName('ability', raw) ?? raw;
  return [...baseAbilities(c.baseForme)].sort((a, b) => b[1] - a[1])[0]?.[0];
}
