import {describe, expect, it} from 'vitest';
import abilityData from '../../data/legal-abilities.json';
import legal from '../../data/legal-mD.json';
import * as T from '../../src/turn/movedata';

/**
 * Abilities that change turn flow (who acts, who is hit, who can switch). The gen 0 dex lists only some ability
 * slots, so the holders come from `data/legal-abilities.json` (Showdown `data/pokedex.ts`, all slots).
 * Damage abilities such as Technician or Multiscale are left to @smogon/calc.
 */
type Status = 'handled' | 'partial' | 'gap';
export const TURN_FLOW: Record<string, {status: Status; note: string}> = {
  'Unseen Fist': {status: 'handled', note: 'contact moves through protection at 1/4 damage'},
  'Piercing Drill': {status: 'handled', note: 'same as Unseen Fist'},
  'Stalwart': {status: 'handled', note: 'ignores redirection'},
  'Overcoat': {status: 'handled', note: 'powder immune, so Rage Powder does not redirect'},
  'Inner Focus': {status: 'handled', note: 'flinch immune'},
  'Shield Dust': {status: 'handled', note: 'flinch immune'},
  'Armor Tail': {status: 'handled', note: 'blocks priority moves aimed at the side'},
  'Queenly Majesty': {status: 'handled', note: 'blocks priority moves aimed at the side'},
  'Sturdy': {status: 'partial', note: 'survival at full HP only'},
  'Gale Wings': {status: 'handled', note: 'in movePriority (full HP)'},
  'Prankster': {status: 'handled', note: 'priority counts for both sides; fails against Dark-type foes'},
  'Drought': {status: 'handled', note: 'weather on switch-in and Mega Evolution, both sides'},
  'Drizzle': {status: 'handled', note: 'weather on switch-in and Mega Evolution, both sides'},
  'Sand Stream': {status: 'handled', note: 'weather on switch-in and Mega Evolution, both sides'},
  'Snow Warning': {status: 'handled', note: 'weather on switch-in and Mega Evolution, both sides'},
  'Clear Body': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'White Smoke': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Hyper Cutter': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Oblivious': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Own Tempo': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Scrappy': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Mirror Armor': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Contrary': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Defiant': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Competitive': {status: 'handled', note: 'Intimidate response (INTIMIDATE_RESPONSE)'},
  'Intimidate': {status: 'handled', note: 'switch-in and Mega Attack drop, mixed over the victim ability'},
  'Lightning Rod': {status: 'handled', note: 'draws single-target Electric moves from either side'},
  'Storm Drain': {status: 'handled', note: 'draws single-target Water moves from either side'},
  'Grassy Surge': {status: 'handled', note: 'terrain on switch-in and Mega Evolution, both sides'},
  'Psychic Surge': {status: 'handled', note: 'terrain on switch-in and Mega Evolution, both sides'},
  'Electric Surge': {status: 'handled', note: 'terrain on switch-in and Mega Evolution, both sides'},
  'Shadow Tag': {status: 'handled', note: 'removes switches for the trapped side (Ghost, Shed Shell and Shadow Tag exempt)'},
  'Magic Bounce': {status: 'gap', note: 'status moves are not reflected'},
  'Good as Gold': {status: 'handled', note: 'status moves aimed at the holder fail'},
  'Guard Dog': {status: 'handled', note: 'Intimidate gives +1 Attack (INTIMIDATE_RESPONSE)'},
  'Friend Guard': {status: 'gap', note: 'the calc flag is never set from state'},
  'No Guard': {status: 'handled', note: 'accuracy is 1 for moves of or at the holder'},
  'Commander': {status: 'partial', note: 'Tatsugiri cannot act or be hit; the +2 on Dondozo comes from StatChanged events, not projected for a switch-in this turn'},
  'Hospitality': {status: 'handled', note: 'ally heal of up to 25% on switch-in, in statusValue'},
  'Mega Sol': {status: 'handled', note: 'the holder attacks as if sunny'},
};

const abilityTables = (): ReadonlySet<string>[] => [
  T.FLINCH_IMMUNE, T.PRIORITY_BLOCKERS, T.REDIRECT_IMMUNE, T.POWDER_IMMUNE, T.BYPASS_PROTECT,
  T.PRANKSTER, T.GOOD_AS_GOLD, T.NO_GUARD, T.MEGA_SOL, T.INTIMIDATE, T.SHADOW_TAG, T.HOSPITALITY, new Set(Object.keys(T.INTIMIDATE_RESPONSE)), ...Object.values(T.DRAW_ABILITY), ...Object.keys(T.FIELD_SETTERS).map(n => new Set([n])),
];

const holders = (ability: string): string[] =>
  Object.entries(abilityData.species).filter(([, a]) => (a as string[]).includes(ability)).map(([s]) => s);

describe('ability coverage (M7)', () => {
  it('has an entry for each of the 380 legal species', () => {
    expect(Object.keys(abilityData.species).sort()).toEqual([...legal.species].sort());
    expect(abilityData.ref).toBe(legal.ref);
  });

  for (const name of Object.keys(TURN_FLOW)) {
    it(`${name} is held by a legal species`, () => {
      expect(holders(name).length).toBeGreaterThan(0);
    });
  }

  it('every ability in the turn tables is held by a legal species', () => {
    const tables = abilityTables();
    for (const tbl of tables) for (const name of tbl) expect(holders(name), name).not.toEqual([]);
  });

  it('every ability that the tables handle is marked handled', () => {
    for (const tbl of abilityTables())
      for (const name of tbl) expect(TURN_FLOW[name]?.status, name).toBe('handled');
  });
});
