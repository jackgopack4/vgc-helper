import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {ITEM_FX} from '../../src/turn/itemfx';
import {FOE0, FOE1, ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, scenario, sw} from './helpers';

/**
 * Tier-1 item effects (M7b A7). Titles carry `cov:` tags the registry points to. Items on my side are exact; the
 * opponent's are weighted by `itemProbs`, which the same code path uses.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], item?: string, moves = ['Protect']) =>
  mkSet(species, nature, sp, {item, moves});
const POOL = [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]), mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0])];
const OPP = ['Garchomp', 'Incineroar', 'Rillaboom', 'Sneasler'];
const world = (lead: ReturnType<typeof mk>, events: Record<string, unknown>[] = [], opp = OPP) =>
  scenario({me: [lead, ...POOL.filter(p => p.species !== lead.species).slice(0, 3)], opp, events});
const hitMe = (s: ReturnType<typeof world>, move: string, o = 0 as 0 | 1) =>
  resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, o, move, FOE0), oppPass(o === 0 ? 1 : 0)].sort((a, b) => a.action.slot - b.action.slot) as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>]);
const G = (item?: string) => mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], item);
const K = (item?: string) => mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], item);

describe('tier-1 items (M7b A7)', () => {
  it('cov:sash a multi-hit move breaks Focus Sash on its first hit; a single hit does not', () => {
    const maus = ['Maushold', 'Incineroar', 'Rillaboom', 'Sneasler'];
    const withSash = hitMe(world(G('Focus Sash'), [], maus), 'Population Bomb');
    const without = hitMe(world(G(), [], maus), 'Population Bomb');
    expect(without.koMe[0]).toBeGreaterThan(0.3);
    expect(withSash.koMe[0]).toBeCloseTo(without.koMe[0], 9);
    const single = hitMe(world(G('Focus Sash')), 'Iron Head');
    expect(single.koMe[0]).toBeCloseTo(0, 9);
    expect(hitMe(world(G()), 'Iron Head').koMe[0]).toBeGreaterThan(0.01);
  });

  it('cov:sitrus Sitrus Berry heals 25% when a hit takes the holder to 50% or less, and not otherwise', () => {
    const big = hitMe(world(K('Sitrus Berry')), 'Earthquake'); // 4x on Kingambit? no: Ground is neutral to Dark/Steel, 2x on Steel
    expect(big.eot!.me[0]).toBeGreaterThan(0);
    expect(big.eot!.me[0]).toBeLessThanOrEqual(ITEM_FX.sitrus.heal * 100 + 1e-9);
    const small = hitMe(world(K('Sitrus Berry')), 'Fake Out');
    expect(small.eot!.me[0]).toBeCloseTo(0, 9);
    expect(hitMe(world(K()), 'Earthquake').eot!.me[0]).toBeCloseTo(0, 9);
  });

  it('cov:shell-bell Shell Bell heals the holder by 1/8 of the damage it deals', () => {
    const s = world(mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], 'Shell Bell', ['Iron Head']));
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Iron Head', FOE0), pass(1)), [oppPass(0), oppPass(1)]);
    const ratio = o.eot!.me[0] / (ITEM_FX.shellBell * o.dealt[0]);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.3);
  });

  it('cov:rocky-helmet a contact attacker loses 1/6 of its max HP; a non-contact move costs nothing', () => {
    // The attacker's own loss is in its slot of `dealt`; the opponent's Life Orb odds add the same amount to both sides of the comparison.
    const base = hitMe(world(K()), 'Iron Head').dealt[0];
    expect(hitMe(world(K('Rocky Helmet')), 'Iron Head').dealt[0] - base).toBeCloseTo(100 * ITEM_FX.rockyHelmet, 6);
    expect(hitMe(world(K('Rocky Helmet')), 'Rock Slide').dealt[0]).toBeCloseTo(hitMe(world(K()), 'Rock Slide').dealt[0], 9);
  });

  it('cov:weakness-policy +2 Attack and Special Attack when hit super effectively and not KO\'d', () => {
    const o = hitMe(world(K('Weakness Policy')), 'Earthquake');
    expect(o.koMe[0]).toBeLessThan(0.2);
    expect(o.stages!.me[0].atk).toBeCloseTo(2 * (1 - o.koMe[0]), 9); // a KO'd holder gets nothing
    expect(o.stages!.me[0].spa).toBeCloseTo(o.stages!.me[0].atk!, 12);
    expect(hitMe(world(K('Weakness Policy')), 'Rock Slide').stages!.me[0].atk ?? 0).toBeCloseTo(0, 9); // Rock is resisted by Steel
    expect(hitMe(world(K()), 'Earthquake').stages!.me[0].atk ?? 0).toBe(0);
  });

  it('cov:white-herb White Herb cancels a self stat drop, and shrugs off one Intimidate', () => {
    const cc = (item?: string) => {
      const s = world(mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], item, ['Close Combat']));
      return resolvePair(ctxOf(s), joint(mv(0, 'Close Combat', FOE0), pass(1)), [oppPass(0), oppPass(1)]);
    };
    expect(cc().stages!.me[0].def).toBeLessThan(0);
    expect(cc('White Herb').stages!.me[0].def ?? 0).toBeCloseTo(0, 9);
    const hit = (item: string | undefined, intimidate: boolean) => {
      const s = world(mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], item, ['Iron Head']), [], ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']);
      return resolvePair(ctxOf(s), joint(mv(0, 'Iron Head', FOE0), pass(1)), [oppPass(0), intimidate ? oppSwitch(s, 1, 2) : oppPass(1)]).dealt[0];
    };
    const calm = hit(undefined, false);
    expect(hit(undefined, true)).toBeLessThan(calm - 1);
    expect(hit('White Herb', true)).toBeCloseTo(calm, 9);
  });

  it('cov:mental-herb Mental Herb cancels the value of Taunt on its holder', () => {
    const t = (item?: string) => hitMe(world(K(item)), 'Taunt', 1).statusValue;
    expect(t()).toBeLessThan(0);
    expect(t('Mental Herb')).toBeCloseTo(0, 9);
  });

  it('cov:lum-berry Lum Berry cures a burn or sleep at once; Chesto Berry cures sleep only', () => {
    const w = (item?: string, move = 'Will-O-Wisp') => hitMe(world(K(item), [], ['Garchomp', 'Amoonguss', 'Rillaboom', 'Sneasler']), move, 1).statusValue;
    expect(w()).toBeLessThan(0);
    expect(w('Lum Berry')).toBeCloseTo(0, 9);
    expect(w('Chesto Berry')).toBeCloseTo(w(), 9);
    expect(w('Chesto Berry', 'Sleep Powder')).toBeCloseTo(0, 9);
    expect(w(undefined, 'Sleep Powder')).toBeLessThan(0);
  });

  it('cov:terrain-seed a seed is eaten when its terrain starts or the holder enters under it, and not when it was already there', () => {
    const psychic = {type: 'FieldChanged', kind: 'terrain', value: 'Psychic'};
    const lead = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]);
    const bench = (item?: string) => scenario({me: [lead, POOL[0], mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], item), POOL[1]], opp: OPP, events: [psychic]});
    const enter = resolvePair(ctxOf(bench('Psychic Seed')), joint(sw(0, 2), pass(1)), [oppPass(0), oppPass(1)]);
    expect(enter.stages!.me[0].spd).toBeCloseTo(1, 9);
    const wrong = resolvePair(ctxOf(bench('Grassy Seed')), joint(sw(0, 2), pass(1)), [oppPass(0), oppPass(1)]);
    expect(wrong.stages!.me[0].spd ?? 0).toBe(0);
    const stays = resolvePair(ctxOf(world(mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], 'Psychic Seed'), [psychic])), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
    expect(stays.stages!.me[0].spd ?? 0).toBe(0);
    // Grassy Surge entering this turn starts the terrain under a Grassy Seed holder.
    const s = world(mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], 'Grassy Seed'));
    const surge = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppSwitch(s, 1, 2)]);
    expect(surge.stages!.me[0].def).toBeGreaterThan(0);
  });
});

describe('speed changes (M7b A8)', () => {
  const sp = (species: string, ability: string, item?: string, moves = ['Protect']) => mkSet(species, 'Brave', [0, 32, 0, 0, 0, 0], {item, ability, moves});
  const solo = (m: ReturnType<typeof sp>, my = joint(pass(0), pass(1)), o0?: ReturnType<typeof oppPass>, oppNames = OPP) => {
    const s = world(m, [], oppNames);
    return resolvePair(ctxOf(s), my, [o0 ?? oppPass(0), oppPass(1)]);
  };

  it('cov:unburden-order a terrain seed eaten before the moves doubles the Unburden holder\'s Speed for this turn\'s order', () => {
    const I = mkSet('Indeedee-F', 'Modest', [0, 0, 0, 32, 0, 0], {ability: 'Psychic Surge', moves: ['Protect']});
    const run = (item?: string) => {
      const s = scenario({me: [sp('Sneasler', 'Unburden', item, ['Close Combat']), POOL[3], I, POOL[4]], opp: OPP});
      return resolvePair(ctxOf(s), joint(mv(0, 'Close Combat', FOE0), sw(1, 2)), [oppMove(s, 0, 'Earthquake', {kind: 'foe', slot: 0}), oppPass(1)]);
    };
    const seeded = run('Psychic Seed'), plain = run(undefined);
    expect(seeded.koBefore.me[0]).toBeLessThan(plain.koBefore.me[0] - 0.3);
  });

  it('cov:unburden-next an item used up this turn is worth Speed stages next turn to an Unburden holder, and nothing to another', () => {
    const hit = (ability: string) => solo(sp('Kingambit', ability, 'Sitrus Berry'), undefined, oppMove(world(K()), 0, 'Earthquake', FOE0));
    const un = hit('Unburden'), other = hit('Defiant');
    expect(un.eot!.me[0]).toBeGreaterThan(0);
    expect(un.stages!.me[0].spe).toBeCloseTo(2 * un.eot!.me[0] / 25, 9);
    expect(other.stages!.me[0].spe ?? 0).toBe(0);
  });

  it('cov:speed-boost Speed Boost gives +1 Speed at the end of a turn the holder stayed in, and not on the turn it came in', () => {
    const o = solo(sp('Kingambit', 'Speed Boost'));
    expect(o.stages!.me[0].spe).toBeCloseTo(1, 9);
    const s = world(sp('Kingambit', 'Speed Boost'));
    const swapped = resolvePair(ctxOf(s), joint(sw(0, 2), pass(1)), [oppPass(0), oppPass(1)]);
    expect(swapped.stages!.me[0].spe ?? 0).toBe(0);
  });

  it('cov:rattled Rattled gives +1 Speed when hit by a Bug, Dark or Ghost move, or Intimidated', () => {
    const s = world(sp('Kingambit', 'Rattled'));
    const knock = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppMove(s, 1, 'Knock Off', FOE0)]);
    expect(knock.stages!.me[0].spe).toBeCloseTo(1 * (1 - knock.koMe[0]), 6);
    const fake = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppMove(s, 1, 'Fake Out', FOE0)]);
    expect(fake.stages!.me[0].spe ?? 0).toBe(0);
    const t = world(sp('Kingambit', 'Rattled'), [], ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']);
    const intim = resolvePair(ctxOf(t), joint(pass(0), pass(1)), [oppPass(0), oppSwitch(t, 1, 2)]);
    expect(intim.stages!.me[0].spe).toBeCloseTo(1, 9);
  });

  it('cov:weak-armor Weak Armor: a physical hit costs 1 Defense and gives 2 Speed; a special hit does neither', () => {
    const s = world(sp('Kingambit', 'Weak Armor'));
    const phys = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    const keep = 1 - phys.koMe[0];
    expect(phys.stages!.me[0].def).toBeCloseTo(-1 * keep, 6);
    expect(phys.stages!.me[0].spe).toBeCloseTo(2 * keep, 6);
    const spec = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppMove(s, 1, 'Flamethrower', FOE0)]);
    expect(spec.stages!.me[0].spe ?? 0).toBe(0);
  });

  it('cov:stamina Stamina gives +1 Defense for each damaging hit it survives', () => {
    const s = world(sp('Kingambit', 'Stamina'));
    const o = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    expect(o.stages!.me[0].def).toBeCloseTo(1 - o.koMe[0], 6);
    expect(hitMe(world(K()), 'Fake Out').stages!.me[0].def ?? 0).toBe(0);
  });
});
