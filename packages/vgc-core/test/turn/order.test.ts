import {describe, expect, it} from 'vitest';
import {beforeProb, hitInterval, isGrounded, orderCtx, protectSuccess, sumUniformTail} from '../../src/turn/order';
import {TURN_CONFIG} from '../../src/turn/config';
import {abilityProbs, itemProbs, toFieldState} from '../../src';
import {scenario} from './helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];

describe('order helpers (M7 step 5)', () => {
  it('sumUniformTail against hand values', () => {
    expect(sumUniformTail(10, [5, 5], [5, 5])).toBe(1);
    expect(sumUniformTail(11, [5, 5], [5, 5])).toBe(0);
    expect(sumUniformTail(10, [0, 10], [0, 10])).toBeCloseTo(0.5, 12);
    expect(sumUniformTail(5, [0, 10], [0, 10])).toBeCloseTo(0.875, 12);
    expect(sumUniformTail(15, [0, 10], [0, 10])).toBeCloseTo(0.125, 12);
    expect(sumUniformTail(5, [3, 3], [0, 10])).toBeCloseTo(0.8, 12);
    expect(sumUniformTail(-1, [0, 10], [0, 10])).toBe(1);
    expect(sumUniformTail(21, [0, 10], [0, 10])).toBe(0);
    // unequal widths, hp in the flat middle: (2x - lo) / (2 hi) with lo 4, hi 10, x 7 -> cdf 0.5
    expect(sumUniformTail(7, [0, 4], [0, 10])).toBeCloseTo(0.5, 12);
  });

  it('protect success is 1, 1/3, 1/9', () => {
    expect([0, 1, 2].map(protectSuccess)).toEqual([1, 1 / 3, 1 / 9]);
  });

  it('hitInterval keeps the mean at the midpoint', () => {
    const [lo, hi] = hitInterval({meanPct: 40, minPct: 30, maxPct: 60, koProb: 0, warnings: []});
    expect((lo + hi) / 2).toBeCloseTo(40, 12);
  });

  it('grounded: Flying types are not, a Ground type is', () => {
    const s = scenario({opp: OPP});
    expect(isGrounded(s, {side: 'me', idx: 1})).toBe(0);
    // Closed sheets: Levitate is Garchomp's Mega ability, so it counts only for a Garchomp that moves (Mega Evolves) this turn.
    const balloon = itemProbs(s, 0)['Air Balloon'] ?? 0;
    expect(isGrounded(s, {side: 'opp', idx: 0})).toBeCloseTo(1 - balloon, 9);
    const g = isGrounded(s, {side: 'opp', idx: 0}, 1);
    expect(g).toBeLessThan(1);
    expect(g).toBeCloseTo(1 - (abilityProbs(s, 0)['Levitate'] ?? 0) - balloon, 9);
    expect(isGrounded(s, {side: 'me', idx: 2})).toBe(1);
  });

  it('cov:trick-room Trick Room flips a pair with no tie and no priority', () => {
    const s = scenario({opp: OPP});
    const f = toFieldState(s);
    const ctx = orderCtx(s, TURN_CONFIG, f);
    const plain = beforeProb(ctx, 0, 2);
    const tr = beforeProb(ctx, 0, 2, undefined, undefined, undefined, {...f, trickRoom: true});
    expect(plain).toBeGreaterThan(0.99);
    expect(tr).toBeCloseTo(1 - plain, 9);
    expect(ctx.cache.size).toBe(2);
    beforeProb(ctx, 0, 2);
    expect(ctx.cache.size).toBe(2);
  });
});
