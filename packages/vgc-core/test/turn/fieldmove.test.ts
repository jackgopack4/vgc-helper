import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario, FOE0, FOE1, SELF} from './helpers';

/**
 * Weather and terrain changed by a move this turn (M7c C11). Showdown `data/moves.ts` at the pinned ref: Sunny Day :18432, Rain Dance :14693,
 * Defog :3477 (`clearTerrain`), Growth :7875; `sim/field.ts:46` and `:136` (the same weather or terrain fails).
 */
const SLOW = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Blaze'});
const GHOST = mkSet('Gholdengo', 'Modest', [0, 0, 0, 32, 0, 0]);
const RILLA = mkSet('Rillaboom', 'Adamant', [0, 32, 0, 0, 0, 0]);
const CHOMP = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]);
const OPP = ['Garchomp', 'Clefable', 'Incineroar', 'Gholdengo'];
const ev = (kind: string, value: string) => ({type: 'FieldChanged', kind, value});

describe('weather and terrain moves change the later hits of the turn (M7c C11)', () => {
  it('cov:field-move an opposing Sunny Day that goes first boosts my slower Fire move; the same sun already up changes nothing', () => {
    const s = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP});
    const sunny = oppMove(s, 0, 'Sunny Day', FOE0);
    const flame = joint(mv(0, 'Flamethrower', FOE1), pass(1));
    const base = resolvePair(ctxOf(s), flame, [oppPass(0), oppPass(1)]);
    const withSun = resolvePair(ctxOf(s), flame, [sunny, oppPass(1)]);
    expect(withSun.dealt[1] / base.dealt[1]).toBeGreaterThan(1.3);
    const up = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP, events: [ev('weather', 'sun')]});
    const a = resolvePair(ctxOf(up), flame, [oppPass(0), oppPass(1)]);
    const b = resolvePair(ctxOf(up), flame, [oppMove(up, 0, 'Sunny Day', FOE0), oppPass(1)]);
    expect(b.dealt[1]).toBeCloseTo(a.dealt[1], 6);
  });
  it('cov:field-move Rain Dance that goes first makes my slower Thunder hit more often', () => {
    const s = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP});
    const thunder = joint(mv(0, 'Thunder', FOE1), pass(1));
    const base = resolvePair(ctxOf(s), thunder, [oppPass(0), oppPass(1)]);
    const rain = resolvePair(ctxOf(s), thunder, [oppMove(s, 0, 'Rain Dance', FOE0), oppPass(1)]);
    expect(rain.dealt[1] / base.dealt[1]).toBeGreaterThan(1.3);
  });
  it('cov:field-move Defog clears the terrain before my slower Grass move, and nothing happens when no terrain is up', () => {
    const grassy = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP, events: [ev('terrain', 'grassy')]});
    const hammer = joint(mv(0, 'Wood Hammer', FOE1), pass(1));
    const kept = resolvePair(ctxOf(grassy), hammer, [oppPass(0), oppPass(1)]);
    const fogged = resolvePair(ctxOf(grassy), hammer, [oppMove(grassy, 0, 'Defog', FOE0), oppPass(1)]);
    expect(kept.dealt[1] / fogged.dealt[1]).toBeGreaterThan(1.15);
    const bare = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP});
    const a = resolvePair(ctxOf(bare), hammer, [oppPass(0), oppPass(1)]);
    const b = resolvePair(ctxOf(bare), hammer, [oppMove(bare, 0, 'Defog', FOE0), oppPass(1)]);
    expect(b.dealt[1]).toBeCloseTo(a.dealt[1], 6);
  });
  it('cov:field-move a terrain move that goes off sets the field the end-of-turn heal reads', () => {
    const s = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP, events: [{type: 'HpChanged', side: 'me', species: 'Incineroar', hpPct: 50}]});
    const plain = resolvePair(ctxOf(s), joint(mv(0, 'Protect', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    const grassy = resolvePair(ctxOf(s), joint(mv(0, 'Protect', SELF), pass(1)), [oppMove(s, 0, 'Grassy Terrain', FOE0), oppPass(1)]);
    expect(grassy.eot!.me[0]).toBeGreaterThan(plain.eot!.me[0] + 5);
  });
});

describe('Growth in sun (M7c C11)', () => {
  it('cov:growth gives +2 Attack and Special Attack in sun, +1 otherwise', () => {
    const t = (events: Record<string, unknown>[]) => {
      const s = scenario({me: [SLOW, GHOST, RILLA, CHOMP], opp: OPP, events});
      return resolvePair(ctxOf(s), joint(mv(0, 'Growth', SELF), pass(1)), [oppPass(0), oppPass(1)]).stages!.me[0];
    };
    expect(t([])).toMatchObject({atk: 1, spa: 1});
    expect(t([ev('weather', 'sun')])).toMatchObject({atk: 2, spa: 2});
  });
});
