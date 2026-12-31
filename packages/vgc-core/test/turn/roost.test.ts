import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Roost removes the Flying type for the turn (M7c C12e). Showdown `data/moves.ts:15441-15461` (heal 1/2, `onType` drops Flying);
 * `sim/pokemon.ts:2166` (empty types become Normal); `sim/battle-actions.ts:1260-1267` (the heal fails at full HP, so no volatile);
 * `sim/pokemon.ts:2179-2182` (Levitate and Air Balloon). The Champions mod has no Roost override. Charizard (Fire/Flying) is faster than
 * Rillaboom, or slower than Sneasler where the test says so; the foe's Earth Power hits my slot 0.
 */
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const OPP = ['Rillaboom', 'Incineroar', 'Sneasler', 'Gholdengo'];
const hurt = (events: Record<string, unknown>[], mine: ReturnType<typeof mv>, opts: {slow?: boolean; item?: string} = {}) => {
  const zard = mkSet('Charizard', opts.slow ? 'Brave' : 'Timid', [0, 0, 0, 32, 0, opts.slow ? 0 : 32], {moves: ['Roost', 'Protect'], ...(opts.item ? {item: opts.item} : {})});
  const s = scenario({me: [zard, KING, KING, KING], opp: OPP, oppLead: opts.slow ? [2, 1] : [0, 1], events});
  return resolvePair(ctxOf(s), joint(mine, pass(1)), [oppMove(s, 0, 'Earth Power', {kind: 'foe', slot: 0}), oppPass(1)]).taken[0];
};
const half = [{type: 'HpChanged', side: 'me', species: 'Charizard', hpPct: 50}];

describe('Roost removes Flying for the turn (M7c C12e)', () => {
  it('cov:roost a Ground hit after Roost hits the Roost user', () => {
    expect(hurt(half, pass(0))).toBeCloseTo(0, 6);
    expect(hurt(half, mv(0, 'Roost', SELF))).toBeGreaterThan(5);
  });
  it('a Ground hit before Roost does not', () => {
    expect(hurt(half, mv(0, 'Roost', SELF), {slow: true})).toBeCloseTo(0, 6);
  });
  it('a full-HP Roost keeps Flying', () => {
    expect(hurt([], mv(0, 'Roost', SELF))).toBeCloseTo(0, 6);
  });
  it('a Roost user with Air Balloon stays immune', () => {
    expect(hurt(half, mv(0, 'Roost', SELF), {item: 'Air Balloon'})).toBeCloseTo(0, 6);
  });
});
