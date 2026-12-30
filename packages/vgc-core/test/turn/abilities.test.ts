import {describe, expect, it} from 'vitest';
import abilityData from '../../data/legal-abilities.json';
import legal from '../../data/legal-mD.json';
import * as T from '../../src/turn/movedata';
import {ABILITIES} from './coverage/abilities';

/**
 * The per-ability status table now lives in the coverage registry (`test/turn/coverage/abilities.ts`, M7b A2).
 * The gen 0 dex lists only some ability slots, so the holders come from `data/legal-abilities.json`
 * (Showdown `data/pokedex.ts`, all slots).
 */
const cover = (name: string) => ABILITIES[name.toLowerCase().replace(/[^a-z0-9]/g, '')]?.cover;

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

  it('every ability in the turn tables is held by a legal species', () => {
    const tables = abilityTables();
    for (const tbl of tables) for (const name of tbl) expect(holders(name), name).not.toEqual([]);
  });

  it('every ability that the tables name is handled or partial in the registry', () => {
    for (const tbl of abilityTables())
      for (const name of tbl) expect(['handled', 'partial'], name).toContain(cover(name));
  });
});
