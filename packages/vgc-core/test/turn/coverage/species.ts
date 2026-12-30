import {E, gap} from './build';
import {LEGAL_SPECIES} from './universe';
import type {Entry} from './types';

/**
 * Legal species with a forme change, an entry effect or a signature mechanic (M7b D1). Every legal `*-Mega*` species is
 * derived below. The A3 species loop adds the rest.
 */
export const SPECIES_HAND: Record<string, Entry> = {
  'Aegislash-Blade': E('partial', 'forme is read as given; the Shield to Blade switch on attacking is not modelled', {where: 'state/select#currentForme'}),
  'Aegislash-Shield': E('partial', 'forme is read as given; the Shield to Blade switch on attacking is not modelled', {where: 'state/select#currentForme'}),
  'Castform-Rainy': E('gap', 'Forecast forme follows the weather; not modelled', {milestone: 'M8+'}),
  'Castform-Snowy': E('gap', 'Forecast forme follows the weather; not modelled', {milestone: 'M8+'}),
  'Castform-Sunny': E('gap', 'Forecast forme follows the weather; not modelled', {milestone: 'M8+'}),
  'Tatsugiri-Droopy': E('partial', 'Commander: cannot act or be hit beside Dondozo; the Dondozo +2 is projected for a known switch-in', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  'Tatsugiri-Stretchy': E('partial', 'Commander: cannot act or be hit beside Dondozo; the Dondozo +2 is projected for a known switch-in', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Ditto: E('gap', 'Imposter transforms into the foe; not modelled', {milestone: 'M8+'}),
  Zoroark: E('gap', 'Illusion shows the last team member; not modelled', {milestone: 'M8+'}),
  'Zoroark-Hisui': E('gap', 'Illusion shows the last team member; not modelled', {milestone: 'M8+'}),
  Kingambit: E('handled', 'Supreme Overlord: alliesFainted is fed to the calc from the state', {where: 'calc/build#makePokemon'}),
  Morpeko: E('gap', 'Hunger Switch alternates forme each turn; not modelled', {milestone: 'M8+'}),
  Mimikyu: E('gap', 'Disguise absorbs the first hit; not modelled', {milestone: 'M8+'}),
  Castform: E('gap', 'Forecast forme follows the weather; not modelled', {milestone: 'M8+'}),
  Tatsugiri: E('partial', 'Commander: cannot act or be hit beside Dondozo; the Dondozo +2 is projected for a known switch-in', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Dondozo: E('partial', 'receives Commander +2 from StatChanged events and from a known Tatsugiri switch-in this turn (commandedNow)', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Basculegion: E('handled', 'Last Respects power is fed through alliesFainted', {where: 'calc/build#makePokemon'}),
  'Basculegion-F': E('handled', 'Last Respects power is fed through alliesFainted', {where: 'calc/build#makePokemon'}),
  Palafin: E('gap', 'Zero to Hero changes forme after switching out; not modelled', {milestone: 'M8+'}),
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
