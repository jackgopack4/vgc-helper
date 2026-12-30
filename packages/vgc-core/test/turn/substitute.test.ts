import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Substitute (M7c C7). Mechanics: Showdown base `data/moves.ts` Substitute :18311 (1/4 max HP cost, fails at 1/4 or less);
 * sound and `bypasssub` moves skip it; Infiltrator skips it (data/abilities.ts). The Champions mod does not change it.
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'];
const GHOLD = mk('Gholdengo', 'Timid', [0, 0, 32, 0, 0, 32], {moves: ['Make It Rain', 'Substitute', 'Protect', 'Shadow Ball']});
const KING = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const sub = {type: 'VolatileChanged', side: 'opp', species: 'Incineroar', volatile: 'substitute', value: 25};
const world = (events: Record<string, unknown>[] = []) => scenario({me: [GHOLD, KING, KING, KING], opp: OPP, events});
const IDLE = [oppPass(0), oppPass(1)] as const;

describe('substitute (M7c C7)', () => {
  it('cov:substitute a standing Substitute absorbs damage', () => {
    const bare = resolvePair(ctxOf(world()), joint(mv(0, 'Make It Rain', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    const covered = resolvePair(ctxOf(world([sub])), joint(mv(0, 'Make It Rain', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    expect(covered.dealt[0]).toBeLessThan(bare.dealt[0] - 1);
  });
  it('cov:substitute a Substitute stops a status move', () => {
    const s = world([sub]);
    const open = resolvePair(ctxOf(world()), joint(mv(0, 'Thunder Wave', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    const blocked = resolvePair(ctxOf(s), joint(mv(0, 'Thunder Wave', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    expect(open.statusValue).toBeGreaterThan(0);
    expect(blocked.statusValue).toBeLessThan(open.statusValue);
  });
  it('cov:substitute Infiltrator skips the Substitute', () => {
    const inf = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Infiltrator', moves: ['Close Combat']});
    const mine = scenario({me: [inf, KING, KING, KING], opp: OPP, events: [sub]});
    const plain = scenario({me: [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Unburden', moves: ['Close Combat']}), KING, KING, KING], opp: OPP, events: [sub]});
    const a = resolvePair(ctxOf(mine), joint(mv(0, 'Close Combat', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    const b = resolvePair(ctxOf(plain), joint(mv(0, 'Close Combat', {kind: 'foe', slot: 0}), pass(1)), IDLE);
    expect(a.dealt[0]).toBeGreaterThan(b.dealt[0] + 1);
  });
  it('cov:substitute using Substitute costs 25% of max HP', () => {
    const o = resolvePair(ctxOf(world()), joint(mv(0, 'Substitute', SELF), pass(1)), IDLE);
    expect(o.taken[0]).toBeCloseTo(25, 6);
  });
  it('cov:substitute a new Substitute that goes up before the hit takes it', () => {
    const s = world();
    const bare = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Flare Blitz', {kind: 'foe', slot: 0}), oppPass(1)]);
    const up = resolvePair(ctxOf(s), joint(mv(0, 'Substitute', SELF), pass(1)), [oppMove(s, 0, 'Flare Blitz', {kind: 'foe', slot: 0}), oppPass(1)]);
    expect(up.taken[0] - 25).toBeLessThan(bare.taken[0]);
  });
});

describe('Sitrus Berry between two hits (M7c C7)', () => {
  const ko = (hp: number, item: string) => {
    const evs = [{type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item}, {type: 'HpChanged', side: 'opp', species: 'Incineroar', hpPct: hp}];
    const s = scenario({me: [GHOLD, mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Earthquake']}), KING, KING], opp: OPP, events: evs});
    return resolvePair(ctxOf(s), joint(mv(0, 'Make It Rain', {kind: 'foe', slot: 0}), mv(1, 'Earthquake', {kind: 'spreadAll'})), IDLE).koOpp[0];
  };
  it('cov:sitrus-shift a Sitrus holder is KO\'d less often by a two-hit pair than one without the berry', () => {
    const rows = [100, 90, 80, 70, 60, 50].map(h => [h, ko(h, 'Sitrus Berry'), ko(h, 'Leftovers')]);
    expect(rows.some(([, a, b]) => a < b - 0.01)).toBe(true);
    expect(rows.every(([, a, b]) => a <= b + 1e-9)).toBe(true);
  });
});
