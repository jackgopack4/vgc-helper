import {describe, expect, it} from 'vitest';
import {contributionsOf, PREVIEW_CONFIG, scoreOf, termsOf, withPreviewConfig} from '../../src';
import {coverage, exposure, megaClash, speed, synergy, withBase} from '../../src/preview/terms';
import type {BaseRows} from '../../src';
import {handcheck, mkMatrix} from './helpers';

const cfg = PREVIEW_CONFIG;
const B4 = [0, 1, 2, 3];
const uniform = (n: number) => Array(n).fill(1 / n);
const grid = (n: number, m: number, v: number) => Array.from({length: n}, () => Array(m).fill(v));

describe('terms', () => {
  it('T-1 coverage on the handcheck matrix', () => {
    const m = handcheck();
    expect(coverage(m, B4, [0, 1], cfg)).toBeCloseTo(1.0, 9);
    expect(coverage(m, B4, [2, 3], cfg)).toBeCloseTo(0.75, 9);
    expect(coverage(m, B4, [0, 2], cfg)).toBeCloseTo(0.875, 9);
  });
  it('T-2 exposure matches the formula; no discount without first strikes or KOs', () => {
    const m = handcheck();
    const expoA = 0.5 * (0.5 * (1 - 0.7 * 0.5 * 1)) + 0; // 0.1625, as in the plan
    const expoB = 0.5 * 0.5 * (1 - 0.7 * 0.5 * 1);
    const expoC = 0.5 * 0.25 * (1 - 0.7 * 0.5 * 0.5) * 2;
    const expoD = 0.5 * 0.25 * (1 - 0.7 * 0.5 * 0.25) * 2;
    expect(expoA).toBeCloseTo(0.1625, 9);
    const mean = (1 * expoA + 1 * expoB + 0.5 * expoC + 0.5 * expoD) / 3;
    const expected = (1 - 0.35) * mean + 0.35 * Math.max(expoA, expoB);
    expect(exposure(m, B4, [0, 1], cfg)).toBeCloseTo(expected, 9);
    const z = mkMatrix({oppWeight: [0.5, 0.5], dealt: grid(4, 2, 0), taken: [[0.5, 0], [0, 0.5], [0.25, 0.25], [0.25, 0.25]], first: 0});
    // discount is 0, so expo_ij = taken_ij
    expect(exposure(z, B4, [0, 1], {...cfg, exposure: {...cfg.exposure, maxShare: 0}})).toBeCloseTo((0.25 + 0.25 + 0.5 * 0.25 + 0.5 * 0.25) / 3, 9);
  });
  it('T-3 maxShare 0 is the weighted mean; 1 is the worst lead', () => {
    const m = mkMatrix({oppWeight: [1, 0], dealt: grid(4, 2, 0), taken: [[0.8, 0], [0.2, 0], [0.4, 0], [0.4, 0]], first: 0});
    const e0 = exposure(m, B4, [0, 1], {...cfg, exposure: {...cfg.exposure, maxShare: 0}});
    expect(e0).toBeCloseTo((0.8 + 0.2 + 0.5 * 0.4 + 0.5 * 0.4) / 3, 9);
    expect(exposure(m, B4, [0, 1], {...cfg, exposure: {...cfg.exposure, maxShare: 1}})).toBeCloseTo(0.8, 9);
  });
  it('T-4 speed edge: first 1 everywhere gives 1, first 0 gives 0', () => {
    const base = {oppWeight: uniform(2), dealt: grid(4, 2, 0), taken: grid(4, 2, 0)};
    const c = {...cfg, speed: {...cfg.speed, edgeShare: 1}};
    expect(speed(mkMatrix({...base, first: 1}), B4, [0, 1], c)).toBeCloseTo(1, 9);
    expect(speed(mkMatrix({...base, first: 0}), B4, [0, 1], c)).toBeCloseTo(0, 9);
  });
  it('T-5 Tailwind credit: lead setter 0.5, back setter halved', () => {
    const c = {...cfg, speed: {...cfg.speed, edgeShare: 0}};
    const mk = (setter: number) => mkMatrix({
      oppWeight: uniform(2), dealt: grid(4, 2, 0), taken: grid(4, 2, 0), first: 0.5, firstTW: 0.75,
      roles: Array.from({length: 4}, (_, i) => ({tailwind: i === setter})),
    });
    expect(speed(mk(0), B4, [0, 1], c)).toBeCloseTo(0.5, 9);
    expect(speed(mk(2), B4, [0, 1], c)).toBeCloseTo(0.25, 9);
  });
  it('T-6 Trick Room credit is never negative; Tailwind and Trick Room take the larger', () => {
    const c = {...cfg, speed: {...cfg.speed, edgeShare: 0}};
    const roles = [{trickRoom: true}, {tailwind: true}, {}, {}];
    const fastTeam = mkMatrix({oppWeight: uniform(2), dealt: grid(4, 2, 0), taken: grid(4, 2, 0), first: 0.5, firstTR: 0.2, roles: [{trickRoom: true}, {}, {}, {}]});
    expect(speed(fastTeam, B4, [0, 1], c)).toBe(0);
    const both = mkMatrix({oppWeight: uniform(2), dealt: grid(4, 2, 0), taken: grid(4, 2, 0), first: 0.5, firstTW: 0.75, firstTR: 0.65, roles});
    // tw: setter 1 in lead, gain 0.25 -> 0.5. tr: setter 0 in lead, gain 0.15 -> 0.3. Larger, not the sum.
    expect(speed(both, B4, [0, 1], c)).toBeCloseTo(0.5, 9);
  });
  it('speed-drop moves add a capped credit', () => {
    const c = {...cfg, speed: {...cfg.speed, edgeShare: 0}};
    const m = mkMatrix({oppWeight: uniform(2), dealt: grid(4, 2, 0), taken: grid(4, 2, 0), roles: [{speedDrops: 1}, {speedDrops: 2}, {speedDrops: 1}, {}]});
    expect(speed(m, B4, [0, 1], c)).toBeCloseTo(0.3, 9); // min(0.3, 0.15 * 3)
  });
  it('T-7 synergy', () => {
    const dealtRow = (v: number) => [v, v];
    const mk = (roles: object[], extra: object = {}) => mkMatrix({
      oppWeight: [0.5, 0.5], dealt: [dealtRow(0.6), dealtRow(0.6), dealtRow(0), dealtRow(0)], taken: grid(4, 2, 0), roles, ...extra,
    });
    const L = [0, 1];
    const w = (x: number) => x; // readability
    expect(synergy(mk([{fakeOut: true}, {}]), B4, L, cfg)).toBeCloseTo(w(cfg.synergy.fakeOut * 0.3), 9);
    expect(synergy(mk([{fakeOut: true}, {trickRoom: true}]), B4, L, cfg)).toBeCloseTo(cfg.synergy.fakeOut * (0.5 * 0.6 + 0.5), 9);
    expect(synergy(mk([{redirect: true}, {}]), B4, L, cfg)).toBeCloseTo(cfg.synergy.redirect * 0.3, 9);
    const eq = (partner: object, immune: string[], best: string | undefined, expectSp: number) => {
      const m = mk([{spreadAll: ['Earthquake']}, partner], {immuneTo: [[], immune, [], []], dealtBest: [[best, best], [undefined, undefined], [undefined, undefined], [undefined, undefined]]});
      expect(synergy(m, B4, L, cfg)).toBeCloseTo(cfg.synergy.spread * expectSp, 9);
    };
    eq({}, ['Ground'], 'Earthquake', 0.5);
    eq({protect: true}, [], 'Earthquake', 0.25);
    eq({}, [], 'Earthquake', -0.5);
    // T-8: an Earthquake that is not any cell's best move costs nothing
    eq({}, [], 'Rock Slide', 0);
  });
  it('spread foes moves earn +1 per lead (cap through the clamp)', () => {
    const m = mkMatrix({oppWeight: [1], dealt: grid(4, 1, 0), taken: grid(4, 1, 0), roles: [{spreadFoes: ['Heat Wave']}, {spreadFoes: ['Rock Slide']}, {}, {}]});
    expect(synergy(m, B4, [0, 1], cfg)).toBeCloseTo(cfg.synergy.spread * 1, 9);
  });
  it('T-9 megaClash counts holders past the first', () => {
    const mk = (n: number) => mkMatrix({oppWeight: [1], dealt: grid(4, 1, 0), taken: grid(4, 1, 0), roles: Array.from({length: 4}, (_, i) => ({megaHolder: i < n}))});
    expect([0, 1, 2, 3].map(n => megaClash(mk(n), B4))).toEqual([0, 0, 1, 2]);
  });
});

describe('base rows (M7 step 1c)', () => {
  const baseRow = (v: number): BaseRows => ({
    dealt: [{meanPct: v * 100, koProb: v, pressure: v, moves: [], spread: false}],
    taken: [{meanPct: 50, koProb: 0.5, pressure: 0.5, moves: []}],
    speed: [{first: 0.5, firstTW: 0.5, firstTR: 0.5}], immuneTo: ['Ground'],
  });
  const mk = (base?: Record<number, BaseRows>) => mkMatrix({
    oppWeight: [1], dealt: grid(4, 1, 0.8), taken: grid(4, 1, 0.1), roles: Array.from({length: 4}, (_, i) => ({megaHolder: i < 2})), base,
  });
  it('withBase swaps only the named rows, copies references and leaves the input alone', () => {
    const m = mk({0: baseRow(0.1), 1: baseRow(0.2)});
    const v = withBase(m, [1]);
    expect(v.dealt[1]).toBe(m.base![1].dealt);
    expect(v.dealt[0]).toBe(m.dealt[0]);
    expect(v.immuneTo[1]).toEqual(['Ground']);
    expect(m.dealt[1][0].pressure).toBe(0.8);
    expect(withBase(m, [])).toBe(m);
    const plain = mk();
    expect(withBase(plain, [1])).toBe(plain); // no base rows: nothing to swap
  });
  it('megaClash is 0 when base rows cover every holder in B, and unchanged otherwise', () => {
    expect(megaClash(mk(), B4)).toBe(1);
    expect(megaClash(mk({0: baseRow(0.1), 1: baseRow(0.2)}), B4)).toBe(0);
    expect(megaClash(mk({0: baseRow(0.1)}), B4)).toBe(1);
  });
  it('a lower base row lowers coverage in the view', () => {
    const m = mk({0: baseRow(0.1), 1: baseRow(0.2)});
    expect(coverage(withBase(m, [0]), B4, [0, 1], cfg)).toBeLessThanOrEqual(coverage(m, B4, [0, 1], cfg));
  });
});

describe('score assembly', () => {
  it('signs and weights apply to the raw terms', () => {
    const m = handcheck();
    const t = termsOf(m, B4, [0, 1], cfg);
    const c = contributionsOf(t, cfg);
    expect(c.exposure).toBeCloseTo(-cfg.weights.exposure * t.exposure, 9);
    expect(c.coverage).toBeCloseTo(cfg.weights.coverage * t.coverage, 9);
    expect(scoreOf(c)).toBeCloseTo(c.coverage + c.exposure + c.speed + c.synergy + c.megaClash, 9);
    expect(withPreviewConfig({weights: {exposure: 0}}).config.weights.exposure).toBe(0);
  });
});
