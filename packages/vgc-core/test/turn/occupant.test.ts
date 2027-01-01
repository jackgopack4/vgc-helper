/**
 * Abilities that act on a slot or a side belong to the Pokémon that is there when the move goes off (engine fixes step 2):
 * switches come before every move, so the one that switches in counts and the one that left does not.
 */
import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, scenario, sw, FOE0, SIDE} from './helpers';

const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']});
const CHOMP = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Dragon Claw', 'Stealth Rock', 'Protect']});
const CAT = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Fake Out', 'Protect']});
const GIRAF = mkSet('Farigiraf', 'Modest', [32, 0, 0, 32, 0, 0], {ability: 'Armor Tail', moves: ['Protect']});
const FLUFF = mkSet('Maushold', 'Jolly', [32, 32, 0, 0, 0, 0], {ability: 'Friend Guard', moves: ['Protect']});
const WET = mkSet('Bellibolt', 'Bold', [32, 0, 32, 0, 0, 0], {ability: 'Damp', moves: ['Protect']});
const SLEEPER = mkSet('Whimsicott', 'Timid', [32, 0, 0, 0, 0, 32], {ability: 'Infiltrator', moves: ['Sleep Powder', 'Protect']});

const seen = (species: string, ability: string) => ({type: 'AbilityRevealed', side: 'opp', species, ability});
const OPP = ['Incineroar', 'Kingambit', 'Farigiraf'];
const giraf = seen('Farigiraf', 'Armor Tail');

describe('a priority blocker counts where it is when the move lands', () => {
  it('cov:armor-tail their Fake Out: my Farigiraf that switches in blocks it, the one that leaves does not', () => {
    const inn = scenario({me: [KING, CHOMP, GIRAF, CAT], opp: OPP});
    const fake = [oppMove(inn, 0, 'Fake Out', FOE0), oppPass(1)] as const;
    expect(resolvePair(ctxOf(inn), joint(pass(0), sw(1, 2)), fake).taken[0]).toBe(0);
    expect(resolvePair(ctxOf(inn), joint(pass(0), pass(1)), fake).taken[0]).toBeGreaterThan(0);
    const out = scenario({me: [KING, GIRAF, CHOMP, CAT], opp: OPP});
    const again = [oppMove(out, 0, 'Fake Out', FOE0), oppPass(1)] as const;
    expect(resolvePair(ctxOf(out), joint(pass(0), pass(1)), again).taken[0]).toBe(0);
    expect(resolvePair(ctxOf(out), joint(pass(0), sw(1, 2)), again).taken[0]).toBeGreaterThan(0);
  });

  it('cov:armor-tail my Fake Out: their Farigiraf that switches in blocks it, the one that leaves does not', () => {
    const fake = joint(mv(0, 'Fake Out', FOE0), pass(1));
    const inn = scenario({me: [CAT, KING, CHOMP, GIRAF], opp: OPP, events: [giraf]});
    expect(resolvePair(ctxOf(inn), fake, [oppPass(0), oppSwitch(inn, 1, 2)]).dealt[0]).toBeCloseTo(0, 9);
    expect(resolvePair(ctxOf(inn), fake, [oppPass(0), oppPass(1)]).dealt[0]).toBeGreaterThan(0);
    const out = scenario({me: [CAT, KING, CHOMP, GIRAF], opp: ['Incineroar', 'Farigiraf', 'Kingambit'], events: [giraf]});
    expect(resolvePair(ctxOf(out), fake, [oppPass(0), oppPass(1)]).dealt[0]).toBeCloseTo(0, 9);
    expect(resolvePair(ctxOf(out), fake, [oppPass(0), oppSwitch(out, 1, 2)]).dealt[0]).toBeGreaterThan(0);
    // A replacement that is not known yet blocks nothing.
    expect(resolvePair(ctxOf(out), fake, [oppPass(0), oppSwitch(out, 1, 'unknown')]).dealt[0]).toBeGreaterThan(0);
  });
});

describe('the other side-wide abilities follow the occupant too', () => {
  it('cov:friend-guard a Friend Guard partner that switches in cuts the damage', () => {
    const s = scenario({me: [KING, CHOMP, FLUFF, CAT], opp: OPP});
    const hit = [oppMove(s, 0, 'Flare Blitz', FOE0), oppPass(1)] as const;
    const with_ = resolvePair(ctxOf(s), joint(pass(0), sw(1, 2)), hit).taken[0];
    const without = resolvePair(ctxOf(s), joint(pass(0), pass(1)), hit).taken[0];
    expect(with_ / without).toBeCloseTo(0.75, 1);
  });

  it('cov:damp a Damp Pokémon that switches in stops my Explosion', () => {
    const boom = mkSet('Gengar', 'Timid', [0, 0, 0, 32, 0, 32], {moves: ['Explosion', 'Protect']});
    const s = scenario({me: [boom, CHOMP, WET, CAT], opp: OPP});
    const go = joint(mv(0, 'Explosion', {kind: 'spreadAll'}), sw(1, 2));
    expect(resolvePair(ctxOf(s), go, [oppPass(0), oppPass(1)]).koMe[0]).toBe(0);
  });

  it('cov:sweet-veil a Sweet Veil partner that switches in keeps the target awake', () => {
    const s = scenario({me: [SLEEPER, CHOMP, KING, CAT], opp: ['Kingambit', 'Garchomp', 'Slurpuff'], events: [seen('Slurpuff', 'Sweet Veil')]});
    const powder = joint(mv(0, 'Sleep Powder', FOE0), pass(1));
    const head = oppMove(s, 0, 'Iron Head', FOE0);
    const asleep = resolvePair(ctxOf(s), powder, [head, oppPass(1)]).taken[0];
    const veiled = resolvePair(ctxOf(s), powder, [head, oppSwitch(s, 1, 2)]).taken[0];
    // Sleep Powder hits 75% of the time, so without Sweet Veil the Iron Head is mostly lost.
    expect(veiled).toBeGreaterThan(asleep * 2);
  });

  it('cov:magic-bounce a Magic Bounce Pokémon that switches in sends Stealth Rock back', () => {
    const s = scenario({me: [CHOMP, KING, CAT, GIRAF], opp: ['Garchomp', 'Rillaboom', 'Hatterene'], events: [seen('Hatterene', 'Magic Bounce')]});
    const rocks = joint(mv(0, 'Stealth Rock', SIDE), pass(1));
    const plain = resolvePair(ctxOf(s), rocks, [oppPass(0), oppPass(1)]).hazardValue ?? 0;
    const bounced = resolvePair(ctxOf(s), rocks, [oppPass(0), oppSwitch(s, 1, 2)]).hazardValue ?? 0;
    expect(plain).toBeGreaterThan(0);
    expect(bounced).toBeLessThan(0);
  });
});
