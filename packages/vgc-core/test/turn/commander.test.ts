import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario, sw} from './helpers';

// The comparison mon has no Commander and no Storm Drain (which would draw Dondozo's Water move). A Tatsugiri with Commander that enters beside a Dondozo gives it +2 in every stat (M7c C10; data/conditions.ts:813).
const DON = mkSet('Dondozo', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Unaware', moves: ['Wave Crash', 'Protect']});
const TAT = (ability: string) => mkSet('Tatsugiri', 'Timid', [0, 0, 0, 32, 0, 32], {ability, moves: ['Muddy Water', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const world = (ability: string) => scenario({me: [DON, KING, TAT(ability), KING], opp: ['Garchomp', 'Incineroar', 'Rillaboom', 'Sneasler']});
const into = (s: ReturnType<typeof world>) => joint(mv(0, 'Wave Crash', FOE0), sw(1, 2));

describe('Commander boosts the Dondozo it enters beside (M7c C10)', () => {
  it('cov:commander Dondozo hits harder the turn Tatsugiri comes in, and gets +2 in every stat for later turns', () => {
    const cmd = resolvePair(ctxOf(world('Commander')), into(world('Commander')), [oppPass(0), oppPass(1)]);
    const plain = resolvePair(ctxOf(world('Pressure')), into(world('Pressure')), [oppPass(0), oppPass(1)]);
    expect(plain.dealt[0]).toBeGreaterThan(0);
    expect(cmd.dealt[0]).toBeGreaterThan(plain.dealt[0] * 1.5);
    expect(cmd.stages?.me[0]).toMatchObject({atk: 2, def: 2, spa: 2, spd: 2, spe: 2});
    expect(plain.stages?.me[0].atk ?? 0).toBe(0);
  });
  it('cov:commander the +2 Defense and Special Defense cut the damage Dondozo takes', () => {
    const hit = (ability: string) => {
      const s = world(ability);
      return resolvePair(ctxOf(s), joint(pass(0), sw(1, 2)), [oppMove(s, 0, 'Earthquake', FOE0), oppPass(1)]).taken[0];
    };
    expect(hit('Commander')).toBeLessThan(hit('Pressure') * 0.7);
  });
});
