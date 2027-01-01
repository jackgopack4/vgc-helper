import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {berryTail} from '../../src/turn/order';
import {FOE0, ctxOf, joint, mkSet, oppMove, pass, scenario} from './helpers';

/** Sitrus Berry between two hits on one holder heals only when the hit that lands first takes it to half or less. */
const holder = (item?: string) => mkSet('Farigiraf', 'Relaxed', [32, 0, 20, 0, 14, 0], {item, moves: ['Protect']});
const rest = ['Sylveon', 'Kingambit', 'Sneasler'].map(s => mkSet(s, 'Hardy', [32, 0, 0, 0, 0, 0]));
/** Volcarona is the faster and lighter hitter, Incineroar the slower and heavier one. */
const ko = (item: string | undefined, trickRoom = false) => {
  const s = scenario({me: [holder(item), ...rest], opp: ['Incineroar', 'Volcarona', 'Rillaboom', 'Garchomp']});
  if (trickRoom) s.field.trickRoom = {turnsLeft: 3} as never;
  return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Throat Chop', FOE0), oppMove(s, 1, 'Struggle Bug', {kind: 'spreadFoes'})]).koMe[0];
};

describe('Sitrus Berry between two hits', () => {
  it('cov:sitrus knocks out only past the heal when the first hit reaches the threshold', () => {
    // 60 then 45 of 100 HP: the berry heals to 65. 40 then 65: it was not eaten in time.
    expect(berryTail(100, 50, 25, [60, 60], [45, 45])).toBe(0);
    expect(berryTail(100, 50, 25, [40, 40], [65, 65])).toBe(1);
    // A first hit that takes all the HP is not healed.
    expect(berryTail(60, 50, 25, [60, 60], [1, 1])).toBe(1);
    // Half of the first hit's rolls reach the threshold.
    expect(berryTail(100, 50, 25, [40, 60], [55, 55])).toBeCloseTo(0.25, 9);
  });

  // Their Speed is not known, so each order has some weight: the berry counts only for the share where the heavy hit is first.
  it('cov:sitrus hardly helps when the light hit most likely lands first', () => {
    const bare = ko(undefined), held = ko('Sitrus Berry');
    expect(bare).toBeGreaterThan(0.2);
    expect(held).toBeGreaterThan(0.75 * bare);
    expect(held).toBeLessThan(bare);
  });

  it('cov:sitrus mostly saves the holder when the heavy hit most likely lands first', () => {
    expect(ko('Sitrus Berry', true)).toBeLessThan(0.25 * ko(undefined, true));
  });
});
