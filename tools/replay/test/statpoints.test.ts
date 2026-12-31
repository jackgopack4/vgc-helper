import {describe, it, expect} from 'vitest';
import {isLegalSpread, usageFor} from '../../../packages/vgc-core/src';
import {archetypeFor, chooseStatPoints} from '../statpoints';

describe('archetypeFor', () => {
  it('maps natures and Trick Room to an archetype', () => {
    expect(archetypeFor('Timid', [])).toBe('fast');
    expect(archetypeFor('jolly', [])).toBe('fast');
    expect(archetypeFor('Brave', [])).toBe('trickroom');
    expect(archetypeFor('Adamant', ['Trick Room'])).toBe('trickroom');
    expect(archetypeFor('Adamant', ['Protect'])).toBe('bulky');
  });
});

describe('chooseStatPoints', () => {
  it('usage rule: the most used spread with the same nature', () => {
    const u = usageFor('Garchomp')!;
    const nature = u.spreads[0].nature;
    const best = [...u.spreads].filter(s => s.nature === nature).sort((a, b) => b.share - a.share)[0];
    const c = chooseStatPoints('Garchomp', nature, ['Earthquake'], 'usage');
    expect(c).toMatchObject({source: 'usage', rule: 'usage', share: best.share});
    expect(c.sp).toEqual(best.sp);
  });
  it('usage rule: no spread with that nature falls back to the archetype and says so', () => {
    const c = chooseStatPoints('Garchomp', 'Docile', ['Earthquake'], 'usage');
    expect(c.source).toBe('archetype-fallback');
    expect(c.tag).toBe('bulky');
    expect(isLegalSpread(c.sp)).toBe(true);
  });
  it('archetype rule never reads usage', () => {
    const nature = usageFor('Garchomp')!.spreads[0].nature;
    const c = chooseStatPoints('Garchomp', nature, [], 'archetype');
    expect(c.source).toBe('archetype');
    expect(c.share).toBeUndefined();
    expect(isLegalSpread(c.sp)).toBe(true);
    expect(c.sp.reduce((a, b) => a + b, 0)).toBe(66);
  });
  it('a species with no usage data still gets a legal archetype', () => {
    const c = chooseStatPoints('Not A Species', 'Jolly', [], 'usage');
    expect(c.source).toBe('archetype-fallback');
    expect(isLegalSpread(c.sp)).toBe(true);
  });
});
