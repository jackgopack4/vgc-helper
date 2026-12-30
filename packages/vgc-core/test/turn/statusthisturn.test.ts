import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * A status that lands this turn changes the slower target's turn (M7c C12b). Champions: sleep never lets the mon move on the try it
 * falls asleep (`champions/conditions.ts:23`), paralysis stops 1/8 of the moves (`:5`), burn halves a Physical hit (`scripts.ts:460-464`).
 * Each test reads what the slower foe at opp slot 0 does to my slot 1, with and without my faster status move.
 */
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const user = (m: string, nature = 'Jolly', speed = 32) => mkSet('Sneasler', nature as 'Jolly', [0, 32, 0, 0, 0, speed], {moves: [m, 'Protect']});
const FOES = ['Incineroar', 'Garchomp', 'Rillaboom', 'Gholdengo'];

const taken = (move: string | null, foeMove: string, opts: {me?: ReturnType<typeof mkSet>; opp?: string[]; events?: Record<string, unknown>[]} = {}) => {
  const me = opts.me ?? user(move ?? 'Protect');
  const s = scenario({me: [me, KING, KING, KING], opp: opts.opp ?? FOES, events: opts.events ?? []});
  const mine = move ? mv(0, move, FOE0) : pass(0);
  return resolvePair(ctxOf(s), joint(mine, pass(1)), [oppMove(s, 0, foeMove, {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
};

describe('a faster status changes the slower target\'s turn (M7c C12b)', () => {
  it('cov:sleeppowder a faster Sleep Powder cuts the slower foe\'s damage to the 25% that miss (75% accuracy)', () => {
    const base = taken(null, 'Knock Off');
    expect(base).toBeGreaterThan(5);
    expect(taken('Sleep Powder', 'Knock Off') / base).toBeCloseTo(0.25, 1);
  });

  it('a slower Sleep Powder changes nothing', () => {
    const slow = mkSet('Conkeldurr', 'Brave', [32, 32, 0, 0, 0, 0], {moves: ['Sleep Powder', 'Protect']});
    const opp = ['Garchomp', 'Incineroar', 'Rillaboom', 'Gholdengo'];
    expect(taken('Sleep Powder', 'Knock Off', {me: slow, opp})).toBeCloseTo(taken(null, 'Knock Off', {me: slow, opp}), 6);
  });

  it('a Grass target, an Overcoat target, a Lum Berry holder and a target on Electric Terrain keep acting', () => {
    const base = (opts: Parameters<typeof taken>[2]) => taken(null, 'Knock Off', opts);
    const grass = ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'];
    expect(taken('Sleep Powder', 'Knock Off', {opp: grass})).toBeCloseTo(base({opp: grass}), 6);
    const coat = [{type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Overcoat'}];
    expect(taken('Sleep Powder', 'Knock Off', {events: coat})).toBeCloseTo(base({events: coat}), 6);
    const lum = [{type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Lum Berry'}];
    expect(taken('Hypnosis', 'Knock Off', {events: lum})).toBeCloseTo(base({events: lum}), 6);
    const terrain = [{type: 'FieldChanged', kind: 'terrain', value: 'Electric'}];
    expect(taken('Hypnosis', 'Knock Off', {events: terrain})).toBeCloseTo(base({events: terrain}), 6);
  });

  it('cov:thunderwave a faster Thunder Wave takes 1/8 of the slower foe\'s moves (90% accuracy)', () => {
    const base = taken(null, 'Knock Off');
    expect(taken('Thunder Wave', 'Knock Off') / base).toBeCloseTo(1 - 0.9 / 8, 2);
  });

  it('cov:willowisp a faster Will-O-Wisp halves a slower physical hit and leaves a special hit alone', () => {
    const opp = ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo']; // Incineroar is Fire and cannot burn; Garchomp may outspeed Sneasler
    const phys = taken('Will-O-Wisp', 'Knock Off', {opp}) / taken(null, 'Knock Off', {opp});
    expect(phys).toBeCloseTo(1 - 0.85 / 2, 1);
    expect(taken('Will-O-Wisp', 'Giga Drain', {opp})).toBeCloseTo(taken(null, 'Giga Drain', {opp}), 6);
    expect(taken('Will-O-Wisp', 'Knock Off')).toBeCloseTo(taken(null, 'Knock Off'), 6);
  });
});
