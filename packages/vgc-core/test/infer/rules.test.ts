import {describe, it, expect} from 'vitest';
import {moveCategory, itemForbidsMove, isChoiceItem, type Warning} from '../../src';

describe('moveCategory', () => {
  it('reads the calc category', () => {
    expect(moveCategory('Close Combat')).toBe('Physical');
    expect(moveCategory('Moonblast')).toBe('Special');
    expect(moveCategory('Protect')).toBe('Status');
  });
  it('treats a missing category with base power 0 as Status (Trick Room, Tailwind)', () => {
    expect(moveCategory('Trick Room')).toBe('Status');
    expect(moveCategory('Tailwind')).toBe('Status');
  });
  it('returns undefined and warns for a move missing from gen 0 (spore)', () => {
    const w: Warning[] = [];
    expect(moveCategory('spore', w)).toBeUndefined();
    expect(w).toHaveLength(1);
    expect(w[0].code).toBe('UnknownEntity');
  });
});

describe('itemForbidsMove', () => {
  it('Choice items and Assault Vest forbid Status moves, including Protect', () => {
    for (const item of ['Choice Scarf', 'Choice Band', 'Choice Specs', 'Assault Vest']) {
      expect(itemForbidsMove(item, 'Protect')).toBe(true);
      expect(itemForbidsMove(item, 'Trick Room')).toBe(true);
      expect(itemForbidsMove(item, 'Close Combat')).toBe(false);
    }
  });
  it('other items and no item forbid nothing', () => {
    expect(itemForbidsMove('Sitrus Berry', 'Protect')).toBe(false);
    expect(itemForbidsMove(undefined, 'Protect')).toBe(false);
  });
  it('an unknown move never forbids (and warns)', () => {
    const w: Warning[] = [];
    expect(itemForbidsMove('Choice Scarf', 'spore', w)).toBe(false);
    expect(w).toHaveLength(1);
  });
  it('isChoiceItem', () => {
    expect(isChoiceItem('Choice Scarf')).toBe(true);
    expect(isChoiceItem('Assault Vest')).toBe(false);
  });
});
