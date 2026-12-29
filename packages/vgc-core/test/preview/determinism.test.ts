import {describe, expect, it} from 'vitest';
import {clearCalcCache, selectPreview, type PokemonSet} from '../../src';
import {loadSets, mySets, OPP6} from './helpers';

describe('determinism', () => {
  it('C-4 two runs are deep-equal, also after the cache is cleared', () => {
    const a = selectPreview({me: mySets, opp: OPP6});
    const b = selectPreview({me: mySets, opp: OPP6});
    clearCalcCache();
    const c = selectPreview({me: mySets, opp: OPP6});
    const strip = (r: typeof a) => ({...r, calcs: undefined});
    expect(strip(b)).toEqual(strip(a));
    expect(strip(c)).toEqual(strip(a));
  });
});

describe('never throws', () => {
  const noMoves: PokemonSet = {...mySets[0], moves: []};
  const statusOnly: PokemonSet = {...mySets[0], moves: ['Protect', 'Tailwind', 'Encore', 'Trick Room']};
  const cases: [string, Parameters<typeof selectPreview>[0]][] = [
    ['no sets', {me: [], opp: OPP6}],
    ['3 sets', {me: mySets.slice(0, 3), opp: OPP6}],
    ['7 sets', {me: [...mySets, mySets[0]], opp: OPP6}],
    ['unknown species both sides', {me: [{...mySets[0], species: 'Notamon'}, ...mySets.slice(1)], opp: ['Notamon', 'Garchomp']}],
    ['7 opponents', {me: mySets, opp: [...OPP6, 'Gengar']}],
    ['empty opp and no sheets', {me: mySets, opp: []}],
    ['duplicate sheet species', {me: mySets, opp: OPP6, oppSheets: [{species: 'Garchomp', moves: ['Earthquake']}, {species: 'Garchomp', moves: ['Protect']}]}],
    ['a set with no moves', {me: [noMoves, ...mySets.slice(1)], opp: OPP6}],
    ['status-only moves', {me: [statusOnly, ...mySets.slice(1)], opp: OPP6}],
    ['junk input', {me: null, opp: undefined} as never],
    ['two-mega team vs trick room team', {me: loadSets('preview-twomega'), opp: ['Hatterene', 'Torkoal', 'Farigiraf']}],
  ];
  for (const [name, input] of cases) {
    it(`C-5 ${name}`, () => {
      const r = selectPreview(input);
      expect(r.options.length).toBeLessThanOrEqual(3);
      if (!r.options.length) expect(r.warnings.length).toBeGreaterThan(0);
    });
  }
  it('bad options do not throw', () => {
    expect(() => selectPreview({me: mySets, opp: OPP6}, {topN: -2, config: {weights: 3} as never, infer: {maxCandidates: 0}})).not.toThrow();
    expect(selectPreview({me: mySets, opp: OPP6}, {topN: 0}).options).toEqual([]);
  });
});
