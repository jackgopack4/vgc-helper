import {E, gap} from './build';
import {LEGAL_SPECIES} from './universe';
import type {Entry} from './types';

/**
 * Legal species with a forme change, an entry effect or a signature mechanic (M7b D1). Every legal `*-Mega*` species is
 * derived below. The A3 species loop adds the rest.
 */
export const SPECIES_HAND: Record<string, Entry> = {
  'Aegislash-Blade': E('partial', 'forme is read as given; the Shield to Blade switch on attacking is not modelled', {where: 'state/select#currentForme'}),
  Morpeko: gap('A11', 'Hunger Switch alternates forme each turn; not modelled'),
  Mimikyu: gap('A10', 'Disguise absorbs the first hit; not modelled'),
  Castform: gap('A10', 'Forecast forme follows the weather; not modelled'),
  Tatsugiri: E('partial', 'Commander: cannot act or be hit beside Dondozo; the Dondozo +2 is not projected', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Dondozo: E('partial', 'receives Commander +2 only from StatChanged events', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Basculegion: E('handled', 'Last Respects power is fed through alliesFainted', {where: 'calc/build#makePokemon'}),
  'Basculegion-F': E('handled', 'Last Respects power is fed through alliesFainted', {where: 'calc/build#makePokemon'}),
  Palafin: gap('A10', 'Zero to Hero changes forme after switching out; not modelled'),
  Greninja: E('partial', 'Battle Bond forme change is not modelled', {where: 'state/select#currentForme'}),
  Squawkabilly: E('handled', 'Intimidate holder: counted as a switch-in Intimidate', {where: 'turn/movedata#INTIMIDATE', test: 'cov:intimidate'}),
};

export function megaSpecies(): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const s of LEGAL_SPECIES) {
    if (/-Mega/.test(s)) out[s] = E('handled', 'Mega forme: damage and ability through the Mega twin', {where: 'turn/actions#megaFormeOf', test: 'cov:mega'});
  }
  return out;
}
export const SPECIES: Record<string, Entry> = {...megaSpecies(), ...SPECIES_HAND};
