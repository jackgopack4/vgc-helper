import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Generations} from '@smogon/calc';
import {describe, expect, it} from 'vitest';
import {MISSING_IN_GEN0} from '../../../src/turn/movedata';

const DATA = join(__dirname, '..', '..', '..', 'data');
const read = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const sim = read('sim-mechanics.json');
const legal = read('legal-mD.json');
const abil = read('legal-abilities.json') as {species: Record<string, string[]>};
const id = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const gen = Generations.get(0 as any);

describe('sim-mechanics.json (M7b A1)', () => {
  it('is built from the same Showdown ref as legal-mD.json', () => {
    expect(sim.ref).toBe(legal.ref);
    expect(sim.ref).toBe(read('legal-abilities.json').ref);
  });

  it('has every gen 0 move', () => {
    const names = [...gen.moves].map(m => m.name).filter(n => n !== '(No Move)'); // calc sentinel
    expect(names.length).toBeGreaterThan(500);
    expect(names.filter(n => !sim.moves[id(n)])).toEqual([]);
  });

  it('has every gen 0 item', () => {
    const names = [...gen.items].map(i => i.name);
    expect(names.length).toBeGreaterThan(150);
    expect(names.filter(n => !sim.items[id(n)])).toEqual([]);
  });

  it('has every legal ability', () => {
    const names = [...new Set(Object.values(abil.species).flat())];
    expect(names.length).toBe(228);
    expect(names.filter(n => !sim.abilities[id(n)])).toEqual([]);
  });

  it('has an entry for each MISSING_IN_GEN0 name that Showdown knows, or says it is unknown', () => {
    const unknown = [
      ...MISSING_IN_GEN0.moves.filter(m => !sim.moves[id(m)]),
      ...MISSING_IN_GEN0.items.filter(m => !sim.items[id(m)]),
      ...MISSING_IN_GEN0.abilities.filter(m => !sim.abilities[id(m)]),
    ];
    // Names Showdown does not know would be typos in our table; none are allowed.
    expect(unknown).toEqual([]);
  });

  it('records Champions condition values, and they differ from the base game where Champions overrides', () => {
    expect(sim.conditions.par_fullParaChance.value).toBe('1/8');
    expect(sim.conditions.snow_chip.value).toBe('none');
    expect(sim.conditions.sandstorm_chip.value).toBe('1/16 max HP');
  });

  it('flags the pivots and forced switches the plan lists', () => {
    const swap = Object.entries(sim.moves).filter(([, m]: any) => m.selfSwitch).map(([k]) => k).sort();
    for (const m of ['uturn', 'voltswitch', 'flipturn', 'partingshot', 'teleport', 'chillyreception', 'shedtail', 'batonpass']) {
      expect(swap).toContain(m);
    }
    const force = Object.entries(sim.moves).filter(([, m]: any) => m.forceSwitch).map(([k]) => k).sort();
    for (const m of ['roar', 'whirlwind', 'dragontail', 'circlethrow']) expect(force).toContain(m);
  });
});

describe('sim-mechanics.json flags (M7c C1)', () => {
  const flags = (m: string): string[] => sim.moves[m].flags;
  it('keeps base flags under Champions inherit overrides', () => {
    expect(flags('moonblast')).toEqual(expect.arrayContaining(['protect', 'mirror']));
    expect(flags('tackle')).toContain('contact');
    expect(flags('flamewheel')).toContain('defrost');
    expect(flags('icebeam')).toContain('protect');
  });
  it('has no wiped flags: 86 moves are empty in Showdown (Max, Z and a few status moves), a wiped overlay left 330', () => {
    const empty = Object.entries(sim.moves).filter(([, m]: any) => m.flags.length === 0).map(([k]) => k);
    expect(empty.length, empty.join(',')).toBeLessThan(100);
  });
});

