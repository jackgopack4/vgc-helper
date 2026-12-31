import {describe, expect, it} from 'vitest';
import {DEFAULTS, GRID, descend, earnsItsPlace, evaluate, render, type Grid, type Params} from '../switch';
import {loadFixtures} from '../lib';

describe('switch threat fit', () => {
  it('descends one key at a time to the best grid point, and keeps a value on a tie', () => {
    const target: Params = {switchRate: 0.12, switchThreat: 0.08, protectBase: 0.05, protectMax: DEFAULTS.protectMax, protectThreat: 0.1};
    const score = (p: Params) => -((p.switchRate - 0.12) ** 2 + (p.switchThreat - 0.08) ** 2 + (p.protectBase - 0.05) ** 2 + (p.protectThreat - 0.1) ** 2);
    expect(descend(DEFAULTS, GRID, ['switchRate', 'switchThreat', 'protectBase', 'protectMax', 'protectThreat'], score).params).toEqual(target);
    expect(descend(DEFAULTS, GRID, ['switchRate'], score).params).toEqual({...DEFAULTS, switchRate: 0.12});
  });

  it('keeps every rate in the grid above 0', () => {
    for (const k of ['switchRate', 'protectBase', 'protectMax'] as const) expect(Math.min(...GRID[k])).toBeGreaterThan(0);
  });

  it('wants the whole interval above 0', () => {
    expect(earnsItsPlace({mean: 0.02, lo: 0.001, hi: 0.04})).toBe(true);
    expect(earnsItsPlace({mean: 0.02, lo: 0, hi: 0.04})).toBe(false);
  });

  it('fits both variants over replays and reports them', () => {
    // A handful of the existing fixtures and a tiny grid: this checks the pipeline, not the numbers.
    const all = loadFixtures();
    const some = [...all.filter(f => f.split === 'fit').slice(0, 3), ...all.filter(f => f.split === 'held').slice(0, 2)];
    const tiny: Grid = {switchRate: [0.05, 0.12], switchThreat: [0, 0.1], protectBase: [0.08], protectMax: [0.6], protectThreat: [0.35]};
    const r = evaluate(some, tiny);
    expect(r.replays).toEqual({fit: 3, held: 2});
    expect(r.fits[1].params.switchThreat).toBe(0);
    const fitLL = (name: string) => r.ll.find(x => x.name === name && x.split === 'fit')!.ll;
    expect(fitLL('fit with term')).toBeGreaterThanOrEqual(fitLL('fit without term'));
    expect(fitLL('fit without term')).toBeGreaterThanOrEqual(fitLL('defaults'));
    // Every set of values scores the same turns.
    expect(new Set(r.ll.filter(x => x.split === 'held').map(x => x.turns)).size).toBe(1);
    expect(render(r, 'machine', 0)).toContain('its place');
  }, 60000);
});
