import {describe, it, expect} from 'vitest';
import {buildUsage, SPREAD_COVERAGE, type Chaos} from '../usage';

const chaos: Chaos = {
  info: {metagame: 'gen9championsvgc2026regmc', cutoff: 1500, 'number of battles': 100},
  data: {
    Incineroar: {
      'Raw count': 100, usage: 0.5,
      Abilities: {Intimidate: 90, Blaze: 10},
      Items: {'Sitrus Berry': 60, 'Safety Goggles': 40, Nothing: 5} as any,
      Moves: {'Fake Out': 100, 'Flare Blitz': 90, Protect: 80},
      Teammates: {Rillaboom: 50},
      Spreads: {
        'Adamant:32/32/0/0/2/0': 50,           // most common, low bulk
        'Careful:32/0/14/0/20/0': 30,          // special bulk
        'Bold:32/0/32/0/2/0': 10,              // best physical bulk (in the 85% set)
        'Jolly:0/32/0/0/2/32': 9,              // outside the 85% set
        'Careful:32/0/0/0/32/2': 1,            // best special bulk, outside the set
      },
    },
    Aegislash: {
      'Raw count': 10, usage: 0.1, Abilities: {}, Items: {}, Moves: {}, Teammates: {},
      Spreads: {'Adamant:32/32/0/0/2/0': 1},
    },
    NotARealMon: {'Raw count': 1, usage: 0, Abilities: {}, Items: {}, Moves: {}, Teammates: {}, Spreads: {'Adamant:0/0/0/0/0/0': 1}},
  },
};

describe('buildUsage', () => {
  const u = buildUsage(chaos, '2026-11');
  const inc = u.species['Incineroar'];
  it('keeps source info and flags unresolved species', () => {
    expect(u.source.month).toBe('2026-11');
    expect(u.coverage).toBe(SPREAD_COVERAGE);
    expect(u.unresolved).toEqual(['NotARealMon']);
  });
  it('splits Aegislash into its calc formes', () => {
    expect(u.species['Aegislash-Shield']).toBeDefined();
    expect(u.species['Aegislash-Blade']).toBeDefined();
    expect(u.species['Aegislash-Shield'].bulk.any.phys.d).toBeGreaterThan(u.species['Aegislash-Blade'].bulk.any.phys.d);
  });
  it('normalises weights and drops "Nothing"', () => {
    expect(inc.items.map(i => i[0])).toEqual(['Sitrus Berry', 'Safety Goggles']);
    expect(inc.abilities[0]).toEqual(['Intimidate', 0.9]);
    expect(inc.spreads[0][0]).toBe('Adamant');
  });
  it('picks real worst-case spreads from the 85% set only', () => {
    // 50 + 30 + 10 = 90 of 100 reaches 85%, so the last two spreads are excluded.
    expect(inc.bulk.any.phys.sp).toEqual([32, 0, 32, 0, 2, 0]);
    expect(inc.bulk.any.phys.n).toBe('Bold');
    expect(inc.bulk.any.spec.sp).toEqual([32, 0, 14, 0, 20, 0]);
    expect(inc.bulk.any.spec.n).toBe('Careful');
  });
  it('never exceeds the 66 stat point cap', () => {
    for (const sp of Object.values(u.species)) {
      for (const b of [sp.bulk.any, ...Object.values(sp.bulk.byNature)]) {
        for (const pick of [b.phys, b.spec]) expect(pick.sp.reduce((a, x) => a + x, 0)).toBeLessThanOrEqual(66);
      }
    }
  });
  it('gives per-nature picks for open sheets', () => {
    expect(Object.keys(inc.bulk.byNature).sort()).toEqual(['Adamant', 'Bold', 'Careful']);
    expect(inc.bulk.byNature['Careful'].phys.sp).toEqual([32, 0, 14, 0, 20, 0]);
  });
});
