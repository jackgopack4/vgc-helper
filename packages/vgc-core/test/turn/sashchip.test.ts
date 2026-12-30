import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

// Sash and Sturdy hold only from full HP (M7c C10): a holder that already paid for Life Orb or recoil this turn is not at full HP.
const mine = (item: string, moves: string[]) => mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Sturdy', item, moves});
const KING = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const koMe = (item: string, move: string): number => {
  const s = scenario({me: [mine(item, [move, 'Protect']), KING, mine('Leftovers', ['Protect']), mine('Leftovers', ['Protect'])], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']});
  const eq = oppMove(s, 0, 'Earthquake', FOE0);
  return resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [eq, oppPass(1)]).koMe[0];
};

describe('Sturdy and Focus Sash read the HP of this turn (M7c C10)', () => {
  // Sludge Bomb makes no contact, so Garchomp's Rough Skin does not chip the holder.
  it('cov:sash a Sturdy holder that outspeeds and hits with Life Orb is no longer at full HP when Earthquake lands', () => {
    expect(koMe('Leftovers', 'Sludge Bomb')).toBe(0); // Sturdy holds from full HP
    expect(koMe('Life Orb', 'Sludge Bomb')).toBeGreaterThan(0.3);
  });
  it('cov:sash a recoil move spends the Sturdy hold the same way', () => {
    const cc = koMe('Leftovers', 'Close Combat'); // contact only: Rough Skin may chip, there is no recoil
    expect(koMe('Leftovers', 'Wild Charge')).toBeGreaterThan(cc + 0.1);
  });
});
