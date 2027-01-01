import {describe, expect, it} from 'vitest';
import {candidatesOf} from '../../src/infer/query';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, FOE1, SELF, SIDE, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/** M7c C3: resolver fixes. Every test here fails on a90fdf4. */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], item?: string, moves = ['Protect']) =>
  mkSet(species, nature, sp, {item, moves});
const G = (item?: string) => mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], item, ['Moonblast', 'Protect']);
const POOL = [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0])];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const team = (lead: ReturnType<typeof mk>) => [lead, ...[...POOL, G()].filter(p => p.species !== lead.species).slice(0, 3)];
const world = (lead: ReturnType<typeof mk>, opp = OPP, events: Record<string, unknown>[] = []) =>
  scenario({me: [lead, ...POOL], opp, events});

describe('M7c C3 Sash and Sturdy in koBefore', () => {
  it('cov:sash a full-HP Focus Sash holder cannot be KOd before it acts by one single hit', () => {
    const run = (item?: string) => {
      const s = world(G(item));
      return resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)]);
    };
    const sash = run('Focus Sash'), plain = run(undefined);
    expect(plain.koBefore.me[0]).toBeGreaterThan(0.01);
    expect(sash.koBefore.me[0]).toBe(0);
  });
});

describe('M7c C3 powder immunity', () => {
  const GP = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Sleep Powder', 'Protect']});
  const val = (t: 0 | 1, move = 'Sleep Powder') => {
    const s = scenario({me: [GP, ...POOL], opp: OPP});
    return resolvePair(ctxOf(s), joint(mv(0, move, t === 0 ? FOE0 : FOE1), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
  };
  it('cov:powder-immunity Sleep Powder is worth nothing into a Grass type and still worth something into a non-Grass one', () => {
    expect(val(0)).toBeGreaterThan(0);
    expect(val(1)).toBe(0);
  });
});

describe('M7c C3 guards and Fake Out', () => {
  const Q = mkSet('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Quick Guard', 'Protect']});
  const FO = ['Incineroar', 'Basculegion', 'Garchomp', 'Sneasler'];
  const taken1 = (fakeOut: boolean) => {
    const s = scenario({me: [Q, POOL[0], POOL[1], POOL[2]], opp: FO});
    const o0 = fakeOut ? oppMove(s, 0, 'Fake Out', FOE0) : oppPass(0);
    return resolvePair(ctxOf(s), joint(mv(0, 'Quick Guard', SIDE), pass(1)), [o0, oppMove(s, 1, 'Aqua Jet', FOE1)]);
  };
  it('cov:quick-guard a faster foe\'s Fake Out flinches the Quick Guard user, so the guard fails', () => {
    expect(taken1(false).taken[1]).toBe(0);
    expect(taken1(true).taken[1]).toBeGreaterThan(0);
  });
});

describe('M7c C3 opponent spread moves hit their own partner', () => {
  const ally = (partner: string) => {
    const s = scenario({me: [G(), ...POOL], opp: ['Garchomp', partner, 'Incineroar', 'Sneasler']});
    return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)]);
  };
  it('cov:ally-spread an opponent Earthquake damages a grounded partner and spares a Flying one', () => {
    expect(ally('Rillaboom').dealt[1]).toBeGreaterThan(0);
    expect(ally('Rillaboom').dealt[1]).toBeLessThanOrEqual(100);
    expect(ally('Corviknight').dealt[1]).toBe(0);
  });
});

describe('M7c C3 opponent Mega Intimidate', () => {
  const SN = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['Close Combat', 'Protect']);
  const dealt = (ability?: string, noMega = false) => {
    const ev = ability ? [{type: 'AbilityRevealed', side: 'opp', species: 'Manectric', ability}] : [];
    let s = scenario({me: [SN, POOL[1], POOL[0], POOL[2]], opp: ['Manectric', 'Garchomp', 'Incineroar', 'Rillaboom'], events: ev});
    if (noMega) {
      // The same candidates without the Mega ones. A base ability such as Lightning Rod no longer removes them.
      const opp = s.inference!.opp.map((m, i) => {
        if (i !== 0) return m;
        const kept = m.candidates.filter(c => c.forme === c.baseForme), t = kept.reduce((a, c) => a + c.w, 0);
        return {...m, candidates: kept.map(c => ({...c, w: c.w / t}))};
      });
      s = {...s, inference: {...s.inference!, opp}};
    }
    const r = resolvePair(ctxOf(s), joint(mv(0, 'Close Combat', FOE1), pass(1)), [oppMove(s, 0, 'Thunderbolt', FOE0), oppPass(1)]);
    return {d: r.dealt[1], s};
  };
  it('cov:intimidate the Mega Intimidate drop is weighted by the Mega candidate mass, not rounded at 1/2', () => {
    const base = dealt(), mega = dealt('Intimidate'), none = dealt(undefined, true);
    const p = candidatesOf(base.s, 0).filter(c => c.ability === 'Intimidate').reduce((t, c) => t + c.w, 0);
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(1);
    expect(mega.d).toBeLessThan(none.d);
    // Not exact since C12b: the foe's Thunderbolt can paralyse the slower Sneasler, and the Mega candidate has a different Speed, so
    // P(par before) and the damage move together. The first-order mix is within 1e-3 of the candidate mix.
    expect(Math.abs(base.d - (p * mega.d + (1 - p) * none.d))).toBeLessThan(0.01);
  });
});

describe('M7c C3 Protect when last, Upper Hand, speed drops, Throat Chop, Parting Shot, Leech Seed, forced switch', () => {
  const rev = (species: string, ability: string) => [{type: 'AbilityRevealed', side: 'opp', species, ability}];
  it('cov:protect a Protect-family move fails when every other mon switches or passes, and works when a foe still moves', () => {
    const s = scenario({me: [G(), ...POOL], opp: OPP});
    const alone = resolvePair(ctxOf(s), joint(mv(0, 'Protect', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    const busy = resolvePair(ctxOf(s), joint(mv(0, 'Protect', SELF), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)]);
    expect(alone.flags.protectFailsLast).toEqual([true, false]);
    expect(busy.flags.protectFailsLast).toEqual([false, false]);
  });

  it('cov:upper-hand Upper Hand lands only against a priority attack', () => {
    const U = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['Upper Hand', 'Protect']);
    const s = scenario({me: team(U), opp: OPP});
    // The opponent's own recoil is in `dealt`, so each case is measured against the same turn with Upper Hand not used.
    const gain = (move: string) => resolvePair(ctxOf(s), joint(mv(0, 'Upper Hand', FOE0), pass(1)), [oppMove(s, 0, move, FOE0), oppPass(1)]).dealt[0]
      - resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, move, FOE0), oppPass(1)]).dealt[0];
    expect(gain('Aqua Jet')).toBeGreaterThan(1);
    expect(gain('Earthquake')).toBeCloseTo(0, 9);
    expect(gain('Protect')).toBeCloseTo(0, 9);
  });

  it('cov:speed-control Icy Wind speed value is zero into Clear Body, White Smoke, Mirror Armor and Shield Dust, and shrinks when the hit KOs', () => {
    const IW = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], undefined, ['Icy Wind', 'Protect']);
    const val = (ev: Record<string, unknown>[] = []) => {
      const s = scenario({me: [IW, ...POOL], opp: OPP, events: ev});
      return resolvePair(ctxOf(s), joint(mv(0, 'Icy Wind', {kind: 'spreadFoes'}), pass(1)), [oppPass(0), oppPass(1)]).fieldDelta.tailwind;
    };
    const plain = val();
    expect(plain).toBeGreaterThan(0);
    for (const ab of ['Clear Body', 'White Smoke', 'Mirror Armor', 'Shield Dust']) expect(val(rev('Garchomp', ab)) + val(rev('Rillaboom', ab))).toBeLessThan(2 * plain);
    expect(val([...rev('Garchomp', 'Clear Body'), ...rev('Rillaboom', 'Clear Body')])).toBe(0);
    expect(val([...rev('Garchomp', 'Shield Dust'), ...rev('Rillaboom', 'Shield Dust')])).toBe(0);
    const weak = [{type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 5}, {type: 'HpChanged', side: 'opp', species: 'Rillaboom', hpPct: 5}];
    expect(val(weak)).toBeLessThan(plain * 0.5);
  });

  it('cov:throat-chop Throat Chop stops a sound move unless the target has Shield Dust', () => {
    const TC = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['Throat Chop', 'Protect']);
    const taken = (ev: Record<string, unknown>[] = []) => {
      const s = scenario({me: team(TC), opp: OPP, events: ev});
      return resolvePair(ctxOf(s), joint(mv(0, 'Throat Chop', FOE1), pass(1)), [oppPass(0), oppMove(s, 1, 'Hyper Voice', {kind: 'spreadFoes'})]).taken[0];
    };
    expect(taken(rev('Rillaboom', 'Shield Dust'))).toBeGreaterThan(taken() + 1);
  });

  it('cov:pivot Parting Shot does not switch into Clear Body or White Smoke, and still switches into Mirror Armor', () => {
    const PS = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['Parting Shot', 'Protect']);
    const taken = (ev: Record<string, unknown>[] = [], to?: number) => {
      const s = scenario({me: team(PS), opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo'], events: ev});
      const a = {kind: 'move', slot: 0, move: 'Parting Shot', target: FOE0, ...(to === undefined ? {} : {then: to})} as never;
      return resolvePair(ctxOf(s), joint(a, pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken[0];
    };
    expect(taken([], 2)).not.toBeCloseTo(taken(), 3);
    for (const ab of ['Clear Body', 'White Smoke']) expect(taken(rev('Incineroar', ab), 2)).toBeCloseTo(taken(rev('Incineroar', ab)), 6);
    expect(taken(rev('Incineroar', 'Mirror Armor'), 2)).not.toBeCloseTo(taken(rev('Incineroar', 'Mirror Armor')), 3);
  });

  it('cov:leech-seed the Leech Seed heal goes to the mon that planted the seed, not the first live mon', () => {
    const eot = (planted: boolean) => {
      const ev = planted ? [
        {type: 'MoveUsed', side: 'opp', species: 'Rillaboom', move: 'Leech Seed'},
        {type: 'VolatileChanged', side: 'me', species: 'Gardevoir', volatile: 'leechseed', value: true},
      ] : [];
      const s = scenario({me: [G(), ...POOL], opp: OPP, events: ev});
      return resolvePair(ctxOf(s), joint(mv(0, 'Protect', SELF), pass(1)), [oppPass(0), oppPass(1)]).eot!.opp;
    };
    const on = eot(true), off = eot(false);
    expect(on[1] - off[1]).toBeGreaterThan(5);
    expect(on[0] - off[0]).toBeCloseTo(0, 9);
  });

  it('cov:pivot a random replacement on my side is the mean over my bench, so bench order does not matter', () => {
    const taken = (a: ReturnType<typeof mk>, b: ReturnType<typeof mk>) => {
      const SN = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], undefined, ['Close Combat', 'Protect']);
      const s = scenario({
        me: [SN, POOL[1], a, b], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo'],
        events: [{type: 'ItemRevealed', side: 'opp', species: 'Rillaboom', item: 'Red Card'}],
      });
      return resolvePair(ctxOf(s), joint(mv(0, 'Close Combat', FOE1), pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken[0];
    };
    const GD = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]);
    expect(taken(POOL[2], GD)).toBeCloseTo(taken(GD, POOL[2]), 9);
  });
});
