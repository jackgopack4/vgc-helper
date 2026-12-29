import {describe, expect, it} from 'vitest';
import {oppWeights, PREVIEW_CONFIG, usageAffinity} from '../../src';

const cfg = PREVIEW_CONFIG.oppWeights;
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const zeros = (n: number) => Array.from({length: n}, () => Array(n).fill(0));

describe('oppWeights', () => {
  it('W-1 usageBlend 0 is the pure threat formula', () => {
    const threat = [0.5, 0.2, 0.0];
    const w = oppWeights(threat, [[0, 0.1, 0], [0.1, 0, 0], [0, 0, 0]], {...cfg, usageBlend: 0});
    const raw = threat.map(x => x + 0.1), s = sum(raw);
    w.forEach((x, j) => expect(x).toBeCloseTo(raw[j] / s, 9));
  });
  it('W-2 no affinity anywhere equals threat-only for any blend', () => {
    const threat = [0.5, 0.2, 0.3];
    const pure = oppWeights(threat, zeros(3), {...cfg, usageBlend: 0});
    expect(oppWeights(threat, zeros(3), {...cfg, usageBlend: 1})).toEqual(pure);
  });
  it('W-3 sums to 1 and is positive, with a mon with no data', () => {
    const aff = [[0, 0.07, 0, 0], [0.07, 0, 0.02, 0], [0, 0.02, 0, 0], [0, 0, 0, 0]];
    const w = oppWeights([0.9, 0.1, 0.4, 0], aff, cfg);
    expect(sum(w)).toBeCloseTo(1, 9);
    for (const x of w) expect(x).toBeGreaterThan(0);
  });
  it('W-4 hand case: equal threat, blend 1 gives the usage shares', () => {
    const aff = [[0, 0.1, 0.05], [0.1, 0, 0], [0.05, 0, 0]];
    const w = oppWeights([0.3, 0.3, 0.3], aff, {usageBlend: 1, threatFloor: 0.1, affinityFloor: 0.02});
    const u = [0.17 / 0.36, 0.12 / 0.36, 0.07 / 0.36];
    w.forEach((x, j) => expect(x).toBeCloseTo(u[j], 9));
  });
  it('W-5 a mon with no links keeps its threat share inside the blend', () => {
    const threat = [0.3, 0.3, 0.3];
    const linked = oppWeights(threat, [[0, 0.1, 0.1], [0.1, 0, 0.1], [0.1, 0.1, 0]], {...cfg, usageBlend: 1});
    const alone = oppWeights(threat, [[0, 0.1, 0], [0.1, 0, 0], [0, 0, 0]], {...cfg, usageBlend: 1});
    expect(alone[2]).toBeGreaterThan(0);
    expect(alone[2]).not.toBeCloseTo(linked[2], 3);
  });
  it('handles empty and zero-threat input', () => {
    expect(oppWeights([], [], cfg)).toEqual([]);
    expect(sum(oppWeights([0, 0], zeros(2), cfg))).toBeCloseTo(1, 9);
  });
});

describe('usageAffinity (Reg M-C file)', () => {
  it('W-6 reads the larger direction and resolves through Mega entries', () => {
    const a = usageAffinity(['Garchomp', 'Kingambit', 'Charizard', 'Heatran']);
    expect(a[0][1]).toBe(0.0772); // max(Garchomp->Kingambit 0.0772, Kingambit->Garchomp 0.0496)
    expect(a[1][0]).toBe(0.0772);
    expect(a[0][2]).toBe(0.1058); // Garchomp -> Charizard-Mega-Y
    expect(a[0][0]).toBe(0);
    expect(a[3].every(x => x === 0)).toBe(true);
    expect(usageAffinity(['Garchomp', 'Notamon'])[0][1]).toBe(0);
  });
});
