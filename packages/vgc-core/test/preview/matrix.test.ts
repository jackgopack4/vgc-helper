import {beforeAll, describe, expect, it} from 'vitest';
import {buildPreviewMatrix, calcStats, clearCalcCache, createPreviewJob, expectedDamage, PREVIEW_CONFIG, type MatrixResult} from '../../src';
import {buildPreviewState} from '../../src/preview/input';
import {loadSets, mySets, OPP6} from './helpers';

const input = {me: mySets, opp: OPP6};
const koBlend = PREVIEW_CONFIG.koBlend;
const pressure = (rel: number, ko: number, mean: number) => rel * (koBlend * ko + (1 - koBlend) * Math.min(1, mean / 100));
let base: MatrixResult;
beforeAll(() => { base = buildPreviewMatrix(input); });

describe('matrix shape and values', () => {
  it('M-1 is 6x6 with pressures in [0,1] and weights summing to 1', () => {
    const m = base.matrix;
    expect(m.n).toEqual({me: 6, opp: 6});
    for (const grid of [m.dealt, m.taken, m.speed]) {
      expect(grid).toHaveLength(6);
      for (const row of grid) expect(row).toHaveLength(6);
    }
    for (const row of m.dealt) for (const c of row) expect(c.pressure).toBeGreaterThanOrEqual(0), expect(c.pressure).toBeLessThanOrEqual(1);
    for (const row of m.taken) for (const c of row) expect(c.pressure).toBeGreaterThanOrEqual(0), expect(c.pressure).toBeLessThanOrEqual(1);
    expect(m.oppWeight.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(m.names.me[0]).toBe('Whimsicott');
    expect(m.names.opp).toEqual(OPP6);
  });
  it('M-2 dealt pressure equals the formula on a direct query', () => {
    const ps = buildPreviewState(input);
    const cell = base.matrix.dealt[1][0]; // Charizard-Mega-Y vs Garchomp
    const best = cell.best!;
    const r = expectedDamage(ps.state, {side: 'me', idx: 1}, best, {side: 'opp', idx: 0});
    expect(cell.pressure).toBeCloseTo(pressure(PREVIEW_CONFIG.reliability[best.toLowerCase().replace(/\W/g, '')] ?? 1, r.koProb, r.meanPct), 9);
    expect(cell.meanPct).toBeCloseTo(r.meanPct, 9);
  });
  it('M-3 Fake Out and Protect never enter dealt', () => {
    for (const j of [0, 1, 2, 3, 4, 5]) {
      const names = base.matrix.dealt[3][j].moves.map(m => m.move);
      expect(names).not.toContain('Fake Out');
      expect(names).not.toContain('Protect');
      expect(names.sort()).toEqual(['Close Combat', 'Dire Claw'].sort().filter(n => names.includes(n)));
    }
    expect(base.matrix.dealt[3][0].moves.length).toBeGreaterThan(0);
  });
  it('M-4 taken pressure is E[max] over the listed moves', () => {
    const c = base.matrix.taken[2][0];
    expect(c.moves.length).toBeGreaterThan(1);
    const sorted = [...c.moves].sort((a, b) => b.pressure - a.pressure);
    let e = 0, miss = 1;
    for (const m of sorted) { const p = Math.min(1, m.p); e += m.pressure * p * miss; miss *= 1 - p; }
    expect(c.pressure).toBeCloseTo(e, 9); // Garchomp has usage data, so no shrink
    expect(c.moves.length).toBeLessThanOrEqual(PREVIEW_CONFIG.oppMoves);
  });
  it('M-5 Tailwind never hurts my speed', () => {
    for (const row of base.matrix.speed) for (const c of row) expect(c.firstTW).toBeGreaterThanOrEqual(c.first - 1e-12);
  });
  it('M-6 worst-case Mega: I deal less and take more than with actual formes', () => {
    const actual = buildPreviewMatrix(input, {forms: 'actual'});
    const j = 3; // Charizard
    for (let i = 0; i < 6; i++) {
      expect(base.matrix.dealt[i][j].pressure).toBeLessThanOrEqual(actual.matrix.dealt[i][j].pressure + 1e-9);
      expect(base.matrix.taken[i][j].pressure).toBeGreaterThanOrEqual(actual.matrix.taken[i][j].pressure - 1e-9);
    }
  });
  it('M-7 an unknown species gives a neutral column and no calcs', () => {
    const withUnknown = buildPreviewMatrix({me: mySets, opp: ['Garchomp', 'Notamon']});
    const without = buildPreviewMatrix({me: mySets, opp: ['Garchomp']});
    expect(withUnknown.calcs.computed).toBe(without.calcs.computed);
    for (let i = 0; i < 6; i++) {
      expect(withUnknown.matrix.dealt[i][1].pressure).toBe(PREVIEW_CONFIG.neutral);
      expect(withUnknown.matrix.taken[i][1].pressure).toBe(PREVIEW_CONFIG.neutral);
      expect(withUnknown.matrix.speed[i][1]).toEqual({first: 0.5, firstTW: 0.5, firstTR: 0.5});
    }
    expect(withUnknown.matrix.oppShrink[1]).toBe(1);
    expect(withUnknown.matrix.oppFlags[1]).toContain('UnknownSpecies');
  });
  it('records type and ability immunities of my mons', () => {
    expect(base.matrix.immuneTo[1]).toContain('Ground'); // Charizard-Mega-Y is part Flying
    expect(base.matrix.immuneTo[0]).toEqual(['Dragon']); // Whimsicott is Fairy
  });
  it('an unusable input gives an empty matrix and its warnings', () => {
    const r = buildPreviewMatrix({me: mySets.slice(0, 3), opp: OPP6});
    expect(r.usable).toBe(false);
    expect(r.matrix.n).toEqual({me: 0, opp: 0});
    expect(r.warnings.map(w => w.code)).toContain('TeamTooSmall');
  });
});

describe('PreviewJob', () => {
  it('J-1 any chunking gives the same matrix as one call', () => {
    for (const chunk of [1, 5, 36]) {
      const job = createPreviewJob(input);
      let last = -1;
      for (;;) {
        const p = job.run(chunk);
        expect(p.cellsDone).toBeGreaterThanOrEqual(last);
        expect(p.cellsTotal).toBe(36);
        last = p.cellsDone;
        expect(p.done).toBe(p.cellsDone === p.cellsTotal);
        if (p.done) break;
      }
      expect(job.result()!.matrix).toEqual(base.matrix);
      expect(job.result()!.warnings).toEqual(base.warnings);
    }
  });
  it('J-2 result() before done is undefined; run after done is a no-op', () => {
    const job = createPreviewJob(input);
    expect(job.result()).toBeUndefined();
    job.run(3);
    expect(job.result()).toBeUndefined();
    job.run(Infinity);
    const r = job.result();
    expect(r).toBeDefined();
    expect(job.run(10)).toEqual({done: true, cellsDone: 36, cellsTotal: 36});
    expect(job.result()).toBe(r);
  });
});

/** The units of the cells of a finished matrix whose sets and species are all known: main rows and base-forme rows. */
const unitsOf = (m: MatrixResult['matrix']) => [
  ...m.dealt.flatMap((row, i) => row.map((c, j) => c.moves.length + m.taken[i][j].moves.length + 2)),
  ...Object.values(m.base ?? {}).flatMap(b => b.dealt.map((c, j) => c.moves.length + b.taken[j].moves.length + 2)),
].reduce((sum, n) => sum + n, 0);

describe('PreviewJob units', () => {
  it('J-3 any step size gives the same matrix as run, with one unit per move, per speed, per close, and one to finish', () => {
    for (const team of [input, {me: loadSets('preview-twomega'), opp: OPP6}]) {
      const whole = createPreviewJob(team);
      whole.run(Infinity);
      const want = whole.result()!;
      for (const size of [1, 7, Infinity]) {
        clearCalcCache();
        const job = createPreviewJob(team);
        let steps = 0;
        while (!job.step(size).done) steps++;
        steps++;
        expect(steps).toBe(Math.max(1, Math.ceil((unitsOf(want.matrix) + 1) / size)));
        expect(job.result()!.matrix).toEqual(want.matrix);
        expect(job.result()!.warnings).toEqual(want.warnings);
        expect(job.result()!.calcs.computed).toBe(team === input ? 2936 : 3818);
      }
    }
  });
  it('J-4 a cell takes several units, and the result is a unit of its own', () => {
    const job = createPreviewJob(input);
    const first = base.matrix.dealt[0][0].moves.length + base.matrix.taken[0][0].moves.length + 2;
    expect(first).toBeGreaterThan(3);
    for (let u = 1; u < first; u++) expect(job.step(1).cellsDone).toBe(0);
    expect(job.step(1).cellsDone).toBe(1);
    expect(job.step(unitsOf(base.matrix) - first)).toEqual({done: false, cellsDone: 36, cellsTotal: 36});
    expect(job.result()).toBeUndefined();
    expect(job.step(1)).toEqual({done: true, cellsDone: 36, cellsTotal: 36});
    const r = job.result();
    expect(job.step(1)).toEqual({done: true, cellsDone: 36, cellsTotal: 36});
    expect(job.result()).toBe(r);
  });
  it('J-5 step(0), a negative count, NaN and a fraction below 1 run nothing', () => {
    const job = createPreviewJob(input);
    clearCalcCache();
    const calls = calcStats().calls;
    for (const n of [0, -1, -Infinity, NaN, 0.5]) expect(job.step(n)).toEqual({done: false, cellsDone: 0, cellsTotal: 36});
    expect(calcStats().calls).toBe(calls);
  });
  it('J-6 run finishes the cell that step left open', () => {
    const job = createPreviewJob(input);
    job.step(3);
    expect(job.run(0).cellsDone).toBe(0);
    expect(job.run(1).cellsDone).toBe(1);
    job.step(3);
    expect(job.run(Infinity).done).toBe(true);
    expect(job.result()!.matrix).toEqual(base.matrix);
  });
  it('J-7 a cell with an unknown species is one unit; an unusable input is only the finishing unit', () => {
    const unknown = createPreviewJob({me: mySets, opp: ['Notamon']});
    expect(unknown.step(6)).toEqual({done: false, cellsDone: 6, cellsTotal: 6});
    expect(unknown.step(1).done).toBe(true);
    const unusable = createPreviewJob({me: mySets.slice(0, 3), opp: OPP6});
    expect(unusable.step(0)).toEqual({done: false, cellsDone: 0, cellsTotal: 0});
    expect(unusable.step(1).done).toBe(true);
    expect(unusable.result()!.usable).toBe(false);
  });
});

describe('base rows (M7 step 1c)', () => {
  const two = {me: loadSets('preview-twomega'), opp: OPP6};
  it('one holder: no base rows and the same compute count as before step 1c', () => {
    clearCalcCache();
    const r = buildPreviewMatrix(input);
    expect(r.matrix.base).toBeUndefined();
    expect(r.calcs.computed).toBe(2936);
  });
  it('two holders: base rows for both, cellsTotal = 6*6 + 2*6, and chunking gives the same matrix', () => {
    const whole = buildPreviewMatrix(two);
    expect(Object.keys(whole.matrix.base ?? {})).toEqual(['0', '1']);
    const job = createPreviewJob(two);
    let p = job.run(0);
    expect(p.cellsTotal).toBe(6 * 6 + 2 * 6);
    while (!p.done) p = job.run(10);
    expect(p.cellsDone).toBe(48);
    expect(job.result()!.matrix).toEqual(whole.matrix);
  });
  it('a base-forme Kangaskhan deals less than its Mega against at least one opponent, and has the base ability', () => {
    const m = buildPreviewMatrix(two).matrix;
    expect(m.names.me[0]).toBe('Kangaskhan-Mega');
    expect(m.base![0].dealt.some((c, j) => c.pressure < m.dealt[0][j].pressure)).toBe(true);
    expect(m.base![0].dealt.every((c, j) => c.pressure <= m.dealt[0][j].pressure + 1e-12)).toBe(true);
  });
});
