import {describe, it, expect} from 'vitest';
import {FORMAT, isLegalSpecies, legalSpeciesCount} from '../src/format';

describe('format', () => {
  it('has Reg M-D rules', () => {
    expect(FORMAT.level).toBe(50);
    expect(FORMAT.bringSize).toBe(4);
    expect(FORMAT.maxStatPoint).toBe(32);
  });
  it('loads the legal list', () => {
    expect(legalSpeciesCount()).toBeGreaterThan(300);
    expect(isLegalSpecies('Regidrago')).toBe(true);
    expect(isLegalSpecies('incineroar')).toBe(true);
  });
  it('rejects restricted and mythical species', () => {
    expect(isLegalSpecies('Miraidon')).toBe(false);
    expect(isLegalSpecies('Mew')).toBe(false);
  });
});
