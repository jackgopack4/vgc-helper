import {describe, expect, it} from 'vitest';
import {TURN_CONFIG} from '../../src/turn/config';
import {resolvePair} from '../../src/turn/resolve';
import {hpCostSetup} from '../../src/turn/selffx';
import {ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario, FOE0, FOE1, SELF} from './helpers';

/**
 * HP-cost setup, Rest and status moves that weaken the target's later hits (M7c C11). Showdown `data/moves.ts` at the pinned ref:
 * Belly Drum :1216, Clangorous Soul :2501, Rest :14962, Strength Sap :18191, Charm :2342.
 */
const INCI = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Blaze'});
const SNEAS = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]);
const GHOST = mkSet('Gholdengo', 'Modest', [0, 0, 0, 32, 0, 0]);
const RILLA = mkSet('Rillaboom', 'Adamant', [0, 32, 0, 0, 0, 0]);
const OPP = ['Garchomp', 'Clefable', 'Incineroar', 'Gholdengo'];
const hp = (species: string, hpPct: number) => ({type: 'HpChanged', side: 'me', species, hpPct});
const world = (me = INCI, events: Record<string, unknown>[] = []) => scenario({me: [me, GHOST, RILLA, SNEAS], opp: OPP, events});
const none = [oppPass(0), oppPass(1)] as const;
const alone = (s: ReturnType<typeof world>, move: string) => resolvePair(ctxOf(s), joint(mv(0, move, SELF), pass(1)), [...none]);

describe('Belly Drum and Clangorous Soul pay HP for stages (M7c C11)', () => {
  it('cov:belly-drum costs half of the max HP and raises Attack to +6, and fails at half HP or less', () => {
    const o = alone(world(), 'Belly Drum');
    expect(o.taken[0]).toBeCloseTo(50, 6);
    expect(o.stages!.me[0].atk).toBe(6);
    const low = alone(world(INCI, [hp('Incineroar', 50)]), 'Belly Drum');
    expect(low.taken[0]).toBe(0);
    expect(low.stages!.me[0].atk ?? 0).toBe(0);
  });
  it('cov:belly-drum an Attack that is already raised only goes up to +6, and +6 fails', () => {
    expect(hpCostSetup('bellydrum', 100, 2)!.boosts.atk).toBe(4);
    expect(hpCostSetup('bellydrum', 100, 6)).toBeUndefined();
    expect(hpCostSetup('bellydrum', 100, 0, -1)!.boosts.atk).toBe(-6);
  });
  it('cov:clangorous-soul costs 33% of the max HP and raises every stat by 1, and fails at 33% or less', () => {
    const o = alone(world(), 'Clangorous Soul');
    expect(o.taken[0]).toBeCloseTo(33, 6);
    expect(o.stages!.me[0]).toMatchObject({atk: 1, def: 1, spa: 1, spd: 1, spe: 1});
    const low = alone(world(INCI, [hp('Incineroar', 33)]), 'Clangorous Soul');
    expect(low.taken[0]).toBe(0);
  });
});

describe('Rest (M7c C11)', () => {
  const w = TURN_CONFIG.value;
  it('cov:rest heals to full and puts the user to sleep', () => {
    const o = alone(world(INCI, [hp('Incineroar', 40)]), 'Rest');
    expect(o.eot!.me[0]).toBeCloseTo(60, 6);
    expect(o.statusValue).toBeCloseTo(-w.cure.slp, 6);
  });
  it('cov:rest fails at full HP, and under Insomnia', () => {
    expect(alone(world(), 'Rest').eot!.me[0]).toBe(0);
    const insomniac = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Insomnia'});
    const o = alone(world(insomniac, [hp('Incineroar', 40)]), 'Rest');
    expect(o.eot!.me[0]).toBe(0);
    expect(o.statusValue).toBe(0);
  });
});

describe('a status move that drops the target weakens its later hits (M7c C11)', () => {
  const s = scenario({me: [SNEAS, GHOST, RILLA, INCI], opp: OPP});
  const eq = [oppMove(s, 0, 'Dragon Claw', FOE1), oppPass(1)] as const;
  const total = (o: {taken: [number, number]}) => o.taken[1];
  const base = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...eq]);
  it('cov:target-drop Charm before a slower physical hit cuts the damage taken', () => {
    expect(total(base)).toBeGreaterThan(10);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Charm', FOE0), pass(1)), [...eq]);
    expect(total(o)).toBeLessThan(total(base) * 0.85);
  });
  it('cov:strength-sap lowering Attack by 1 cuts the damage taken from a slower physical hit', () => {
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Strength Sap', FOE0), pass(1)), [...eq]);
    expect(total(o)).toBeLessThan(total(base) * 0.95);
  });
  it('cov:target-drop Fake Tears does not change a physical hit', () => {
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Fake Tears', FOE1), pass(1)), [...eq]);
    expect(total(o)).toBeCloseTo(total(base), 6);
  });
});
