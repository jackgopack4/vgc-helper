import {describe, expect, it} from 'vitest';
import {compareOptions, PREVIEW_CONFIG, rankOptions, type PreviewMatrix, type PreviewOption} from '../../src';
import {rankWith, scoreAllOptions} from '../../src/preview/rank';
import {handcheck, mkMatrix} from './helpers';

const cfg = PREVIEW_CONFIG;
const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
/** n mons vs 3 opponents with fixed pseudo-random pressures (deterministic, no Math.random). */
function varied(n: number): PreviewMatrix {
  const v = (i: number, j: number, k: number) => ((i * 7 + j * 13 + k * 31) % 17) / 17;
  return mkMatrix({
    oppWeight: [0.5, 0.3, 0.2],
    dealt: Array.from({length: n}, (_, i) => [0, 1, 2].map(j => v(i, j, 1))),
    taken: Array.from({length: n}, (_, i) => [0, 1, 2].map(j => v(i, j, 2))),
    first: Array.from({length: n}, (_, i) => [0, 1, 2].map(j => v(i, j, 3))),
    roles: Array.from({length: n}, (_, i) => ({tailwind: i === 1, fakeOut: i === 2})),
  });
}
const identical = (n: number) => mkMatrix({oppWeight: [1], dealt: Array.from({length: n}, () => [0.5]), taken: Array.from({length: n}, () => [0.5])});

describe('rankOptions', () => {
  it('R-1 counts 90, 30 and 6 options', () => {
    expect(rankWith(varied(6), cfg).scored).toBe(90);
    expect(rankWith(varied(5), cfg).scored).toBe(30);
    expect(rankWith(varied(4), cfg).scored).toBe(6);
    expect(rankWith(varied(3), cfg)).toEqual({options: [], scored: 0});
  });
  it('R-2 back2 is bring4 minus lead2, all ascending', () => {
    for (const o of scoreAllOptions(varied(6), cfg)) {
      expect(o.bring4).toEqual([...o.bring4].sort((a, b) => a - b));
      expect(o.lead2[0]).toBeLessThan(o.lead2[1]);
      expect(o.back2[0]).toBeLessThan(o.back2[1]);
      expect([...o.lead2, ...o.back2].sort((a, b) => a - b)).toEqual(o.bring4);
    }
  });
  it('R-3 tie-breaks: exposure asc, coverage desc, then lexicographic', () => {
    const mk = (over: Partial<PreviewOption> & {exposure?: number; coverage?: number}): PreviewOption => ({
      bring4: [0, 1, 2, 3], lead2: [0, 1], back2: [2, 3], score: 1, reason: '',
      terms: {coverage: over.coverage ?? 0.5, exposure: over.exposure ?? 0.5, speed: 0, synergy: 0, megaClash: 0},
      contributions: {coverage: 0, exposure: 0, speed: 0, synergy: 0, megaClash: 0}, ...over,
    });
    expect(compareOptions(mk({exposure: 0.2}), mk({exposure: 0.4}))).toBeLessThan(0);
    expect(compareOptions(mk({coverage: 0.9}), mk({coverage: 0.7}))).toBeLessThan(0);
    expect(compareOptions(mk({bring4: [0, 1, 2, 3]}), mk({bring4: [0, 1, 2, 4]}))).toBeLessThan(0);
    expect(compareOptions(mk({lead2: [0, 1]}), mk({lead2: [0, 2]}))).toBeLessThan(0);
    expect(compareOptions(mk({score: 1 + 1e-12}), mk({score: 1}))).toBe(0);
    // all mons identical: every score ties, so the first option is the lexicographically smallest
    const top = scoreAllOptions(identical(6), cfg)[0];
    expect(top.bring4).toEqual([0, 1, 2, 3]);
    expect(top.lead2).toEqual([0, 1]);
  });
  it('R-4 diversity: at most maxPerBring4 per four-set', () => {
    const m = identical(5);
    const top = rankOptions(m, undefined, 3);
    expect(top.map(o => o.bring4.join(''))).toEqual(['0123', '0123', '0124']);
    const plain = rankOptions(m, {maxPerBring4: 99}, 3);
    expect(plain.map(o => o.bring4.join(''))).toEqual(['0123', '0123', '0123']);
    // with fewer other four-sets than needed the list is filled from the skipped options
    expect(rankOptions(identical(4), undefined, 3)).toHaveLength(3);
  });
  it('R-5 weight overrides', () => {
    const m = varied(6);
    const only = (k: string) => ({weights: {coverage: 0, exposure: 0, speed: 0, synergy: 0, megaClash: 0, [k]: 1}});
    const cov = rankOptions(m, {...only('coverage'), maxPerBring4: 99}, 90).map(o => o.terms.coverage);
    for (let i = 1; i < cov.length; i++) expect(cov[i]).toBeLessThanOrEqual(cov[i - 1] + 1e-9);
    const exp = rankOptions(m, {...only('exposure'), maxPerBring4: 99}, 90).map(o => o.terms.exposure);
    for (let i = 1; i < exp.length; i++) expect(exp[i]).toBeGreaterThanOrEqual(exp[i - 1] - 1e-9);
    const w = cfg.weights;
    const x3 = {weights: {coverage: 3 * w.coverage, exposure: 3 * w.exposure, speed: 3 * w.speed, synergy: 3 * w.synergy, megaClash: 3 * w.megaClash}, maxPerBring4: 99};
    const a = rankOptions(m, {maxPerBring4: 99}, 90), b = rankOptions(m, x3, 90);
    expect(b.map(o => o.bring4.join('') + o.lead2.join(''))).toEqual(a.map(o => o.bring4.join('') + o.lead2.join('')));
    a.forEach((o, i) => expect(b[i].score).toBeCloseTo(3 * o.score, 9));
  });
  it('R-6 is deterministic and does not mutate the matrix', () => {
    const m = deepFreeze(varied(6));
    expect(rankOptions(m)).toEqual(rankOptions(m));
  });
  it('the handcheck matrix ranks lead {A,B} first', () => {
    const top = rankOptions(handcheck(), undefined, 6);
    expect(top[0].lead2).toEqual([0, 1]);
    expect(top[0].bring4).toEqual([0, 1, 2, 3]);
    expect(top[0].terms.coverage).toBeCloseTo(1, 9);
  });
});
