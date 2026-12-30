import {describe, expect, it} from 'vitest';
import abilityData from '../../../data/legal-abilities.json';
import usage from '../../../data/usage-regmc.json';
import {MISSING_IN_GEN0} from '../../../src/turn/movedata';
import {ABILITIES} from './abilities';
import {ITEMS} from './items';
import {MOVES} from './moves';
import {SPECIES} from './species';
import {LEGAL_SPECIES} from './universe';
import {toId} from './types';

/** Abilities that change a mon's forme, copy another mon, or act on entry in a way the calc cannot see (M7b A3). */
const FORME_ABILITIES = ['stancechange', 'hungerswitch', 'disguise', 'forecast', 'commander', 'zerotohero', 'schooling', 'powerconstruct', 'shieldsdown', 'battlebond', 'protosynthesis', 'quarkdrive', 'embodyaspect', 'iceface', 'gulpmissile', 'zenmode', 'imposter', 'illusion', 'terashift', 'supremeoverlord'];

describe('legal-species loop (M7b A3)', () => {
  const species = abilityData.species as Record<string, string[]>;

  it('covers every legal species in legal-abilities.json', () => {
    expect(Object.keys(species).sort()).toEqual([...LEGAL_SPECIES].sort());
  });

  it('every ability slot of every legal species has a registry entry', () => {
    const missing = Object.entries(species).flatMap(([s, abs]) => abs.filter(a => !ABILITIES[toId(a)]).map(a => `${s}:${a}`));
    expect(missing).toEqual([]);
  });

  it('every usage move, item and ability has a registry entry or is a known gen 0 absentee', () => {
    const rows = (usage as unknown as {species: Record<string, {moves?: [string, number][]; items?: [string, number][]; abilities?: [string, number][]}>}).species;
    const bad = new Set<string>();
    for (const [s, r] of Object.entries(rows)) {
      for (const [id] of r.moves ?? []) if (!MOVES[id] && !MISSING_IN_GEN0.moves.includes(id)) bad.add(`move:${id} (${s})`);
      for (const [id] of r.items ?? []) if (!ITEMS[id] && !MISSING_IN_GEN0.items.includes(id)) bad.add(`item:${id} (${s})`);
      for (const [id] of r.abilities ?? []) if (!ABILITIES[id] && !MISSING_IN_GEN0.abilities.includes(id)) bad.add(`ability:${id} (${s})`);
    }
    console.log(`[coverage] usage ids with no registry entry: ${[...bad].join(', ') || 'none'}`);
    expect([...bad]).toEqual([]);
  });

  it('every legal species with a forme, copy or entry ability has a species entry', () => {
    const flagged = Object.entries(species).filter(([, abs]) => abs.some(a => FORME_ABILITIES.includes(toId(a)))).map(([s]) => s);
    console.log(`[coverage] ${flagged.length} species with a forme or entry ability`);
    expect(flagged.filter(s => !(s in SPECIES))).toEqual([]);
  });
});
