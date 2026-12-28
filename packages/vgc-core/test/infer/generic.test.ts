import {describe, it, expect} from 'vitest';
import {genericSpreads, defaultMoves, attackingStat, isLegalSpread, moveCategory, lookupMoveTypes} from './helpers';

describe('genericSpreads', () => {
  it('every archetype spends all 66 points and is legal', () => {
    for (const sp of ['Garchomp', 'Gardevoir', 'Kingambit', 'Whimsicott']) {
      for (const g of genericSpreads(sp)) {
        expect(isLegalSpread(g.sp), `${sp} ${g.tag}`).toBe(true);
        expect(g.sp.reduce((a, b) => a + b, 0)).toBe(66);
      }
    }
  });
  it('invests in Atk for a physical species and SpA for a special one', () => {
    expect(attackingStat('Garchomp')).toBe('atk');
    expect(attackingStat('Gardevoir')).toBe('spa');
    expect(genericSpreads('Garchomp').map(g => g.nature)).toEqual(['Jolly', 'Adamant', 'Brave']);
    expect(genericSpreads('Gardevoir').map(g => g.nature)).toEqual(['Timid', 'Modest', 'Quiet']);
    expect(genericSpreads('Garchomp')[0].sp).toEqual([2, 32, 0, 0, 0, 32]);
    expect(genericSpreads('Gardevoir')[0].sp).toEqual([2, 0, 0, 32, 0, 32]);
  });
  it('keeps a fixed nature and still varies the stat points', () => {
    const g = genericSpreads('Garchomp', 'Careful');
    expect(g.every(x => x.nature === 'Careful')).toBe(true);
    expect(new Set(g.map(x => x.sp.join('/'))).size).toBe(3);
  });
});

describe('defaultMoves', () => {
  it('gives four distinct attacking moves, deterministically', () => {
    const a = defaultMoves('Banette');
    expect(a).toHaveLength(4);
    expect(new Set(a).size).toBe(4);
    expect(defaultMoves('Banette')).toEqual(a);
    for (const m of a) expect(moveCategory(m)).toBe('Physical');
  });
  it('prefers STAB and covers different types first', () => {
    const m = defaultMoves('Banette');
    expect(lookupMoveTypes(m[0])).toBe('Ghost');
    expect(new Set(m.map(lookupMoveTypes)).size).toBe(4);
  });
  it('returns nothing for an unknown species', () => {
    expect(defaultMoves('Not A Real Mon')).toEqual([]);
  });
});
