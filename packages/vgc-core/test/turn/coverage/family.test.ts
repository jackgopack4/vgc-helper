import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../../src/turn/resolve';
import {FOE0, FOE1, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, scenario, sw} from '../helpers';
import {COVERS} from './covers';

/**
 * Family tests for the registry (M7c C2). One `it` per shared `cov:` tag loops over the ids in `covers.ts`, so each
 * gated entity is asserted by the resolver, not only named. Per-entity cases for the others sit next to their tag.
 */
const NAME: Record<string, string> = {
  earthpower: 'Earth Power', flashcannon: 'Flash Cannon', focusblast: 'Focus Blast', icywind: 'Icy Wind', liquidation: 'Liquidation', moonblast: 'Moonblast', psychic: 'Psychic', shadowball: 'Shadow Ball', spiritbreak: 'Spirit Break', strugglebug: 'Struggle Bug',
  blizzard: 'Blizzard', heatwave: 'Heat Wave', icebeam: 'Ice Beam', icepunch: 'Ice Punch', poisonjab: 'Poison Jab', scald: 'Scald', sludgebomb: 'Sludge Bomb', thunderbolt: 'Thunderbolt', zapcannon: 'Zap Cannon',
  darkpulse: 'Dark Pulse', rockslide: 'Rock Slide', bravebird: 'Brave Bird', flareblitz: 'Flare Blitz', headsmash: 'Head Smash', volttackle: 'Volt Tackle', woodhammer: 'Wood Hammer',
  drainingkiss: 'Draining Kiss', gigadrain: 'Giga Drain', leechlife: 'Leech Life', matchagotcha: 'Matcha Gotcha', armorcannon: 'Armor Cannon', leafstorm: 'Leaf Storm', makeitrain: 'Make It Rain', overheat: 'Overheat',
};
const SPREAD = new Set(['icywind', 'blizzard', 'heatwave', 'rockslide']);
const OPP = ['Rillaboom', 'Incineroar', 'Charizard', 'Sneasler'];
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], opts: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(species, nature, sp, {moves: ['Protect'], ...opts});
const team = (lead: ReturnType<typeof mkSet>) => [lead, mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0])];
const reveal = (species: string, ability: string) => ({type: 'AbilityRevealed', side: 'opp', species, ability});

describe('registry families (M7c C2)', () => {
  /** My fast Gardevoir uses `id` on Rillaboom, which answers with Knock Off. Shield Dust must change something. */
  const secondaryDiffers = (id: string): boolean => {
    const me = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: [NAME[id], 'Protect']});
    const out = (ability: string) => {
      const s = scenario({me: team(me), opp: OPP, events: [reveal('Rillaboom', ability)]});
      const target = SPREAD.has(id) ? {kind: 'spreadFoes' as const} : FOE0;
      const o = resolvePair(ctxOf(s), joint(mv(0, NAME[id], target), pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]);
      return JSON.stringify([o.statusValue.toFixed(6), o.stages?.opp, o.fieldDelta.tailwind.toFixed(6), o.taken[0].toFixed(6)]);
    };
    return out('Overgrow') !== out('Shield Dust');
  };
  it('cov:snarl every listed stat-drop secondary changes the outcome unless Shield Dust stops it', () => {
    expect(COVERS['cov:snarl'].filter(id => !secondaryDiffers(id))).toEqual([]);
  });
  it('cov:flamethrower every listed status secondary changes the outcome unless Shield Dust stops it', () => {
    expect(COVERS['cov:flamethrower'].filter(id => !secondaryDiffers(id))).toEqual([]);
  });
  it('cov:iron-head every listed flinch secondary changes the outcome unless Shield Dust stops it', () => {
    expect(COVERS['cov:iron-head'].filter(id => !secondaryDiffers(id))).toEqual([]);
  });

  const stay = (lead: ReturnType<typeof mkSet>, move: string) => {
    const s = scenario({me: team(lead), opp: OPP});
    return resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [oppPass(0), oppPass(1)]);
  };
  it('cov:recoil every listed recoil move costs the user HP, and Rock Head removes it', () => {
    for (const id of COVERS['cov:recoil']) {
      const move = NAME[id];
      expect(stay(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: [move]}), move).taken[0], id).toBeGreaterThan(0);
      expect(stay(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {ability: 'Rock Head', moves: [move]}), move).taken[0], id).toBeCloseTo(0, 9);
    }
  });
  it('cov:drain every listed drain move heals the user at the end of the turn', () => {
    for (const id of COVERS['cov:drain']) {
      const o = stay(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: [NAME[id]]}), NAME[id]);
      expect(o.eot!.me[0], id).toBeGreaterThan(0);
    }
  });
  it('cov:self-stage every listed move lowers the user\'s stats, and Contrary turns the drop into a rise', () => {
    const sum = (o: ReturnType<typeof stay>) => Object.values(o.stages!.me[0]).reduce((a, b) => a + (b ?? 0), 0);
    for (const id of COVERS['cov:self-stage']) {
      const m = NAME[id];
      expect(sum(stay(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: [m]}), m)), id).toBeLessThan(0);
      expect(sum(stay(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Contrary', moves: [m]}), m)), id).toBeGreaterThan(0);
    }
  });

  it('cov:pivot every listed pivot move sends the next hit onto the replacement', () => {
    const opp = ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo'];
    for (const id of COVERS['cov:pivot']) {
      const move = id === 'flipturn' ? 'Flip Turn' : 'Volt Switch';
      const user = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: [move, 'Protect']});
      const s = scenario({me: [user, mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32])], opp});
      const hit = [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)] as [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>];
      const pivot = resolvePair(ctxOf(s), joint({kind: 'move', slot: 0, move, target: FOE1, then: 2}, pass(1)), hit);
      const stay = resolvePair(ctxOf(s), joint({kind: 'move', slot: 0, move, target: FOE1}, pass(1)), hit);
      expect(Math.abs(pivot.taken[0] - stay.taken[0]), id).toBeGreaterThan(1);
    }
  });

  const MEGA: Record<string, [string, string, string]> = {
    cameruptite: ['Camerupt', 'Cameruptite', 'Earth Power'], charizarditey: ['Charizard', 'Charizardite Y', 'Heat Wave'], delphoxite: ['Delphox', 'Delphoxite', 'Psychic'],
    dragoninite: ['Dragonite', 'Dragoninite', 'Dragon Pulse'], floettite: ['Floette-Eternal', 'Floettite', 'Moonblast'], froslassite: ['Froslass', 'Froslassite', 'Ice Beam'],
    garchompitez: ['Garchomp', 'Garchompite Z', 'Dragon Pulse'], gardevoirite: ['Gardevoir', 'Gardevoirite', 'Moonblast'], gengarite: ['Gengar', 'Gengarite', 'Shadow Ball'],
    golisopite: ['Golisopod', 'Golisopite', 'Liquidation'], metagrossite: ['Metagross', 'Metagrossite', 'Iron Head'], raichunitex: ['Raichu', 'Raichunite X', 'Wild Charge'],
    raichunitey: ['Raichu', 'Raichunite Y', 'Thunderbolt'], salamencite: ['Salamence', 'Salamencite', 'Dragon Claw'], staraptite: ['Staraptor', 'Staraptite', 'Brave Bird'],
    swampertite: ['Swampert', 'Swampertite', 'Liquidation'], tyranitarite: ['Tyranitar', 'Tyranitarite', 'Rock Slide'],
  };
  it('cov:mega every listed Mega stone gives its holder a Mega twin that deals more', () => {
    for (const id of COVERS['cov:mega']) {
      const [species, item, move] = MEGA[id];
      const holder = mk(species, 'Modest', [0, 16, 0, 16, 0, 32], {item, moves: [move, 'Protect']});
      const s = scenario({me: team(holder), opp: OPP});
      const target = SPREAD.has(id) || move === 'Heat Wave' || move === 'Rock Slide' ? {kind: 'spreadFoes' as const} : FOE0;
      const total = (mega?: true) => { const o = resolvePair(ctxOf(s), joint(mv(0, move, target, mega), pass(1)), [oppPass(0), oppPass(1)]); return o.dealt[0] + o.dealt[1]; };
      expect(total(), id).toBeGreaterThan(0);
      expect(total(true), id).toBeGreaterThan(total());
    }
  });

  it('cov:terrain-seed every listed seed is eaten when its terrain starts under the holder', () => {
    const SEED: Record<string, [string, 'def' | 'spd']> = {grassyseed: ['Grassy', 'def'], psychicseed: ['Psychic', 'spd']};
    for (const id of COVERS['cov:terrain-seed']) {
      const [terrain, stat] = SEED[id];
      const item = id === 'grassyseed' ? 'Grassy Seed' : 'Psychic Seed';
      const lead = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]);
      const s = scenario({me: [lead, mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {item}), mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32])], opp: OPP, events: [{type: 'FieldChanged', kind: 'terrain', value: terrain}]});
      const o = resolvePair(ctxOf(s), joint(sw(0, 2), pass(1)), [oppPass(0), oppPass(1)]);
      expect(o.stages!.me[0][stat], id).toBeCloseTo(1, 9);
    }
  });

  it('cov:protect Detect blocks an attack at streak 0', () => {
    const s = scenario({me: team(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Detect']})), opp: OPP});
    const hit = (move: string) => resolvePair(ctxOf(s), joint(mv(0, move, SELF), pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken[0];
    expect(hit('Protect')).toBeCloseTo(0, 9);
    expect(hit('Detect')).toBeCloseTo(0, 9);
    expect(resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Knock Off', FOE0), oppPass(1)]).taken[0]).toBeGreaterThan(1);
  });

  it('cov:brick-break Psychic Fangs removes Reflect before it hits', () => {
    const screens = [{type: 'FieldChanged', kind: 'reflect', value: true, side: 'opp'}];
    const lead = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Psychic Fangs', 'Dragon Claw']});
    const dealt = (events: Record<string, unknown>[], move: string) => {
      const s = scenario({me: team(lead), opp: OPP, events});
      return resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [oppPass(0), oppPass(1)]).dealt[0];
    };
    expect(dealt(screens, 'Psychic Fangs')).toBeCloseTo(dealt([], 'Psychic Fangs'), 6);
    expect(dealt(screens, 'Dragon Claw')).toBeLessThan(dealt([], 'Dragon Claw') * 0.7);
  });

  it('cov:redirect Rage Powder moves damage from the partner to the redirector', () => {
    const s = scenario({me: team(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast']})), opp: OPP});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppPass(0), oppMove(s, 1, 'Rage Powder', SELF)]);
    expect(o.flags.redirected).toBe(true);
    expect(o.dealt[1]).toBeGreaterThan(o.dealt[0]);
  });

  it('cov:charge Electro Shot deals nothing on its charge turn, and skips the charge in rain', () => {
    const dealt = (events: Record<string, unknown>[]) => {
      const s = scenario({me: team(mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Electro Shot']})), opp: OPP, events});
      return resolvePair(ctxOf(s), joint(mv(0, 'Electro Shot', FOE0), pass(1)), [oppPass(0), oppPass(1)]).dealt[0];
    };
    expect(dealt([])).toBe(0);
    expect(dealt([{type: 'FieldChanged', kind: 'weather', value: 'Rain'}])).toBeGreaterThan(0);
  });

  it('cov:speed-control Trick Room set by a slow mon against fast foes moves the Trick Room term', () => {
    const slow = mk('Conkeldurr', 'Brave', [0, 32, 0, 0, 0, 0], {moves: ['Trick Room', 'Protect']});
    const s = scenario({me: [slow, mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]), mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0])], opp: ['Sneasler', 'Garchomp', 'Rillaboom', 'Incineroar']});
    expect(resolvePair(ctxOf(s), joint(mv(0, 'Trick Room', {kind: 'field'}), pass(1)), [oppPass(0), oppPass(1)]).fieldDelta.trickRoom).toBeGreaterThan(0.1);
  });
});

describe('registry per-entity cases (M7c C2)', () => {
  const me = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Flamethrower', 'Weather Ball', 'Thunderbolt', 'Earthquake', 'Moonblast', 'Protect']});
  const setterRatio = (species: string, ability: string, move: string) => {
    const opp = ['Incineroar', 'Rillaboom', species, 'Sneasler'];
    const s = scenario({me: team(me), opp, events: [{type: 'BroughtRevealed', side: 'opp', species: [species]}, reveal(species, ability)]});
    const hit = (o0: ReturnType<typeof oppPass>) => resolvePair(ctxOf(s), joint(mv(0, move, FOE1), pass(1)), [o0, oppPass(1)]).dealt[1];
    return hit(oppSwitch(s, 0, 2)) / hit(oppPass(0));
  };
  it('cov:field-setter Drizzle on a switch-in halves my Fire move', () => {
    expect(setterRatio('Pelipper', 'Drizzle', 'Flamethrower')).toBeLessThan(0.6);
  });
  it('cov:field-setter Sand Stream on a switch-in changes Weather Ball to Rock at double power', () => {
    expect(setterRatio('Tyranitar', 'Sand Stream', 'Weather Ball')).toBeGreaterThan(1.6);
  });
  it('cov:field-setter Snow Warning on a switch-in changes Weather Ball to Ice at double power', () => {
    expect(setterRatio('Abomasnow', 'Snow Warning', 'Weather Ball')).toBeGreaterThan(3);
  });
  it('cov:field-setter Electric Surge on a switch-in raises my grounded Electric move by a third', () => {
    expect(setterRatio('Pincurchin', 'Electric Surge', 'Thunderbolt')).toBeCloseTo(1.3, 1);
  });
  it('cov:field-setter Grassy Surge on a switch-in halves my Earthquake into a grounded foe', () => {
    expect(setterRatio('Rillaboom', 'Grassy Surge', 'Earthquake')).toBeLessThan(0.6);
  });
  it('cov:intimidate-response Competitive turns an Intimidate drop into +2 Special Attack', () => {
    const comp = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Competitive', moves: ['Moonblast', 'Protect']});
    const s = scenario({me: team(comp), opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'], events: [{type: 'BroughtRevealed', side: 'opp', species: ['Incineroar']}]});
    const hit = (to: number) => resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE1), pass(1)), [oppSwitch(s, 0, to), oppPass(1)]).dealt[1];
    expect(hit(2) / hit(3)).toBeGreaterThan(1.3);
  });
});

describe('registry per-entity status cases (M7c C2)', () => {
  const val = (move: string, opp: string[], target = FOE0) => {
    const me = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: [move, 'Protect']});
    const s = scenario({me: team(me), opp});
    return resolvePair(ctxOf(s), joint(mv(0, move, target), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
  };
  it('cov:status-value Hypnosis is valued on a target that can sleep', () => {
    expect(val('Hypnosis', OPP)).toBeGreaterThan(0);
  });
  it('cov:status-value Sleep Powder is valued on Incineroar and worth nothing on a Grass type', () => {
    expect(val('Sleep Powder', ['Incineroar', 'Rillaboom', 'Charizard', 'Sneasler'])).toBeGreaterThan(0);
    expect(val('Sleep Powder', OPP)).toBeCloseTo(0, 9);
  });
  it('cov:status-value Will-O-Wisp is valued on a Grass type and worth nothing on a Fire type', () => {
    expect(val('Will-O-Wisp', OPP)).toBeGreaterThan(0);
    expect(val('Will-O-Wisp', ['Incineroar', 'Rillaboom', 'Charizard', 'Sneasler'])).toBeCloseTo(0, 9);
  });
  it('cov:ancient-power Ancient Power deals its damage and carries no value for the 10% secondary', () => {
    const me = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Ancient Power', 'Protect']});
    const s = scenario({me: team(me), opp: OPP});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Ancient Power', FOE0), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.dealt[0]).toBeGreaterThan(0);
    expect(o.statusValue).toBe(0);
    expect(o.stages!.me[0]).toEqual({spe: 0});
  });
});

