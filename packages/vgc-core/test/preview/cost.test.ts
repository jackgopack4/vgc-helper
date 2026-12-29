import {describe, expect, it} from 'vitest';
import {calcStats, clearCalcCache, outspeedProb, rankOptions, resetCalcStats, selectPreview} from '../../src';
import {buildPreviewState} from '../../src/preview/input';
import {mySets, OPP6} from './helpers';

const input = {me: mySets, opp: OPP6};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('cost', () => {
  it('C-1 cold call stays under the compute gate (time is logged only)', () => {
    const times: number[] = [];
    let computed = 0;
    for (let k = 0; k < 5; k++) {
      clearCalcCache();
      const t = performance.now();
      const r = selectPreview(input);
      times.push(performance.now() - t);
      computed = r.calcs.computed;
      expect(r.calcs.computed).toBeLessThanOrEqual(3600);
    }
    const warm = performance.now();
    selectPreview(input);
    const warmMs = performance.now() - warm;
    // outspeedProb share: time the 108 speed queries alone
    const ps = buildPreviewState(input);
    const sp = performance.now();
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (const field of [undefined, {trickRoom: true}, {sides: {me: {tailwind: true}}}]) outspeedProb(ps.state, j, {side: 'me', idx: i}, {field});
    const speedMs = performance.now() - sp;
    console.log(`preview cold median ${median(times).toFixed(0)} ms, max ${Math.max(...times).toFixed(0)} ms, warm ${warmMs.toFixed(0)} ms, computed ${computed}, outspeedProb x108 ${speedMs.toFixed(0)} ms, K=${ps.config.candidateCap}`);
  });
  it('C-2 a second call computes nothing and returns the same options', () => {
    clearCalcCache();
    const a = selectPreview(input);
    const b = selectPreview(input);
    expect(b.calcs.computed).toBe(0);
    expect(b.options).toEqual(a.options);
  });
  it('C-3 re-ranking with another config makes no calc call', () => {
    const r = selectPreview(input);
    resetCalcStats();
    rankOptions(r.matrix, {weights: {coverage: 2, speed: 0}}, 5);
    expect(calcStats()).toEqual({calls: 0, hits: 0, computed: 0});
  });
  it('the device profile does less work than cli', () => {
    clearCalcCache();
    const dev = selectPreview(input, {profile: 'device'}).calcs.computed;
    clearCalcCache();
    const cli = selectPreview(input).calcs.computed;
    expect(dev).toBeLessThan(cli);
  });
});
