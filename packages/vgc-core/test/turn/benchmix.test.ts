import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * M7c C10: the replacement of my own Eject Button is a choice, so it is the best bench mon; a random replacement
 * (Roar, Dragon Tail, Red Card) is read bench mon by bench mon, each with its own HP, item and status.
 */
const INC = (item?: string) => mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {item, moves: ['Fake Out', 'Knock Off', 'Protect', 'Flare Blitz']});
const RILLA = mkSet('Rillaboom', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Grassy Glide', 'Protect']});
const BAS = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const CONK = (item?: string) => mkSet('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0], {item, moves: ['Protect']});
const GARDE = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Protect']});
const OPP = ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'];
const low = (species: string) => ({type: 'HpChanged', side: 'me', species, hpPct: 10});

describe('Eject Button on my side picks the replacement (M7c C10)', () => {
  const run = (bench: ReturnType<typeof CONK>[]) => {
    const s = scenario({me: [INC('Eject Button'), RILLA, ...bench], opp: OPP, events: [low('Basculegion')]});
    return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppMove(s, 1, 'Knock Off', FOE0)]);
  };
  it('cov:eject-button a nearly fainted first bench mon is skipped for a healthy one, whatever the team order', () => {
    const a = run([BAS, CONK()]);
    const b = run([CONK(), BAS]);
    expect(a.koMe[0]).toBeCloseTo(b.koMe[0], 9);
    expect(a.taken[0]).toBeCloseTo(b.taken[0], 6);
    // The follow-up Knock Off must not land on the 10% mon: its knock-out chance would be near 1.
    expect(a.koMe[0]).toBeLessThan(0.5);
  });
});

describe('a random replacement is read bench mon by bench mon (M7c C10)', () => {
  const run = (bench: [ReturnType<typeof CONK>, ReturnType<typeof CONK>]) => {
    const s = scenario({me: [INC(), RILLA, ...bench], opp: OPP, events: [{type: 'HpChanged', side: 'me', species: 'Conkeldurr', hpPct: 60}]});
    return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Roar', FOE0), oppPass(1)]);
  };
  it("cov:force-switch each bench mon's own Leftovers counts, so the team order does not change the end of turn", () => {
    const a = run([CONK('Leftovers'), GARDE]);
    const b = run([GARDE, CONK('Leftovers')]);
    expect(a.eot!.me[0]).toBeCloseTo(b.eot!.me[0], 6);
    const none = run([CONK(), GARDE]);
    expect(a.eot!.me[0]).toBeGreaterThan(none.eot!.me[0] + 1);
  });
});
