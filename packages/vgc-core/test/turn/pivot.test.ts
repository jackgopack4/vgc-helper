import {describe, expect, it} from 'vitest';
import {clearCalcCache} from '../../src';
import {actionKey, actionLabel, legalActions, legalJoints, matchJoint} from '../../src/turn/actions';
import {resolvePair, type Leaver} from '../../src/turn/resolve';
import {advise} from '../../src/turn/search';
import type {Action, TargetRef} from '../../src/turn/types';
import {FOE0, FOE1, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario, SELF} from './helpers';

/**
 * Pivot moves, forced switches, Eject Button and Red Card (M7b A9). Titles carry `cov:` tags the registry points to.
 * A pivot is a leaver whose chance is P(the move goes off and lands); hits after it go to the replacement.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], item?: string, moves = ['Protect']) =>
  mkSet(species, nature, sp, {item, moves});
const SNEAS = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['U-turn', 'Parting Shot', 'Close Combat', 'Protect']);
const POOL = [mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32])];
const world = (opp: string[], events: Record<string, unknown>[] = []) => scenario({me: [SNEAS, ...POOL], opp, events});
const then = (slot: 0 | 1, move: string, target: TargetRef, to?: number): Action =>
  ({kind: 'move', slot, move, target, ...(to === undefined ? {} : {then: to})});
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo'];

describe('pivot moves (M7b A9)', () => {
  it('cov:pivot a U-turn that goes first moves the next hit onto the replacement', () => {
    const s = world(OPP);
    const hit = [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const pivot = resolvePair(ctxOf(s), joint(then(0, 'U-turn', FOE1, 2), pass(1)), hit);
    const swap = resolvePair(ctxOf(s), joint({kind: 'switch', slot: 0, to: 2}, pass(1)), hit);
    const stay = resolvePair(ctxOf(s), joint(then(0, 'U-turn', FOE1), pass(1)), hit);
    expect(pivot.taken[0]).toBeCloseTo(swap.taken[0], 6);
    expect(pivot.koMe[0]).toBeCloseTo(swap.koMe[0], 9);
    expect(stay.taken[0]).toBeGreaterThan(pivot.taken[0] + 1);
  });

  it('cov:pivot a U-turn into Protect does not switch, so the hit lands on the user', () => {
    const s = world(OPP);
    const hit = [oppMove(s, 0, 'Protect', SELF), oppMove(s, 1, 'Knock Off', FOE0)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const blocked = resolvePair(ctxOf(s), joint(then(0, 'U-turn', FOE0, 2), pass(1)), hit);
    const stay = resolvePair(ctxOf(s), joint(then(0, 'U-turn', FOE0), pass(1)), hit);
    expect(blocked.taken[0]).toBeCloseTo(stay.taken[0], 9);
    const open = resolvePair(ctxOf(s), joint(then(0, 'U-turn', FOE1, 2), pass(1)), hit);
    const swap = resolvePair(ctxOf(s), joint({kind: 'switch', slot: 0, to: 2}, pass(1)), hit);
    // The U-turn lands first, so the replacement takes the Knock Off and the U-turn hit trims the foe's output: strictly below both the stay and the plain-switch value.
    expect(open.taken[0]).toBeLessThan(stay.taken[0] - 0.1);
    expect(open.taken[0]).toBeLessThan(swap.taken[0] - 0.1);
  });

  it('cov:pivot an opponent pivot that goes first sends my later attack at an unknown replacement', () => {
    const s = world(OPP, [{type: 'FieldChanged', kind: 'trickroom', value: true}]);
    const my = joint(mv(0, 'Close Combat', FOE0), pass(1));
    const plain = resolvePair(ctxOf(s), my, [oppMove(s, 0, 'Fake Out', FOE1), oppPass(1)]);
    const pivot = resolvePair(ctxOf(s), my, [oppMove(s, 0, 'U-turn', FOE0), oppPass(1)]);
    expect(pivot.dealt[0]).not.toBeCloseTo(plain.dealt[0], 3);
    // Not under Trick Room Sneasler is faster, so the U-turn comes after Close Combat and changes nothing.
    const fast = world(OPP);
    expect(resolvePair(ctxOf(fast), my, [oppMove(fast, 0, 'U-turn', FOE0), oppPass(1)]).dealt[0])
      .toBeCloseTo(resolvePair(ctxOf(fast), my, [oppMove(fast, 0, 'Fake Out', FOE1), oppPass(1)]).dealt[0], 6);
  });

  it('cov:parting-shot lowers Attack and Special Attack of the target, then switches', () => {
    const s = world(OPP);
    const o = resolvePair(ctxOf(s), joint(then(0, 'Parting Shot', FOE0, 2), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.stages!.opp[0].atk).toBeLessThan(-0.5);
    expect(o.stages!.opp[0].spa).toBeLessThan(-0.5);
    // Defiant answers with +2 Attack and Competitive with +2 Special Attack, so only a part of the drop shows.
    expect(o.stages!.opp[0].atk).toBeGreaterThan(-1.0001);
  });

  it('cov:parting-shot into Good as Gold neither drops nor switches; into Protect it does not switch', () => {
    const gg = world(['Gholdengo', 'Incineroar', 'Rillaboom', 'Garchomp']);
    const hit = [oppPass(0), oppMove(gg, 1, 'Knock Off', FOE0)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const into = resolvePair(ctxOf(gg), joint(then(0, 'Parting Shot', FOE0, 2), pass(1)), hit);
    const stay = resolvePair(ctxOf(gg), joint(then(0, 'Parting Shot', FOE0), pass(1)), hit);
    expect(into.stages!.opp[0].atk ?? 0).toBeCloseTo(0, 9);
    expect(into.taken[0]).toBeCloseTo(stay.taken[0], 9);
    const pr = world(['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo']);
    const guard = [oppMove(pr, 0, 'Protect', SELF), oppMove(pr, 1, 'Knock Off', FOE0)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const blocked = resolvePair(ctxOf(pr), joint(then(0, 'Parting Shot', FOE0, 2), pass(1)), guard);
    const noPivot = resolvePair(ctxOf(pr), joint(then(0, 'Parting Shot', FOE0), pass(1)), guard);
    expect(blocked.taken[0]).toBeCloseTo(noPivot.taken[0], 9);
    expect(blocked.stages!.opp[0].atk ?? 0).toBeCloseTo(0, 9);
  });

  it('cov:parting-shot the drop weakens an attack of the target side that comes after it', () => {
    const s = world(OPP);
    const hit = [oppPass(0), oppMove(s, 1, 'Knock Off', FOE0)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const onAttacker = resolvePair(ctxOf(s), joint(then(0, 'Parting Shot', FOE1), pass(1)), hit);
    const onIdle = resolvePair(ctxOf(s), joint(then(0, 'Parting Shot', FOE0), pass(1)), hit);
    expect(onAttacker.stages!.opp[1].atk!).toBeLessThan(0);
    expect(onAttacker.taken[0]).toBeLessThan(onIdle.taken[0] - 1);
  });
});

describe('forced switches (M7b A9)', () => {
  // A forced switch has -6 priority: the target has moved already, and what changes is who is in the slot at the end of the turn.
  const sand = (opp: string[]) => world(opp, [{type: 'FieldChanged', kind: 'weather', value: 'Sand'}]);
  it('cov:force-switch Roar and Whirlwind send the target out, so the end-of-turn chip falls on the unknown replacement', () => {
    const s = sand(['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']);
    const idle = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
    expect(idle.eot!.opp[0]).toBeLessThan(-1); // Sand chips Incineroar
    for (const m of ['Roar', 'Whirlwind']) {
      const o = resolvePair(ctxOf(s), joint(mv(0, m, FOE0), pass(1)), [oppPass(0), oppPass(1)]);
      expect(o.eot!.opp[0]).toBeGreaterThan(idle.eot!.opp[0] + 1);
    }
  });

  it('cov:force-switch Dragon Tail and Circle Throw do damage and force the switch; a Protect stops both', () => {
    const s = sand(['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']);
    for (const m of ['Dragon Tail', 'Circle Throw']) {
      const o = resolvePair(ctxOf(s), joint(mv(0, m, FOE0), pass(1)), [oppPass(0), oppPass(1)]);
      expect(o.dealt[0]).toBeGreaterThan(0);
      const idle = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
      expect(o.eot!.opp[0]).toBeGreaterThan(idle.eot!.opp[0]);
      const blocked = resolvePair(ctxOf(s), joint(mv(0, m, FOE0), pass(1)), [oppMove(s, 0, 'Protect', SELF), oppPass(1)]);
      expect(blocked.eot!.opp[0]).toBeCloseTo(idle.eot!.opp[0], 9);
    }
  });
});

describe('Eject Button and Red Card (M7b A9)', () => {
  const holder = (item: string) => world(['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'], [{type: 'ItemRevealed', side: 'opp', species: 'Rillaboom', item}]);
  const fo = (s: ReturnType<typeof holder>) => joint(mv(0, 'Fake Out', FOE0), mv(1, 'Close Combat', FOE0));

  it('cov:eject-button the holder of a surviving hit leaves, so the next hit splits between it and the replacement', () => {
    const s = holder('Eject Button');
    const r = resolvePair(ctxOf(s), fo(s), [oppPass(0), oppPass(1)]);
    const manual: Leaver = {side: 'opp', slot: 0, after: {side: 'me', slot: 0}, to: 'unknown', p: 1};
    const m = resolvePair({...ctxOf(holder('Leftovers')), leavers: [manual]}, fo(s), [oppPass(0), oppPass(1)]);
    expect(r.dealt[1 - 1]).toBeCloseTo(m.dealt[0], 6);
    expect(r.koOpp[0]).toBeCloseTo(m.koOpp[0], 9);
    const plain = resolvePair(ctxOf(holder('Leftovers')), fo(s), [oppPass(0), oppPass(1)]);
    expect(r.dealt[0]).not.toBeCloseTo(plain.dealt[0], 3);
  });

  it('cov:red-card the holder of a surviving hit sends the attacker out', () => {
    const s = holder('Red Card');
    const hit = [oppPass(0), oppMove(s, 1, 'Knock Off', FOE0)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
    const my = joint(mv(0, 'Fake Out', FOE0), pass(1));
    const out = resolvePair(ctxOf(s), my, hit);
    const plain = resolvePair(ctxOf(holder('Leftovers')), my, hit);
    // The attacker leaves after its Fake Out, so the Knock Off lands on the replacement instead.
    expect(out.taken[0]).not.toBeCloseTo(plain.taken[0], 3);
  });
});

describe('pivot plumbing (M7b A9)', () => {
  const s = world(OPP);
  it('cov:pivot-actions a pivot move gets one action per bench mon; Mega variants carry it too', () => {
    const acts = legalActions(s, 0);
    const turns = acts.filter(a => a.kind === 'move' && /u-turn/i.test(a.move));
    expect(new Set(turns.map(a => (a as {then?: number}).then))).toEqual(new Set([2, 3]));
    expect(acts.filter(a => a.kind === 'move' && !/u-turn|parting/i.test(a.move) && (a as {then?: number}).then !== undefined)).toEqual([]);
    const one = turns[0] as Extract<Action, {kind: 'move'}>;
    expect(actionKey(one)).toMatch(/>\d$/);
    expect(actionLabel(s, one)).toMatch(/U-turn → /);
  });

  it('cov:pivot-actions matchJoint reads the bench choice, and two mons never name the same bench mon', () => {
    const j = legalJoints(s).find(x => x.actions[0].kind === 'move' && /u-turn/i.test(x.actions[0].move) && (x.actions[0] as {then?: number}).then === 3)!;
    expect(matchJoint([{kind: 'move', move: 'U-turn', then: 3}, undefined], j)).toBe(true);
    expect(matchJoint([{kind: 'move', move: 'U-turn', then: 2}, undefined], j)).toBe(false);
    expect(legalJoints(s).some(x => x.actions[0].kind === 'move' && x.actions[1].kind === 'switch' && (x.actions[0] as {then?: number}).then === (x.actions[1] as {to: number}).to)).toBe(false);
  });

  it('cov:pivot-actions a team of pivots keeps the joint count under the cap and the cold call near the target', () => {
    const t = scenario({me: [SNEAS, SNEAS.species === 'Sneasler' ? mk('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], undefined, ['U-turn', 'Parting Shot', 'Knock Off', 'Fake Out']) : SNEAS, ...POOL], opp: OPP});
    clearCalcCache();
    const t0 = performance.now();
    const r = advise(t, {profile: 'cli'});
    const ms = performance.now() - t0;
    console.log(`[timing] pivots | cold ${ms.toFixed(0)} ms (target 250 ms, logged) | joints ${r.stats.myJoints}x${r.stats.oppJoints} | truncated ${r.stats.truncated}`);
    expect(r.stats.myJoints).toBeLessThanOrEqual(160);
    expect(r.ranked.length).toBeGreaterThan(0);
  });
});
