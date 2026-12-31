import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, run, scenario} from './helpers';

/**
 * Ally Switch (M7c C7). `data/moves.ts:302`: +2 priority, the user swaps places with its partner; a second use in a row works
 * 1 time in 3, a third 1 in 9 (`condition.onRestart`, counter 3 then x3).
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const SNEAS = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Ally Switch', 'Close Combat', 'Protect']});
const KING = mk('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo'];

describe('Ally Switch (M7c C7)', () => {
  const world = (events: Record<string, unknown>[] = [], me = [SNEAS, KING, SNEAS, KING]) => scenario({me, opp: OPP, events});
  const hits = (s: ReturnType<typeof world>, my: ReturnType<typeof mv>) =>
    resolvePair(ctxOf(s), joint(my, pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken;

  it('cov:ally-switch a hit aimed at the user lands on the partner instead', () => {
    const s = world();
    const plain = hits(s, pass(0));
    const swapped = hits(s, mv(0, 'Ally Switch', SELF));
    expect(plain[0]).toBeGreaterThan(5);
    expect(plain[1]).toBeCloseTo(0, 6);
    expect(swapped[0]).toBeCloseTo(0, 6);
    expect(swapped[1]).toBeGreaterThan(5);
  });
  it('cov:ally-switch a second use in a row works one time in three, a third one in nine', () => {
    const used = (n: number): Record<string, unknown>[] => {
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < n; i++) out.push({type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Ally Switch'}, {type: 'TurnEnded'});
      return out;
    };
    // The damage on the partner, over the damage when the swap always works (the two mons take different damage per hit).
    const full = hits(world(), mv(0, 'Ally Switch', SELF))[1];
    // Each earlier use swapped the pair, so an odd count starts in the other order to leave Sneasler in slot 0.
    const share = (n: number) => hits(world(used(n), n % 2 ? [KING, SNEAS, KING, SNEAS] : undefined), mv(0, 'Ally Switch', SELF))[1] / full;
    expect(share(0)).toBeCloseTo(1, 6);
    expect(share(1)).toBeCloseTo(1 / 3, 2);
    expect(share(2)).toBeCloseTo(1 / 9, 2);
    // A different move in between starts the count again.
    const reset = [...used(1), {type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Close Combat'}, {type: 'TurnEnded'}];
    expect(hits(world(reset, [KING, SNEAS, KING, SNEAS]), mv(0, 'Ally Switch', SELF))[1] / full).toBeCloseTo(1, 6);
  });
  it('cov:ally-switch a spread move is not redirected, and a one-mon side cannot swap', () => {
    const s = world();
    const spread = resolvePair(ctxOf(s), joint(mv(0, 'Ally Switch', SELF), pass(1)), [oppMove(s, 0, 'Rock Slide', {kind: 'spreadFoes'}), oppPass(1)]).taken;
    const base = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Rock Slide', {kind: 'spreadFoes'}), oppPass(1)]).taken;
    expect(spread[0]).toBeCloseTo(base[0], 6);
    expect(spread[1]).toBeCloseTo(base[1], 6);
  });
  it('cov:ally-switch the reducer counts consecutive uses and the count ends with another move', () => {
    let s = world();
    const streak = () => s.sides.me.team[0].allySwitchStreak;
    s = run(s, {type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Ally Switch'}, {type: 'TurnEnded'});
    expect(streak()).toBe(1);
    s = run(s, {type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Ally Switch'}, {type: 'TurnEnded'});
    expect(streak()).toBe(2);
    s = run(s, {type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Close Combat'}, {type: 'TurnEnded'});
    expect(streak()).toBe(0);
  });
});
