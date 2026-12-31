import {describe, expect, it} from 'vitest';
import {TURN_CONFIG} from '../../../packages/vgc-core/src';
import {mixture, priorForRatio, type LevelTurn} from '../levels';

const EVEN = {beginner: 0.4, intermediate: 0.4, advanced: 0.2};

const turn = (beginner: number, intermediate: number, n: number, closed = true): LevelTurn => ({
  replay: 'a', side: 'p1', turn: n, winner: true, split: 'fit', conf: 1, closed,
  scores: {beginner: {logLikelihood: Math.log(beginner), top1: false}, intermediate: {logLikelihood: Math.log(intermediate), top1: false}},
});

describe('S7 level mixture', () => {
  it('splits the implemented prior by the ratio and keeps advanced as stored', () => {
    const p = priorForRatio(0.25, TURN_CONFIG.prior);
    expect(p.beginner).toBeCloseTo(0.16, 12);
    expect(p.intermediate).toBeCloseTo(0.64, 12);
    expect(p.advanced).toBe(TURN_CONFIG.prior.advanced);
  });

  it('predicts each turn with the posterior from the turns before it', () => {
    const {turns, final} = mixture([turn(0.1, 0.3, 1), turn(0.1, 0.3, 2)], EVEN);
    expect(turns[0].logLikelihood).toBeCloseTo(Math.log(0.2), 12);
    expect(turns[1].logLikelihood).toBeCloseTo(Math.log(0.25 * 0.1 + 0.75 * 0.3), 12);
    expect(final[0].intermediate).toBeCloseTo(0.9, 12);
  });

  it('does not update from a turn that never closed', () => {
    const {final} = mixture([turn(0.1, 0.3, 1, false)], EVEN);
    expect(final[0].intermediate).toBeCloseTo(0.5, 12);
  });
});
