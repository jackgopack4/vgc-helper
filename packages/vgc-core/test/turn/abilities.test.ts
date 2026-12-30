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
  'Drought': {status: 'partial', note: 'weather is set only when my own Mega evolves'},
  'Drizzle': {status: 'partial', note: 'same as Drought'},
  'Sand Stream': {status: 'partial', note: 'same as Drought'},
  'Snow Warning': {status: 'partial', note: 'same as Drought'},
  'Intimidate': {status: 'gap', note: 'no Attack drop on switch-in'},
  'Lightning Rod': {status: 'handled', note: 'draws single-target Electric moves from either side'},
  'Storm Drain': {status: 'handled', note: 'draws single-target Water moves from either side'},
  'Grassy Surge': {status: 'gap', note: 'no terrain on switch-in'},
  'Psychic Surge': {status: 'gap', note: 'no terrain on switch-in, so no priority block'},
  'Electric Surge': {status: 'gap', note: 'no terrain on switch-in'},
  'Shadow Tag': {status: 'gap', note: 'no trapping in legal actions'},
  'Magic Bounce': {status: 'gap', note: 'status moves are not reflected'},
  'Good as Gold': {status: 'handled', note: 'status moves aimed at the holder fail'},
  'Guard Dog': {status: 'gap', note: 'Intimidate would not apply'},
  'Friend Guard': {status: 'gap', note: 'the calc flag is never set from state'},
  'No Guard': {status: 'handled', note: 'accuracy is 1 for moves of or at the holder'},
  'Commander': {status: 'gap', note: 'Tatsugiri and Dondozo are not modelled'},
  'Hospitality': {status: 'gap', note: 'no ally heal on switch-in'},
  'Mega Sol': {status: 'gap', note: 'acts as sun for its own moves'},
};

const abilityTables = (): ReadonlySet<string>[] => [
  T.FLINCH_IMMUNE, T.PRIORITY_BLOCKERS, T.REDIRECT_IMMUNE, T.POWDER_IMMUNE, T.BYPASS_PROTECT,
  T.PRANKSTER, T.GOOD_AS_GOLD, T.NO_GUARD, ...Object.values(T.DRAW_ABILITY),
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
