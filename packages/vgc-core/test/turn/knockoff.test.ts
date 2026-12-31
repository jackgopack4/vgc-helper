import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario} from './helpers';

/**
 * Knock Off before a later hit (M7c C12c). Showdown `data/moves.ts:9982` (`onAfterHit`: `target.takeItem()`); `sim/pokemon.ts:1874` runs
 * `TakeItem`; Sticky Hold `data/abilities.ts:4633` also names Knock Off. In `sim-mechanics.json` (Champions mod at the pinned ref) the legal
 * items with an `onTakeItem` hook are the Mega Stones. A later hit sees the target without its item.
 */
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const OPP = ['Garchomp', 'Incineroar', 'Rillaboom', 'Gholdengo'];
const vest = (species: string) => ({type: 'ItemRevealed', side: 'opp', species, item: 'Assault Vest'});
const FAST = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Knock Off', 'Protect']});
const SPEC = mkSet('Gholdengo', 'Modest', [0, 0, 0, 32, 0, 0], {moves: ['Make It Rain', 'Protect']});
const SLOW = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Knock Off', 'Protect']});

const dealt = (me: ReturnType<typeof mkSet>[], a: ReturnType<typeof mv>, b: ReturnType<typeof mv>, events: Record<string, unknown>[], opp = OPP) => {
  const s = scenario({me, opp, events});
  return resolvePair(ctxOf(s), joint(a, b), [oppPass(0), oppPass(1)]).dealt[0];
};

describe('Knock Off takes the item before a later hit (M7c C12c)', () => {
  it('cov:knock-off an Assault Vest knocked off first raises the later special hit', () => {
    const me = [FAST, SPEC, KING, KING], ev = [vest('Garchomp')];
    const both = dealt(me, mv(0, 'Knock Off', FOE0), mv(1, 'Make It Rain', FOE0), ev);
    const first = dealt(me, mv(0, 'Knock Off', FOE0), pass(1), ev);
    const second = dealt(me, pass(0), mv(1, 'Make It Rain', FOE0), ev);
    expect(second).toBeGreaterThan(1);
    expect(both).toBeGreaterThan(first + second + 1);
  });

  it('a slower Knock Off changes nothing for the faster hit', () => {
    const me = [SPEC, SLOW, KING, KING], ev = [vest('Garchomp')];
    const both = dealt(me, mv(0, 'Make It Rain', FOE0), mv(1, 'Knock Off', FOE0), ev);
    const first = dealt(me, mv(0, 'Make It Rain', FOE0), pass(1), ev);
    const second = dealt(me, pass(0), mv(1, 'Knock Off', FOE0), ev);
    expect(both).toBeCloseTo(first + second, 6);
  });

  it('Sticky Hold blocks the removal', () => {
    const me = [FAST, SPEC, KING, KING];
    const opp = ['Swalot', 'Incineroar', 'Rillaboom', 'Gholdengo'];
    const ev = [vest('Swalot'), {type: 'AbilityRevealed', side: 'opp', species: 'Swalot', ability: 'Sticky Hold'}];
    const both = dealt(me, mv(0, 'Knock Off', FOE0), mv(1, 'Make It Rain', FOE0), ev, opp);
    const first = dealt(me, mv(0, 'Knock Off', FOE0), pass(1), ev, opp);
    const second = dealt(me, pass(0), mv(1, 'Make It Rain', FOE0), ev, opp);
    expect(second).toBeGreaterThan(1);
    expect(both).toBeLessThanOrEqual(first + second + 1e-6);
  });

  it('a Mega Stone cannot be knocked off, Mega Evolved or not', () => {
    const me = [FAST, SPEC, KING, KING];
    const stone = [{type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Garchompite'}];
    const both = dealt(me, mv(0, 'Knock Off', FOE0), mv(1, 'Make It Rain', FOE0), stone);
    const first = dealt(me, mv(0, 'Knock Off', FOE0), pass(1), stone);
    const second = dealt(me, pass(0), mv(1, 'Make It Rain', FOE0), stone);
    expect(second).toBeGreaterThan(1);
    expect(both).toBeLessThanOrEqual(first + second + 1e-6);
  });
});
