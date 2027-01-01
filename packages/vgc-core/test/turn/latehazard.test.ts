import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {ctxOf, joint, mkSet, oppMove, oppPass, pass, scenario, FOE0, FOE1, SIDE} from './helpers';
import type {Action, TargetRef} from '../../src';

/**
 * Hazards laid earlier in the turn (M7c C11). A mon that comes in mid-turn (a pivot or a forced switch) meets the hazards that a foe
 * set before the exit, not only the ones up at the start. Mechanics: `data/moves.ts` Stealth Rock :17821-17846, Toxic Spikes :19756-19790.
 */
const SNEAS = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['U-turn', 'Close Combat', 'Protect', 'Stealth Rock']});
const KING = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]);
const ZARD = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32]);
const CHOMP = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]);
const then = (slot: 0 | 1, move: string, target: TargetRef, to: number): Action => ({kind: 'move', slot, move, target, then: to});

describe('hazards laid earlier this turn hurt a mid-turn replacement (M7c C11)', () => {
  const s = scenario({me: [SNEAS, KING, ZARD, CHOMP], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo']});
  // Rillaboom takes the U-turn: a Garchomp that moves has Mega Evolved out of Rough Skin, one that passes has not.
  const pivotKing = joint(pass(0), then(1, 'U-turn', FOE1, 2));
  it('cov:stealth-rock a foe that sets Stealth Rock before my slower pivot leaves hits the replacement on arrival', () => {
    const rocks = resolvePair(ctxOf(s), pivotKing, [oppMove(s, 0, 'Stealth Rock', SIDE), oppPass(1)]);
    const none = resolvePair(ctxOf(s), pivotKing, [oppPass(0), oppPass(1)]);
    // Charizard takes 50% from Stealth Rock; Kingambit is slower than every foe here, so the rocks are up before it leaves.
    expect(rocks.taken[1] - none.taken[1]).toBeGreaterThan(45);
  });
  it('cov:stealth-rock a setter that is slower than the pivot adds nothing for that turn', () => {
    const fast = joint(then(0, 'U-turn', FOE0, 2), pass(1));
    const slowFoe = scenario({me: [SNEAS, KING, ZARD, CHOMP], opp: ['Kingambit', 'Rillaboom', 'Incineroar', 'Gholdengo']});
    const rocks = resolvePair(ctxOf(slowFoe), fast, [oppMove(slowFoe, 0, 'Stealth Rock', SIDE), oppPass(1)]);
    const none = resolvePair(ctxOf(slowFoe), fast, [oppPass(0), oppPass(1)]);
    expect(rocks.taken[0] - none.taken[0]).toBeLessThan(5);
  });
  it('cov:toxic-spikes a setter that acts first poisons a grounded replacement', () => {
    const toGarchomp = joint(pass(0), then(1, 'U-turn', FOE0, 3));
    const tspikes = resolvePair(ctxOf(s), toGarchomp, [oppMove(s, 0, 'Toxic Spikes', SIDE), oppPass(1)]);
    const none = resolvePair(ctxOf(s), toGarchomp, [oppPass(0), oppPass(1)]);
    expect(tspikes.statusValue).toBeLessThan(none.statusValue - 1);
  });
});
