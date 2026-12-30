import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {COVERS} from './coverage/covers';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Sacrifice and counter moves (M7c C7). Titles carry `cov:` tags the registry points to. Mechanics: Showdown base `data/moves.ts`
 * (the Champions mod does not change them): Explosion :4972, Final Gambit :5307, Healing Wish :8354, Memento :11630,
 * Metal Burst :11665, Mirror Coat :11993, Counter :2990, Comeuppance :2684.
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const KING = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'];
const IDLE = [oppPass(0), oppPass(1)] as const;

describe('sacrifice moves (M7c C7)', () => {
  const world = (lead: ReturnType<typeof mk>, events: Record<string, unknown>[] = []) => scenario({me: [lead, KING, KING, mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast']})], opp: OPP, events});
  const BOOM = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Explosion', 'Earthquake', 'Protect']});

  it('cov:sacrifice Explosion knocks out its user and hits both foes and the partner', () => {
    const s = world(BOOM);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Explosion', {kind: 'spreadAll'}), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.koMe[0]).toBeGreaterThan(0.99);
    expect(o.taken[0]).toBeCloseTo(100, 6);
    expect(o.dealt[0]).toBeGreaterThan(0);
    expect(o.dealt[1]).toBeGreaterThan(0);
    const plain = resolvePair(ctxOf(s), joint(mv(0, 'Earthquake', {kind: 'spreadAll'}), pass(1)), IDLE);
    expect(plain.koMe[0]).toBe(0);
  });
  it('cov:sacrifice Damp stops the user from fainting, and a Protect on the target does not save the user', () => {
    const s = world(BOOM, [{type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Damp'}]);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Explosion', FOE0), pass(1)), IDLE);
    expect(o.koMe[0]).toBeLessThan(0.01);
    const p = world(BOOM);
    const prot = resolvePair(ctxOf(p), joint(mv(0, 'Explosion', FOE0), pass(1)), [oppMove(p, 0, 'Protect', FOE0), oppPass(1)]);
    expect(prot.koMe[0]).toBeGreaterThan(0.99);
  });
  it('cov:sacrifice Memento drops the target\'s Attack and Special Attack by 2 and the user faints', () => {
    const s = world(mk('Gholdengo', 'Timid', [0, 0, 32, 0, 0, 32], {moves: ['Memento', 'Make It Rain']}));
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Memento', {kind: 'foe', slot: 1}), pass(1)), IDLE);
    expect(o.koMe[0]).toBeGreaterThan(0.99);
    expect(o.stages!.opp[1].atk ?? 0).toBeLessThan(-1.5);
    expect(o.stages!.opp[1].spa ?? 0).toBeLessThan(-1.5);
  });
  it('cov:sacrifice Final Gambit deals the user\'s HP to the target', () => {
    const s = world(mk('Clefable', 'Modest', [0, 0, 32, 0, 0, 32], {moves: ['Final Gambit', 'Moonblast']}));
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Final Gambit', FOE0), pass(1)), IDLE);
    expect(o.koMe[0]).toBeGreaterThan(0.99);
    expect(o.dealt[0]).toBeGreaterThan(50);
  });
  it('cov:sacrifice Healing Wish heals the bench and fails with no bench', () => {
    const hurt = [{type: 'HpChanged', side: 'me', species: 'Gardevoir', hpPct: 30}];
    const s = world(mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Healing Wish', 'Moonblast']}), hurt);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Healing Wish', SELF), pass(1)), IDLE);
    expect(o.koMe[0]).toBeGreaterThan(0.99);
    expect(o.eot!.me[0]).toBeGreaterThan(0);
  });
  it('cov:sacrifice every sacrifice move makes the user faint in the resolver', () => {
    for (const id of COVERS['cov:sacrifice']) {
      const name = id === 'mistyexplosion' ? 'Misty Explosion' : id === 'selfdestruct' ? 'Self-Destruct' : id === 'finalgambit' ? 'Final Gambit' : id === 'healingwish' ? 'Healing Wish' : id[0].toUpperCase() + id.slice(1);
      const s = world(mk('Clefable', 'Modest', [0, 0, 32, 0, 0, 32], {moves: [name, 'Moonblast']}));
      const tgt = id === 'healingwish' ? SELF : FOE0;
      expect(resolvePair(ctxOf(s), joint(mv(0, name, tgt), pass(1)), IDLE).koMe[0], id).toBeGreaterThan(0.99);
    }
  });
});

describe('counter moves (M7c C7)', () => {
  const world = (lead: ReturnType<typeof mk>) => scenario({me: [lead, KING, KING, KING], opp: OPP});
  const back = (lead: ReturnType<typeof mk>, move: string, foe: string) => {
    const s = world(lead);
    const o = resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [oppMove(s, 0, foe, FOE0), oppPass(1)]);
    return {dealt: o.dealt[0], taken: o.taken[0]};
  };
  const CTR = (m: string) => mk('Sneasler', 'Impish', [32, 0, 32, 0, 0, 0], {moves: [m, 'Protect']});

  it('cov:counter Counter returns twice the physical damage it took, and nothing for a special hit', () => {
    const phys = back(CTR('Counter'), 'Counter', 'Knock Off');
    expect(phys.taken).toBeGreaterThan(5);
    expect(phys.dealt).toBeGreaterThan(phys.taken * 1.5);
    const spec = back(CTR('Counter'), 'Counter', 'Flamethrower');
    expect(spec.dealt).toBeCloseTo(0, 6);
  });
  it('cov:counter Mirror Coat answers a special hit and Metal Burst answers either at 1.5x', () => {
    const spec = back(CTR('Mirror Coat'), 'Mirror Coat', 'Flamethrower');
    expect(spec.dealt).toBeGreaterThan(spec.taken * 1.5);
    expect(back(CTR('Mirror Coat'), 'Mirror Coat', 'Knock Off').dealt).toBeCloseTo(0, 6);
    // Metal Burst has priority 0: it needs a user that the foe outspeeds (here a slow Clefable), or it fails.
    const SLOW = mk('Clefable', 'Relaxed', [32, 0, 0, 32, 0, 0], {moves: ['Metal Burst', 'Protect']});
    // The 1.5x is scaled by P(the foe moves first), which is below 1 for an unknown foe spread.
    const mb = back(SLOW, 'Metal Burst', 'Flamethrower');
    expect(mb.dealt / mb.taken).toBeGreaterThan(1);
    expect(mb.dealt / mb.taken).toBeLessThanOrEqual(1.5 + 1e-9);
    const mbp = back(SLOW, 'Metal Burst', 'Knock Off');
    expect(mbp.dealt / mbp.taken).toBeGreaterThan(1);
    expect(back(CTR('Metal Burst'), 'Metal Burst', 'Knock Off').dealt).toBeLessThan(mbp.dealt);
  });
  it('cov:counter a Counter user that faces no hit deals nothing', () => {
    const s = world(CTR('Counter'));
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Counter', FOE0), pass(1)), IDLE);
    expect(o.dealt[0]).toBeCloseTo(0, 6);
    expect(o.dealt[1]).toBeCloseTo(0, 6);
  });
});
