import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, FOE1, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Limit tests (M7c C12a). Each registry entry that is `partial` at or above the gate names a `limit` tag (`lim:<id>`).
 * The test with that tag asserts that the stated limit still holds. When a later change removes the limit, the test
 * fails and the registry note has to change with it. Do not loosen these: change the note, then the test.
 */
const OPP = ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'];
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const IDLE = [oppPass(0), oppPass(1)] as const;
const pair = (me: ReturnType<typeof mkSet>[], a: ReturnType<typeof mv>, b: ReturnType<typeof mv>, events: Record<string, unknown>[] = [], opp = OPP) => {
  const s = scenario({me, opp, events});
  return resolvePair(ctxOf(s), joint(a, b), IDLE);
};

describe('limits that the registry states (M7c C12a)', () => {
  it('lim:secondary-def-drop a Special Defense drop from a secondary does not raise a later hit this turn', () => {
    const fast = mkSet('Gardevoir', 'Timid', [0, 0, 0, 32, 0, 32], {moves: ['Earth Power', 'Protect']});
    const slow = mkSet('Gholdengo', 'Modest', [0, 0, 0, 32, 0, 0], {moves: ['Make It Rain', 'Protect']});
    const me = [fast, slow, KING, KING];
    const both = pair(me, mv(0, 'Earth Power', FOE0), mv(1, 'Make It Rain', FOE0));
    const first = pair(me, mv(0, 'Earth Power', FOE0), pass(1));
    const second = pair(me, pass(0), mv(1, 'Make It Rain', FOE0));
    expect(first.dealt[0]).toBeGreaterThan(1);
    // A raised Special Defense would make the second hit weaker, not stronger, for the target; the drop makes it stronger: the sum must not grow.
    expect(both.dealt[0]).toBeLessThanOrEqual(first.dealt[0] + second.dealt[0] + 1e-6);
    expect(both.stages!.opp[0].spd).toBeLessThan(0);
  });

  it('lim:unknown-replacement a foe pivot sends my later hit at an unknown mon: a bench item that is known is not read for it', () => {
    const me = [mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']}), mkSet('Conkeldurr', 'Adamant', [32, 32, 0, 0, 0, 0]), mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32])];
    const run = (events: Record<string, unknown>[]) => {
      const s = scenario({me, opp: OPP, events});
      return resolvePair(ctxOf(s), joint(mv(0, 'Iron Head', FOE0), pass(1)), [oppMove(s, 0, 'U-turn', FOE0), oppPass(1)]);
    };
    const bare = run([]);
    const helmet = run([{type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Rocky Helmet'}, {type: 'ItemRevealed', side: 'opp', species: 'Gholdengo', item: 'Rocky Helmet'}]);
    expect(bare.dealt[0]).toBeGreaterThan(1);
    expect(helmet.taken[0]).toBeCloseTo(bare.taken[0], 6);
  });

  it('lim:knock-off-later-hit the later hit sees the item gone in the calc, but a Rocky Helmet still hurts a contact hit after Knock Off', () => {
    const slow = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']});
    const fast = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Knock Off', 'Protect']});
    const me = [fast, slow, KING, KING];
    const helmet = [{type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Rocky Helmet'}];
    const opp = ['Garchomp', 'Incineroar', 'Rillaboom', 'Gholdengo'];
    const both = pair(me, mv(0, 'Knock Off', FOE0), mv(1, 'Iron Head', FOE0), helmet, opp);
    const alone = pair(me, pass(0), mv(1, 'Iron Head', FOE0), helmet, opp);
    expect(alone.taken[1]).toBeGreaterThan(1);
    expect(both.taken[1]).toBeCloseTo(alone.taken[1], 6);
  });

  it('lim:encore-effect a Protect that Encore makes the foe repeat does not block my slower partner\'s hit', () => {
    const user = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Encore', 'Protect']});
    const slow = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']});
    const events = [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Protect'}, {type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Intimidate'}, {type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Sitrus Berry'}];
    const s = scenario({me: [user, slow, KING, KING], opp: OPP, oppLead: [1, 0], events});
    const run = (a: ReturnType<typeof mv>) => resolvePair(ctxOf(s), joint(a, mv(1, 'Iron Head', FOE0)), [oppMove(s, 0, 'Knock Off', {kind: 'foe', slot: 1}), oppPass(1)]).dealt[0];
    expect(run(pass(0))).toBeGreaterThan(1);
    expect(run(mv(0, 'Encore', FOE0))).toBeCloseTo(run(pass(0)), 6);
  });

  it('lim:speed-drop-order Icy Wind does not let a slower partner move first in the same turn', () => {
    const wind = mkSet('Sneasler', 'Jolly', [0, 0, 0, 0, 0, 32], {moves: ['Icy Wind', 'Protect']});
    const slide = mkSet('Tyranitar', 'Adamant', [0, 32, 0, 0, 0, 16], {moves: ['Rock Slide', 'Protect']});
    // Rock Slide can flinch Garchomp only if Tyranitar moves first: unboosted Garchomp is always faster, at -1 it is slower.
    const taken = (a: ReturnType<typeof mv>, b: ReturnType<typeof mv>, events: Record<string, unknown>[] = []) => {
      const s = scenario({me: [wind, slide, KING, KING], opp: ['Garchomp', 'Incineroar', 'Rillaboom', 'Gholdengo'], events});
      return resolvePair(ctxOf(s), joint(a, b), [oppMove(s, 0, 'Dragon Claw', {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    };
    const hit = mv(1, 'Rock Slide', FOE0), windy = mv(0, 'Icy Wind', FOE0);
    const slowed = [{type: 'StatChanged', side: 'opp', species: 'Garchomp', stat: 'spe', delta: -1}];
    expect(taken(pass(0), pass(1))).toBeGreaterThan(5);
    expect(taken(pass(0), hit, slowed)).toBeLessThan(taken(pass(0), pass(1), slowed) - 0.5);
    expect(taken(windy, hit)).toBeCloseTo(taken(windy, pass(1)), 6);
  });

  it('lim:status-this-turn a faster Will-O-Wisp does not boost a Guts holder, and paralysis does not reorder the turn', () => {
    // Guts: the burn neither halves the hit (Champions scripts.ts:460-464) nor raises it; the resolver leaves it as it was.
    const guts = [{type: 'AbilityRevealed', side: 'opp', species: 'Conkeldurr', ability: 'Guts'}];
    const run = (m: string | null) => {
      const user = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: [m ?? 'Protect', 'Protect']});
      const s = scenario({me: [user, KING, KING, KING], opp: ['Conkeldurr', 'Incineroar', 'Rillaboom', 'Gholdengo'], events: guts});
      return resolvePair(ctxOf(s), joint(m ? mv(0, m, FOE0) : pass(0), pass(1)), [oppMove(s, 0, 'Knock Off', {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    };
    expect(run(null)).toBeGreaterThan(5);
    expect(run('Will-O-Wisp')).toBeCloseTo(run(null), 6);
  });

  it('lim:ancient-power-boost the 10% all-stat boost of Ancient Power is not valued', () => {
    const user = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Ancient Power', 'Protect']});
    const o = pair([user, KING, KING, KING], mv(0, 'Ancient Power', FOE0), pass(1));
    expect(o.dealt[0]).toBeGreaterThan(1);
    expect(Object.values(o.stages?.me[0] ?? {}).every(v => !v)).toBe(true);
  });

  it('lim:screen-breaker-later Psychic Fangs breaks the screen for its own hit only: a later hit still meets it', () => {
    const fast = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Psychic Fangs', 'Protect']});
    const slow = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']});
    const me = [fast, slow, KING, KING];
    const reflect = [{type: 'FieldChanged', kind: 'reflect', value: true, side: 'opp'}];
    const both = pair(me, mv(0, 'Psychic Fangs', FOE0), mv(1, 'Iron Head', FOE0), reflect);
    const first = pair(me, mv(0, 'Psychic Fangs', FOE0), pass(1), reflect);
    const second = pair(me, pass(0), mv(1, 'Iron Head', FOE0), reflect);
    expect(second.dealt[0]).toBeGreaterThan(1);
    expect(both.dealt[0]).toBeLessThanOrEqual(first.dealt[0] + second.dealt[0] + 1e-6);
  });

  it('lim:yawn-flat Yawn is worth the same flat value on a target that is nearly fainted', () => {
    const user = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Yawn', 'Protect']});
    const val = (hp: number) => pair([user, KING, KING, KING], mv(0, 'Yawn', FOE0), pass(1), [{type: 'HpChanged', side: 'opp', species: 'Rillaboom', hpPct: hp}]).statusValue;
    expect(val(100)).toBeGreaterThan(10);
    expect(val(10)).toBeCloseTo(val(100), 6);
  });
});
void FOE1; void SELF; void oppMove;
