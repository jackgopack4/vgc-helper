import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../../src/turn/resolve';
import {FOE0, FOE1, SELF, SIDE, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from '../helpers';

/**
 * Behaviour tests that the coverage registry points to (M7b D1). Each title carries a `cov:<id>` tag.
 * They sit here when no earlier test covered the table.
 */
const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Thunder Wave', 'Will-O-Wisp', 'Icy Wind', 'Tailwind', 'Trick Room', 'Protect']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const ME = [G, K, S, B];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const BENCH = [{type: 'BroughtRevealed', side: 'opp', species: ['Incineroar']}];
const scn = (me = ME, opp = OPP) => scenario({me, opp, events: BENCH});
const run = (s: ReturnType<typeof scn>, my: ReturnType<typeof joint>, o0: ReturnType<typeof oppPass>, o1: ReturnType<typeof oppPass>) => resolvePair(ctxOf(s), my, [o0, o1]);
const alone = (move: string, target = FOE0) => joint(mv(0, move, target), pass(1));

describe('registry behaviour tests (M7b A2)', () => {
  it('cov:speed-control Tailwind, Icy Wind and Thunder Wave move the speed term, and a Tailwind for the other side does too', () => {
    const s = scn();
    expect(run(s, alone('Tailwind', SIDE), oppPass(0), oppPass(1)).fieldDelta.tailwind).toBeGreaterThan(0);
    expect(run(s, alone('Thunder Wave'), oppPass(0), oppPass(1)).fieldDelta.tailwind).toBeGreaterThan(0);
    expect(run(s, alone('Icy Wind', {kind: 'spreadFoes'}), oppPass(0), oppPass(1)).fieldDelta.tailwind).toBeGreaterThan(0);
    const theirs = run(s, joint(pass(0), pass(1)), oppMove(s, 0, 'Tailwind', SIDE), oppPass(1));
    expect(theirs.fieldDelta.tailwind).toBeLessThan(0);
  });

  it('cov:status-value a status move is worth something on a target without a status, and nothing on an immune type', () => {
    const s = scn();
    // Garchomp (slot 0) is Ground, so Thunder Wave fails on it; Rillaboom (slot 1) takes it.
    expect(run(s, alone('Thunder Wave', FOE0), oppPass(0), oppPass(1)).statusValue).toBeCloseTo(0, 9);
    expect(run(s, alone('Thunder Wave', FOE1), oppPass(0), oppPass(1)).statusValue).toBeGreaterThan(0);
    const fire = scenario({me: ME, opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'], events: BENCH});
    expect(run(fire, alone('Will-O-Wisp', FOE0), oppPass(0), oppPass(1)).statusValue).toBeCloseTo(0, 9);
    expect(run(fire, alone('Will-O-Wisp', FOE1), oppPass(0), oppPass(1)).statusValue).toBeGreaterThan(0);
  });

  it('cov:flinch-immune Inner Focus is not flinched by Fake Out', () => {
    const IF = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Inner Focus', moves: ['Moonblast', 'Protect']});
    const plain = scn();
    const inner = scn([IF, K, S, B]);
    const fo = (s: typeof plain) => run(s, alone('Moonblast'), oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)).flags.flinchMe[0];
    expect(fo(plain)).toBeGreaterThan(0.99);
    expect(fo(inner)).toBe(0);
  });

  it('cov:priority-blockers an Armor Tail partner stops the Fake Out flinch (the move\'s damage is still counted: see the registry note)', () => {
    const AT = mkSet('Farigiraf', 'Modest', [32, 0, 0, 32, 0, 0], {ability: 'Armor Tail', moves: ['Hyper Voice', 'Protect']});
    const open = scn();
    const guarded = scn([G, AT, S, B]);
    const flinch = (s: typeof open) => run(s, alone('Moonblast'), oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)).flags.flinchMe[0];
    expect(flinch(open)).toBeGreaterThan(0.99);
    expect(flinch(guarded)).toBe(0);
    // Known gap: Showdown blocks the whole move, but the resolver still deals the Fake Out damage.
    const dmg = (s: typeof open) => run(s, joint(pass(0), pass(1)), oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)).taken[0];
    expect(dmg(guarded)).toBeGreaterThan(0);
  });

  it('cov:powder-immune an Overcoat attacker is not drawn by Rage Powder', () => {
    const OC = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Overcoat', moves: ['Moonblast', 'Protect']});
    const plain = scn();
    const coat = scn([OC, K, S, B]);
    const rp = (s: typeof plain) => run(s, alone('Moonblast'), oppPass(0), oppMove(s, 1, 'Rage Powder', SELF));
    expect(rp(plain).dealt[0]).toBeLessThan(1e-6);
    expect(rp(coat).dealt[0]).toBeGreaterThan(0);
  });

  it('cov:sash a full-HP mon with Focus Sash survives a single KO hit, and one without is KO\'d', () => {
    const mk = (item?: string) => mkSet('Sneasler', 'Jolly', [0, 0, 0, 0, 0, 32], {item, moves: ['Close Combat', 'Protect']});
    const opp = ['Talonflame', 'Rillaboom', 'Incineroar', 'Garchomp'];
    const ko = (item?: string) => {
      const s = scenario({me: [mk(item), K, mk(), K], opp});
      return run(s, joint(pass(0), pass(1)), oppMove(s, 0, 'Brave Bird', FOE0), oppPass(1)).koMe[0];
    };
    expect(ko()).toBeCloseTo(1, 9);
    expect(ko('Focus Sash')).toBe(0);
  });
});
