import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Encore replaces the move, and the replaced move's effect is added (M7c C12d). Champions `moves.ts:289` Encore `onStart` (`changeAction`
 * unless Mental Herb). The repeated move runs through `resolvePair` alone, so accuracy, P(acts), the Protect chain and self-move
 * effects come from the existing paths. The user is faster; the foe at opp slot 0 chose Knock Off at my slot 1.
 */
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const FAST = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Encore', 'Protect']});
const OPP = ['Incineroar', 'Garchomp', 'Rillaboom', 'Gholdengo'];
const reveal = [{type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Intimidate'}, {type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Sitrus Berry'}];
const used = (move: string, target?: string) => [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move, ...(target ? {target} : {})}, ...reveal];

const run = (events: Record<string, unknown>[], encore: boolean, chosen = 'Knock Off') => {
  const s = scenario({me: [FAST, KING, KING, KING], opp: OPP, events});
  return resolvePair(ctxOf(s), joint(encore ? mv(0, 'Encore', FOE0) : pass(0), pass(1)), [oppMove(s, 0, chosen, {kind: 'foe', slot: 1}), oppPass(1)]);
};

describe('Encore adds the repeated move (M7c C12d)', () => {
  it('cov:encore-lock Encore on a target that last used Protect: the attack is gone and nothing is added', () => {
    const o = run(used('Protect'), true);
    expect(run(used('Protect'), false).taken[1]).toBeGreaterThan(5);
    expect(o.taken[1]).toBeLessThan(0.5);
    expect(o.taken[0]).toBeLessThan(0.5);
    expect(o.stages?.opp[0].atk ?? 0).toBeCloseTo(0, 9);
  });

  it('cov:encore-lock Encore on a target whose last move was an attack: it lands at the old target', () => {
    const at0 = run(used('Flare Blitz', 'Sneasler'), true);
    expect(at0.taken[0]).toBeGreaterThan(5);
    expect(at0.taken[1]).toBeLessThan(1);
    const at1 = run(used('Flare Blitz', 'Kingambit'), true);
    expect(at1.taken[1]).toBeGreaterThan(5);
    expect(at1.taken[0]).toBeLessThan(1);
    // No known target: 50/50 over the foe slots.
    const unk = run(used('Flare Blitz'), true);
    expect(unk.taken[0]).toBeGreaterThan(1);
    expect(unk.taken[0]).toBeCloseTo(unk.taken[1] * (at0.taken[0] / at1.taken[1]), 0);
  });

  it('cov:encore-lock Encore on a setup move adds the stage', () => {
    const o = run(used('Swords Dance'), true);
    expect(o.stages?.opp[0].atk ?? 0).toBeGreaterThan(1.5);
    expect(run(used('Swords Dance'), false).stages?.opp[0].atk ?? 0).toBeCloseTo(0, 9);
  });
});
