import {describe, expect, it} from 'vitest';
import {TURN_CONFIG, withTurnConfig} from '../../src/turn/config';
import {effectiveLevels, levelLikelihood, obsMatches, updatePosterior} from '../../src/turn/levels';
import type {OppJointProb} from '../../src/turn/types';

const cfg = TURN_CONFIG;
const jp = (a: string, b: string, p: number): OppJointProb => ({
  joint: {key: `${a}|${b}`, actions: [{kind: 'move', slot: 0, idx: 0, move: a, target: {kind: 'foe', slot: 0}}, {kind: 'move', slot: 1, idx: 1, move: b, target: {kind: 'foe', slot: 0}}]},
  p,
});

describe('levels (M7 step 9)', () => {
  it('effectiveLevels zeroes advanced and renormalizes 0.4/0.4/0.2 to 0.5/0.5/0', () => {
    expect(effectiveLevels({beginner: 0.4, intermediate: 0.4, advanced: 0.2}, cfg)).toEqual({beginner: 0.5, intermediate: 0.5, advanced: 0});
  });

  it('an empty observation has likelihood 1 and does not move the posterior', () => {
    const full = [jp('A', 'B', 0.6), jp('A', 'C', 0.4)];
    expect(levelLikelihood(full, [undefined, undefined])).toBeCloseTo(1, 12);
    const p = updatePosterior({beginner: 0.3, intermediate: 0.7, advanced: 0}, {}, 1, cfg);
    expect(p.beginner).toBeCloseTo(0.3, 9);
  });

  it('likelihood sums the joints that agree with the observed slots', () => {
    const full = [jp('A', 'B', 0.5), jp('A', 'C', 0.3), jp('D', 'B', 0.2)];
    const obs = {kind: 'move' as const, move: 'A'};
    expect(levelLikelihood(full, [obs, undefined])).toBeCloseTo(0.8, 12);
    expect(levelLikelihood(full, [obs, {kind: 'move', move: 'B'}])).toBeCloseTo(0.5, 12);
  });

  it('a spread move matches by name, also when the log names the one target it hit', () => {
    for (const kind of ['spreadFoes', 'spreadAll'] as const) {
      const spread = {kind: 'move' as const, slot: 0 as const, idx: 0, move: 'Rock Slide', target: {kind}};
      expect(obsMatches(spread, {kind: 'move', move: 'Rock Slide', target: {kind: 'foe', slot: 1}})).toBe(true);
      expect(obsMatches(spread, {kind: 'move', move: 'Rock Slide', target: {kind: 'ally'}})).toBe(true);
      expect(obsMatches(spread, {kind: 'move', move: 'Heat Wave', target: {kind: 'foe', slot: 1}})).toBe(false);
    }
    const single = {kind: 'move' as const, slot: 0 as const, idx: 0, move: 'Dragon Claw', target: {kind: 'foe' as const, slot: 0 as const}};
    expect(obsMatches(single, {kind: 'move', move: 'Dragon Claw', target: {kind: 'foe', slot: 1}})).toBe(false);
    expect(obsMatches(single, {kind: 'move', move: 'Dragon Claw', target: {kind: 'ally'}})).toBe(false);
  });

  it('the floors hold and the sum is 1', () => {
    let p = {beginner: 0.5, intermediate: 0.5, advanced: 0};
    for (let i = 0; i < 40; i++) p = updatePosterior(p, {beginner: 1, intermediate: 0}, 1, cfg);
    expect(p.beginner + p.intermediate + p.advanced).toBeCloseTo(1, 9);
    expect(p.intermediate).toBeGreaterThanOrEqual(cfg.posterior.levelFloor - 1e-12);
    expect(p.advanced).toBe(0);
  });

  it('confidence 0 changes nothing', () => {
    const p0 = {beginner: 0.3, intermediate: 0.7, advanced: 0};
    const p = updatePosterior(p0, {beginner: 1, intermediate: 0.01}, 0, cfg);
    expect(p.beginner).toBeCloseTo(0.3, 9);
    expect(p.intermediate).toBeCloseTo(0.7, 9);
  });

  it('fixed mode config carries a one-hot level', () => {
    const c = withTurnConfig({mode: {kind: 'fixed', level: 'beginner'}}).config;
    expect(c.mode).toEqual({kind: 'fixed', level: 'beginner'});
  });
});
