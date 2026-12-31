import {describe, expect, it} from 'vitest';
import {TURN_CONFIG} from '../../../packages/vgc-core/src';
import {bestTau, bootstrapMean, llDifference, logSumExp, rankOfTurn, turnLogLikelihood, type FitTurn} from '../lib';
import {GROUP1_START, coordinateDescent, valueOfPoint} from '../search';

const turn = (ev: number[], hit: boolean[], replay = 'a', n = 1): FitTurn =>
  ({replay, side: 'p1', turn: n, winner: true, split: 'fit', full: true, keys: ev.map((_, i) => `k${i}`), hit, ev});

describe('S7 fit scoring', () => {
  it('sums the probability of every joint that agrees', () => {
    expect(turnLogLikelihood({ev: [0, 0, 0, 0], hit: [true, true, false, false]}, 10)).toBeCloseTo(Math.log(0.5), 12);
    expect(turnLogLikelihood({ev: [10, 0], hit: [false, true]}, 10)).toBeCloseTo(-Math.log(1 + Math.E), 12);
    expect(logSumExp([1000, 1000])).toBeCloseTo(1000 + Math.log(2), 9);
  });

  it('ranks by EV, then by key as advise does', () => {
    expect(rankOfTurn(turn([1, 3, 2], [false, false, true]))).toBe(2);
    expect(rankOfTurn(turn([1, 1], [false, true]))).toBe(2);
  });

  it('picks a low temperature when the engine is right and a high one when it is wrong', () => {
    expect(bestTau([turn([50, 0], [true, false])]).tau).toBeCloseTo(2, 9);
    expect(bestTau([turn([50, 0], [false, true])]).tau).toBeCloseTo(200, 9);
  });

  it('resamples whole replays and pairs a change turn by turn', () => {
    const d = bootstrapMean([{replay: 'a', value: 1}, {replay: 'a', value: 1}, {replay: 'b', value: 1}]);
    expect(d).toEqual({mean: 1, lo: 1, hi: 1});
    const before = [turn([0, 0], [true, false])];
    expect(llDifference(before, 10, before, 10).mean).toBe(0);
    expect(llDifference([turn([10, 0], [true, false])], 10, before, 10).mean).toBeGreaterThan(0);
  });
});

describe('S7 coordinate descent', () => {
  it('finds the best grid point and keeps a parameter that changes nothing', () => {
    const r = coordinateDescent({x: 1, y: 1, z: 7}, {x: [1, 2, 3], y: [1, 2], z: [0, 7, 9]}, p => -((p.x - 3) ** 2) - (p.y - 2) ** 2);
    expect(r.point).toEqual({x: 3, y: 2, z: 7});
    expect(r.value).toBeCloseTo(0, 12);
  });

  it('gives the default weights at the start point', () => {
    const v = valueOfPoint(GROUP1_START, TURN_CONFIG.value);
    expect(v).toEqual({ko: 40, stage: TURN_CONFIG.value.stage, tailwind: 12, trickRoom: 15, status: 1});
  });
});
