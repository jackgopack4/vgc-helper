import {describe, it, expect} from 'vitest';
import {buildMonInference, INFER_CONFIG, softUpdate, conflictUpdate, invariantProblems, type MonInference} from '../../src';

/** Fixed-seed PRNG so the property tests are repeatable. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const base = (sp = 'Incineroar') => buildMonInference(sp, undefined, INFER_CONFIG).mon;

describe('softUpdate', () => {
  it('multiplies by L^c and renormalizes', () => {
    const m = base();
    const L = m.candidates.map((_, i) => (i === 0 ? 1 : 0.5));
    const r = softUpdate(m, L, 1, INFER_CONFIG);
    expect(r.applied).toBe(true);
    expect(invariantProblems(r.mon)).toEqual([]);
    expect(r.mon.candidates[0].w).toBeGreaterThan(m.candidates[0].w);
  });
  it('tempering: confidence 0.5 moves less than confidence 1', () => {
    const m = base();
    const L = m.candidates.map((_, i) => (i === 0 ? 1 : 0.1));
    const a = softUpdate(m, L, 1, INFER_CONFIG).mon.candidates[0].w;
    const b = softUpdate(m, L, 0.5, INFER_CONFIG).mon.candidates[0].w;
    expect(b).toBeGreaterThan(m.candidates[0].w);
    expect(b).toBeLessThan(a);
  });
  it('confidence 0 changes nothing', () => {
    const m = base();
    expect(softUpdate(m, m.candidates.map(() => 0.1), 0, INFER_CONFIG).mon).toBe(m);
  });
  it('the floor keeps every candidate alive after a zero likelihood', () => {
    const m = base();
    const L = m.candidates.map((_, i) => (i === 0 ? 1 : 0));
    const r = softUpdate(m, L, 1, INFER_CONFIG);
    expect(r.applied).toBe(true);
    for (const c of r.mon.candidates) expect(c.w).toBeGreaterThan(0);
    expect(invariantProblems(r.mon)).toEqual([]);
  });
  it('refuses an update that contradicts every candidate and flags it', () => {
    const m = base();
    const r = softUpdate(m, m.candidates.map(() => 0.02), 1, INFER_CONFIG, 3);
    expect(r.applied).toBe(false);
    expect(r.mon.candidates).toEqual(m.candidates);
    expect(r.mon.flags).toContain('EvidenceContradictsAll');
    expect(r.warnings[0]).toMatchObject({code: 'InferenceContradiction', index: 3});
    const z = softUpdate(m, m.candidates.map(() => 0), 1, INFER_CONFIG);
    expect(z.applied).toBe(false);
  });
  it('low-confidence evidence does not trip the contradiction test', () => {
    const m = base();
    expect(softUpdate(m, m.candidates.map(() => 0.02), 0.3, INFER_CONFIG).applied).toBe(true);
  });
});

describe('conflictUpdate', () => {
  it('removes conflicting candidates at high confidence, without a floor', () => {
    const m = base();
    const conflicts = m.candidates.map(c => c.item !== 'Sitrus Berry');
    const r = conflictUpdate(m, conflicts, 1, INFER_CONFIG);
    expect(r.mon.candidates.every(c => c.item === 'Sitrus Berry')).toBe(true);
    expect(invariantProblems(r.mon)).toEqual([]);
  });
  it('only down-weights below hardConfidence', () => {
    const m = base();
    const conflicts = m.candidates.map(c => c.item !== 'Sitrus Berry');
    const r = conflictUpdate(m, conflicts, 0.5, INFER_CONFIG);
    expect(r.mon.candidates).toHaveLength(m.candidates.length);
    const before = m.candidates.filter(c => c.item === 'Sitrus Berry').reduce((a, c) => a + c.w, 0);
    const after = r.mon.candidates.filter(c => c.item === 'Sitrus Berry').reduce((a, c) => a + c.w, 0);
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(1);
  });
  it('reports allRemoved and leaves the mon unchanged when every candidate conflicts', () => {
    const m = base();
    const r = conflictUpdate(m, m.candidates.map(() => true), 1, INFER_CONFIG);
    expect(r.allRemoved).toBe(true);
    expect(r.mon).toBe(m);
  });
});

describe('invariant under random updates (fixed seeds)', () => {
  for (const sp of ['Incineroar', 'Charizard', 'Cobalion']) {
    it(`${sp}: 40 seeds x 30 updates keep >=1 candidate, finite weights, sum 1`, () => {
      for (let seed = 1; seed <= 40; seed++) {
        const r = rng(seed);
        let m: MonInference = base(sp);
        for (let step = 0; step < 30; step++) {
          const kind = r();
          const c = r() < 0.2 ? 0 : r();
          if (kind < 0.6) {
            const L = m.candidates.map(() => (r() < 0.3 ? 0 : r() < 0.2 ? 1 : r()));
            m = softUpdate(m, L, c, INFER_CONFIG).mon;
          } else if (kind < 0.9) {
            const res = conflictUpdate(m, m.candidates.map(() => r() < 0.5), c < 0.5 ? c : 0.95, INFER_CONFIG);
            if (!res.allRemoved) m = res.mon;
          } else {
            m = softUpdate(m, m.candidates.map(() => 0.01), 1, INFER_CONFIG).mon;
          }
          expect(invariantProblems(m), `${sp} seed ${seed} step ${step}`).toEqual([]);
        }
      }
    });
  }
});
