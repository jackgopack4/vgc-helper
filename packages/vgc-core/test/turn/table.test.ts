import {describe, expect, it} from 'vitest';
import {calcStats, expectedDamage, resetCalcStats} from '../../src';
import {TURN_CONFIG} from '../../src/turn/config';
import {DamageTable} from '../../src/turn/table';
import {scenario} from './helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const cfg = TURN_CONFIG;

describe('DamageTable (M7 step 5)', () => {
  it('opponent entries equal direct expectedDamage calls', () => {
    const s = scenario({opp: OPP});
    const t = new DamageTable(s, cfg);
    const got = t.opp(0, 'Earthquake', 2, {targets: 2});
    const want = expectedDamage(s, {side: 'opp', idx: 0}, 'Earthquake', {side: 'me', idx: 2}, {targets: 2, forms: cfg.view});
    expect(got).toEqual(want);
    expect(got.meanPct).toBeGreaterThan(0);
  });

  it('my entries equal direct calls, and a Mega twin differs from base', () => {
    const s = scenario({opp: OPP});
    const t = new DamageTable(s, cfg);
    expect(t.mine(1, 'Heat Wave', 0, {targets: 2})).toEqual(expectedDamage(s, {side: 'me', idx: 1}, 'Heat Wave', {side: 'opp', idx: 0}, {targets: 2, forms: cfg.view}));
    expect(t.mine(1, 'Heat Wave', 0, {targets: 2, mega: true}).meanPct).toBeGreaterThan(t.mine(1, 'Heat Wave', 0, {targets: 2}).meanPct);
  });

  it('a second lookup adds no calc calls and no entries', () => {
    const s = scenario({opp: OPP});
    const t = new DamageTable(s, cfg);
    t.opp(0, 'Earthquake', 2); t.mine(1, 'Heat Wave', 0);
    const calls = calcStats().calls, n = t.entries;
    t.opp(0, 'Earthquake', 2); t.mine(1, 'Heat Wave', 0);
    expect(calcStats().calls).toBe(calls);
    expect(t.entries).toBe(n);
  });

  it('cov:helping-hand Helping Hand raises my damage', () => {
    const s = scenario({opp: OPP});
    const t = new DamageTable(s, cfg);
    expect(t.mine(1, 'Heat Wave', 0, {hh: true}).meanPct).toBeGreaterThan(t.mine(1, 'Heat Wave', 0).meanPct);
  });

  it('the unknown incoming mon is the mean over unseen species', () => {
    const s = scenario({opp: OPP});
    const t = new DamageTable(s, cfg);
    expect(t.unseen()).toEqual([2, 3]);
    const per = [2, 3].map(i => expectedDamage(s, {side: 'me', idx: 1}, 'Heat Wave', {side: 'opp', idx: i}, {targets: 1, forms: cfg.view}));
    const u = t.mine(1, 'Heat Wave', 'unknown');
    expect(u.meanPct).toBeCloseTo((per[0].meanPct + per[1].meanPct) / 2, 9);
    expect(u.koProb).toBeCloseTo((per[0].koProb + per[1].koProb) / 2, 9);
  });

  it('an ally hit uses both known sets', () => {
    const s = scenario({opp: OPP});
    resetCalcStats();
    const t = new DamageTable(s, cfg);
    const d = t.ally(2, 'Earthquake', 1);
    expect(d.meanPct).toBeGreaterThanOrEqual(0);
    expect(t.ally(2, 'Earthquake', 1)).toBe(d);
  });
});
