import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, FOE1, SIDE, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/** M7c C3: resolver fixes. Every test here fails on a90fdf4. */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], item?: string, moves = ['Protect']) =>
  mkSet(species, nature, sp, {item, moves});
const G = (item?: string) => mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], item, ['Moonblast', 'Protect']);
const POOL = [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0])];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const world = (lead: ReturnType<typeof mk>, opp = OPP, events: Record<string, unknown>[] = []) =>
  scenario({me: [lead, ...POOL], opp, events});

describe('M7c C3 Sash and Sturdy in koBefore', () => {
  it('cov:sash a full-HP Focus Sash holder cannot be KOd before it acts by one single hit', () => {
    const run = (item?: string) => {
      const s = world(G(item));
      return resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)]);
    };
    const sash = run('Focus Sash'), plain = run(undefined);
    expect(plain.koBefore.me[0]).toBeGreaterThan(0.01);
    expect(sash.koBefore.me[0]).toBe(0);
  });
});

describe('M7c C3 powder immunity', () => {
  const GP = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Sleep Powder', 'Protect']});
  const val = (t: 0 | 1, move = 'Sleep Powder') => {
    const s = scenario({me: [GP, ...POOL], opp: OPP});
    return resolvePair(ctxOf(s), joint(mv(0, move, t === 0 ? FOE0 : FOE1), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
  };
  it('cov:powder-immunity Sleep Powder is worth nothing into a Grass type and still worth something into a non-Grass one', () => {
    expect(val(0)).toBeGreaterThan(0);
    expect(val(1)).toBe(0);
  });
});

describe('M7c C3 guards and Fake Out', () => {
  const Q = mkSet('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Quick Guard', 'Protect']});
  const FO = ['Incineroar', 'Basculegion', 'Garchomp', 'Sneasler'];
  const taken1 = (fakeOut: boolean) => {
    const s = scenario({me: [Q, POOL[0], POOL[1], POOL[2]], opp: FO});
    const o0 = fakeOut ? oppMove(s, 0, 'Fake Out', FOE0) : oppPass(0);
    return resolvePair(ctxOf(s), joint(mv(0, 'Quick Guard', SIDE), pass(1)), [o0, oppMove(s, 1, 'Aqua Jet', FOE1)]);
  };
  it('cov:quick-guard a faster foe\'s Fake Out flinches the Quick Guard user, so the guard fails', () => {
    expect(taken1(false).taken[1]).toBe(0);
    expect(taken1(true).taken[1]).toBeGreaterThan(0);
  });
});

describe('M7c C3 opponent spread moves hit their own partner', () => {
  const ally = (partner: string) => {
    const s = scenario({me: [G(), ...POOL], opp: ['Garchomp', partner, 'Incineroar', 'Sneasler']});
    return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)]);
  };
  it('cov:ally-spread an opponent Earthquake damages a grounded partner and spares a Flying one', () => {
    expect(ally('Rillaboom').dealt[1]).toBeGreaterThan(0);
    expect(ally('Rillaboom').dealt[1]).toBeLessThanOrEqual(100);
    expect(ally('Corviknight').dealt[1]).toBe(0);
  });
});
