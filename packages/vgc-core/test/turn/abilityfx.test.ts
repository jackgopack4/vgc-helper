import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG} from '../../src/turn/config';
import {resolvePair} from '../../src/turn/resolve';
import {BREAKABLE_READ, REFLECTABLE} from '../../src/turn/abilityfx';
import {FOE0, FOE1, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Turn-effect abilities (M7b A10). Titles carry `cov:` tags the registry points to. Opponent abilities are revealed in the
 * scenario so the outcome is exact; an unrevealed one is weighted by `abilityProbs`, which the same code path uses.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], extra: {ability?: string; item?: string; moves?: string[]} = {}) =>
  mkSet(species, nature, sp, {moves: ['Protect'], ...extra});
const K = (ability?: string, item?: string) => mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability, item, moves: ['Iron Head', 'Fake Out', 'Rock Slide', 'Taunt']});
const G = (ability?: string, item?: string) => mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability, item, moves: ['Moonblast', 'Hyper Voice', 'Thunder', 'Taunt']});
const B = mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]);
const C = mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]);
const S = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]);
const reveal = (species: string, ability: string, item = 'Leftovers') => [
  {type: 'AbilityRevealed', side: 'opp', species, ability}, {type: 'ItemRevealed', side: 'opp', species, item},
];
const world = (lead: ReturnType<typeof mk>, opp: string[], events: Record<string, unknown>[] = [], partner = C) => scenario({me: [lead, partner, S, partner === C ? B : C], opp, events});
const idle = (): [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>] => [oppPass(0), oppPass(1)];
const run = (s: ReturnType<typeof world>, a: ReturnType<typeof mv>, b = pass(1), o = idle()) => resolvePair(ctxOf(s), joint(a, b), o);
const FILLER = ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'];
const CURE = TURN_CONFIG.value.cure;

describe('contact punishers (M7b A10)', () => {
  it('cov:rough-skin a contact attacker loses 1/8 of its max HP; a non-contact move and Long Reach lose nothing', () => {
    const s = world(K(), ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo'], reveal('Garchomp', 'Rough Skin'));
    expect(run(s, mv(0, 'Iron Head', FOE0)).taken[0]).toBeCloseTo(12.5, 9);
    expect(run(s, mv(0, 'Rock Slide', FOE0)).taken[0]).toBeCloseTo(0, 9);
    expect(run(world(K('Long Reach'), ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo'], reveal('Garchomp', 'Rough Skin')), mv(0, 'Iron Head', FOE0)).taken[0]).toBeCloseTo(0, 9);
  });

  it('cov:long-reach the holder\'s moves make no contact, so no punisher reacts', () => {
    const o = ['Volcarona', 'Rillaboom', 'Incineroar', 'Gholdengo'];
    const s = world(K(), o, reveal('Volcarona', 'Flame Body'));
    expect(run(s, mv(0, 'Iron Head', FOE0)).statusValue).toBeCloseTo(-0.3 * CURE.brn, 9);
    expect(run(world(K('Long Reach'), o, reveal('Volcarona', 'Flame Body')), mv(0, 'Iron Head', FOE0)).statusValue).toBeCloseTo(0, 9);
  });

  it('cov:flame-body 30% burn on a contact attacker, valued with the cure weight; Fire types and non-contact moves are spared', () => {
    const s = world(K(), ['Volcarona', 'Rillaboom', 'Incineroar', 'Gholdengo'], reveal('Volcarona', 'Flame Body'));
    expect(run(s, mv(0, 'Iron Head', FOE0)).statusValue).toBeCloseTo(-0.3 * CURE.brn, 9);
    expect(run(s, mv(0, 'Rock Slide', FOE0)).statusValue).toBeCloseTo(0, 9);
    const fire = world(mk('Incineroar', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Flare Blitz']}), ['Volcarona', 'Rillaboom', 'Garchomp', 'Gholdengo'], reveal('Volcarona', 'Flame Body'));
    expect(run(fire, mv(0, 'Flare Blitz', FOE0)).statusValue).toBeCloseTo(0, 9);
  });

  it('cov:static 30% paralysis on a contact attacker', () => {
    const s = world(K(), ['Raichu', 'Rillaboom', 'Incineroar', 'Gholdengo'], reveal('Raichu', 'Static'));
    expect(run(s, mv(0, 'Iron Head', FOE0)).statusValue).toBeCloseTo(-0.3 * CURE.par, 9);
  });

  it('cov:poison-point 30% poison on a contact attacker; Steel and Poison types are spared', () => {
    const o = ['Roserade', 'Rillaboom', 'Incineroar', 'Gholdengo'];
    const bas = world(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Aqua Jet']}), o, reveal('Roserade', 'Poison Point'));
    expect(run(bas, mv(0, 'Aqua Jet', FOE0)).statusValue).toBeCloseTo(-0.3 * CURE.psn, 9);
    expect(run(world(K(), o, reveal('Roserade', 'Poison Point')), mv(0, 'Iron Head', FOE0)).statusValue).toBeCloseTo(0, 9);
  });

  it('cov:effect-spore sleep, poison or paralysis on a contact attacker; Grass types are spared', () => {
    const s = world(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Aqua Jet']}), ['Vileplume', 'Rillaboom', 'Incineroar', 'Gholdengo'], reveal('Vileplume', 'Effect Spore'));
    expect(run(s, mv(0, 'Aqua Jet', FOE0)).statusValue).toBeCloseTo(-(0.11 * CURE.slp + 0.1 * CURE.psn + 0.09 * CURE.par), 9);
  });

  it('cov:poison-touch a contact move of the holder poisons the target 30% of the time', () => {
    const sn = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Poison Touch', moves: ['Fake Out', 'Close Combat']});
    const s = world(sn, ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'], reveal('Rillaboom', 'Grassy Surge'));
    const o = run(s, mv(0, 'Fake Out', FOE0));
    expect(o.statusValue).toBeCloseTo(0.3 * CURE.psn, 6);
    expect(run(world(S, ['Rillaboom', 'Incineroar', 'Garchomp', 'Gholdengo'], reveal('Rillaboom', 'Grassy Surge')), mv(0, 'Fake Out', FOE0)).statusValue).toBeCloseTo(0, 9);
  });
});

describe('Moxie, accuracy and sound (M7b A10)', () => {
  it('cov:moxie +1 Attack weighted by the chance the attack KOs', () => {
    const low = [{type: 'HpChanged', side: 'opp', species: 'Rillaboom', hpPct: 5}];
    const s = world(K('Moxie'), FILLER, low);
    expect(run(s, mv(0, 'Iron Head', FOE0)).stages!.me[0].atk).toBeGreaterThan(0.95);
    expect(run(world(K(), FILLER, low), mv(0, 'Iron Head', FOE0)).stages!.me[0].atk ?? 0).toBe(0);
    expect(run(world(K('Moxie'), FILLER), mv(0, 'Fake Out', FOE0)).stages!.me[0].atk ?? 0).toBeCloseTo(0, 9);
  });

  it('cov:wide-lens Wide Lens raises a move below 100% accuracy by 4505/4096, Compound Eyes by 5325/4096', () => {
    const base = run(world(G(), FILLER), mv(0, 'Thunder', FOE0)).dealt[0];
    expect(run(world(G(undefined, 'Wide Lens'), FILLER), mv(0, 'Thunder', FOE0)).dealt[0] / base).toBeCloseTo(4505 / 4096, 3);
    expect(run(world(G('Compound Eyes'), FILLER), mv(0, 'Thunder', FOE0)).dealt[0] / base).toBeCloseTo(5325 / 4096, 3);
    // A move that cannot miss is unchanged.
    const sure = run(world(G(), FILLER), mv(0, 'Moonblast', FOE0)).dealt[0];
    expect(run(world(G(undefined, 'Wide Lens'), FILLER), mv(0, 'Moonblast', FOE0)).dealt[0]).toBeCloseTo(sure, 9);
  });

  it('cov:soundproof sound moves fail against the holder, and Mold Breaker gets through', () => {
    const o = ['Abomasnow', 'Rillaboom', 'Incineroar', 'Gholdengo'];
    const proof = world(G(), o, reveal('Abomasnow', 'Soundproof'));
    expect(run(proof, mv(0, 'Hyper Voice', FOE0)).dealt[0]).toBeCloseTo(0, 9);
    expect(run(proof, mv(0, 'Moonblast', FOE0)).dealt[0]).toBeGreaterThan(1);
    expect(run(world(G('Mold Breaker'), o, reveal('Abomasnow', 'Soundproof')), mv(0, 'Hyper Voice', FOE0)).dealt[0]).toBeGreaterThan(1);
    expect(run(world(G(), o, reveal('Abomasnow', 'Snow Warning')), mv(0, 'Hyper Voice', FOE0)).dealt[0]).toBeGreaterThan(1);
  });
});

describe('Magic Bounce, Mold Breaker, Friend Guard, auras (M7b A10)', () => {
  const hat = ['Hatterene', 'Rillaboom', 'Incineroar', 'Gholdengo'];
  it('cov:magic-bounce a reflectable status move goes back to its user; an attack is not reflected', () => {
    const s = world(K(), hat, reveal('Hatterene', 'Magic Bounce'));
    expect(run(s, mv(0, 'Taunt', FOE0)).statusValue).toBeCloseTo(-5, 9);
    const open = world(K(), FILLER, reveal('Rillaboom', 'Grassy Surge'));
    expect(run(open, mv(0, 'Taunt', FOE0)).statusValue).toBeCloseTo(5, 9);
    expect(run(s, mv(0, 'Iron Head', FOE0)).dealt[0]).toBeGreaterThan(1);
  });

  it('cov:mold-breaker Magic Bounce, Good as Gold, Armor Tail and Sturdy do not stop the holder\'s moves', () => {
    expect(run(world(K('Mold Breaker'), hat, reveal('Hatterene', 'Magic Bounce')), mv(0, 'Taunt', FOE0)).statusValue).toBeCloseTo(5, 9);
    const gg = ['Gholdengo', 'Rillaboom', 'Incineroar', 'Garchomp'];
    expect(run(world(K(), gg, reveal('Gholdengo', 'Good as Gold')), mv(0, 'Taunt', FOE0)).statusValue).toBeCloseTo(0, 9);
    expect(run(world(K('Mold Breaker'), gg, reveal('Gholdengo', 'Good as Gold')), mv(0, 'Taunt', FOE0)).statusValue).toBeCloseTo(5, 9);
  });

  it('cov:armor-tail Armor Tail stops a priority move and its damage; Mold Breaker ignores it', () => {
    const AT = mk('Farigiraf', 'Modest', [32, 0, 0, 32, 0, 0], {ability: 'Armor Tail'});
    const o = ['Tinkaton', 'Rillaboom', 'Incineroar', 'Gholdengo'];
    const hit = (ab: string) => {
      const s = world(K(), o, [{type: 'AbilityRevealed', side: 'opp', species: 'Tinkaton', ability: ab}], AT);
      return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    };
    expect(hit('Own Tempo').taken[0]).toBeCloseTo(0, 9);
    expect(hit('Mold Breaker').taken[0]).toBeGreaterThan(0.5);
  });

  it('cov:friend-guard the holder\'s partner takes 0.75x damage', () => {
    const FG = mk('Maushold', 'Jolly', [32, 32, 0, 0, 0, 0], {ability: 'Friend Guard'});
    const knock = (partner: ReturnType<typeof mk>) => {
      const s = world(K(), FILLER, [], partner);
      return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken[0];
    };
    const ratio = knock(FG) / knock(C);
    expect(ratio).toBeGreaterThan(0.72);
    expect(ratio).toBeLessThan(0.78);
  });

  it('cov:fairy-aura a Mega Floette on the field raises every Fairy move by 1.33x', () => {
    const FL = mk('Floette-Eternal', 'Modest', [0, 0, 0, 32, 0, 32], {item: 'Floettite', moves: ['Moonblast', 'Protect']});
    const hit = (mega: boolean) => {
      const s = scenario({me: [G(), FL, S, B], opp: FILLER});
      return resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE0), mv(1, 'Protect', SELF, mega ? true : undefined)), idle()).dealt[0];
    };
    expect(hit(true) / hit(false)).toBeGreaterThan(1.25);
    expect(hit(true) / hit(false)).toBeLessThan(1.4);
  });
});

describe('hand tables against the Showdown data (M7b A10)', () => {
  const data = JSON.parse(readFileSync(join(__dirname, '..', '..', 'data', 'sim-mechanics.json'), 'utf8')) as {
    moves: Record<string, {flags?: string[]}>; abilities: Record<string, {flags?: string[]}>;
  };
  it('REFLECTABLE has the moves a wiped flags overlay hid (M7c C1)', () => {
    for (const m of ['encore', 'disable', 'growl', 'leer', 'screech', 'tailwhip', 'sandattack', 'smokescreen', 'strengthsap', 'toxicthread', 'poisongas']) {
      expect(REFLECTABLE.has(m), m).toBe(true);
    }
  });
  it('REFLECTABLE is exactly the reflectable moves of the data', () => {
    const want = Object.entries(data.moves).filter(([, v]) => v.flags?.includes('reflectable')).map(([k]) => k).sort();
    expect([...REFLECTABLE].sort()).toEqual(want);
  });
  it('every ability in BREAKABLE_READ is breakable in the data', () => {
    const id = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
    const bad = [...BREAKABLE_READ].filter(n => !data.abilities[id(n)]?.flags?.includes('breakable'));
    expect(bad).toEqual([]);
  });
});
