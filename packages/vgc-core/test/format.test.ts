import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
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
  it('legal list records the pinned Showdown commit', () => {
    const l = JSON.parse(readFileSync(resolve(__dirname, '../data/legal-mD.json'), 'utf8'));
    expect(l.ref).toMatch(/^[0-9a-f]{40}$/);
  });
});
