import {describe, expect, it} from 'vitest';
import {apply, legalActions, validateEvent, type BattleState} from '../../src';
import {heldItem} from '../../src/state/select';
import {TURN_CONFIG} from '../../src/turn/config';
import {oppPolicy} from '../../src/turn/opponent';
import {accuracyStages} from '../../src/turn/secondary';
import {resolvePair} from '../../src/turn/resolve';
import {valueOf} from '../../src/turn/value';
import {COVERS} from './coverage/covers';
import {FOE0, FOE1, SELF, ctxOf, ev, joint, mkSet, mv, oppMove, oppPass, pass, run, scenario} from './helpers';
import type {OppActionInfo} from '../../src/turn/opponent';

/**
 * Restrictions, item and Perish moves, Spiky Shield, Expanding Force, confusion and accuracy drops (M7c C6). Titles carry `cov:`
 * tags the registry points to. Mechanics: the Champions mod (`data/mods/champions/moves.ts`, Encore :289, Spiky Shield :966) comes
 * before the Showdown base (`data/moves.ts`: Encore :4730, Expanding Force :4949, Imprison :9494, Perish Song :13238, Spiky Shield
 * :17539, Switcheroo :18651, Throat Chop :19396, Torment :19708, Trick :19872).
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const KING = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const IDLE: [OppActionInfo, OppActionInfo] = [oppPass(0), oppPass(1)];
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'];
const reveal = (species: string, ability: string, item = 'Leftovers') => [
  {type: 'AbilityRevealed', side: 'opp', species, ability}, {type: 'ItemRevealed', side: 'opp', species, item},
];
const protectInfo = (s: BattleState, slot: 0 | 1, move: string): OppActionInfo => {
  const base = oppMove(s, slot, 'Protect', FOE0);
  return {...base, action: {...base.action, move} as OppActionInfo['action']};
};

describe('state and events for the new volatiles (M7c C6)', () => {
  const G = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Hyper Voice', 'Moonblast', 'Protect', 'Follow Me']});
  const world = (events: Record<string, unknown>[] = []) => scenario({me: [G, KING, G, KING], opp: OPP, events});
  const volOf = (s: BattleState) => s.sides.opp.team[0].volatiles;
  const vol = (volatile: string, value: unknown) => ({type: 'VolatileChanged', side: 'opp', species: 'Incineroar', volatile, value});

  it('cov:volatile-state Throat Chop lasts two turns, Imprison and Torment stay until the mon leaves', () => {
    let s = world([vol('throatchop', true), vol('imprison', true), vol('torment', true)]);
    expect(volOf(s)).toMatchObject({throatChop: 2, imprison: true, torment: true});
    s = run(s, {type: 'TurnEnded'}, {type: 'TurnEnded'});
    expect(volOf(s)?.throatChop).toBeUndefined();
    expect(volOf(s)).toMatchObject({imprison: true, torment: true});
    s = run(s, {type: 'BroughtRevealed', side: 'opp', species: ['Garchomp']}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp', replaces: 'Incineroar'});
    expect(s.sides.opp.team[0].volatiles?.imprison).toBeUndefined();
  });
  it('cov:volatile-state the event check takes Imprison and Torment as true only, Throat Chop as a count or true', () => {
    const ok = (e: Record<string, unknown>) => validateEvent(ev({type: 'VolatileChanged', side: 'opp', species: 'Incineroar', ...e})).ok;
    expect(ok({volatile: 'imprison', value: true})).toBe(true);
    expect(ok({volatile: 'torment', value: true})).toBe(true);
    expect(ok({volatile: 'imprison', value: 'Protect'})).toBe(false);
    expect(ok({volatile: 'throatchop', value: 2})).toBe(true);
    expect(ok({volatile: 'throatchop', value: true})).toBe(true);
  });
  it('cov:trick a swapped item sets the held item of my mon and raises no mismatch warning', () => {
    const s = scenario({me: [mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {item: 'Leftovers', moves: ['Trick', 'Moonblast']}), KING, G, KING], opp: OPP});
    const e = ev({type: 'ItemRevealed', side: 'me', species: 'Clefable', item: 'Choice Scarf', swapped: true});
    expect(validateEvent(e).ok).toBe(true);
    const r = apply(s, e);
    const plain = apply(s, ev({type: 'ItemRevealed', side: 'me', species: 'Clefable', item: 'Choice Scarf'}));
    if (!r.ok || !plain.ok) throw new Error('apply failed');
    expect(r.warnings.filter(w => w.code === 'ItemMismatch')).toEqual([]);
    expect(heldItem(r.state.sides.me.team[0])).toBe('Choice Scarf');
    expect(plain.warnings.some(w => w.code === 'ItemMismatch')).toBe(true);
  });
});

describe('restrictions on actions (M7c C6)', () => {
  const G = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Hyper Voice', 'Moonblast', 'Protect', 'Follow Me']});
  const mine = (events: Record<string, unknown>[] = []) => scenario({me: [G, KING, G, KING], opp: OPP, events});
  const names = (s: BattleState) => [...new Set(legalActions(s, 0, TURN_CONFIG).flatMap(a => (a.kind === 'move' ? [a.move] : [])))];
  const meVol = (volatile: string, value: unknown) => ({type: 'VolatileChanged', side: 'me', species: 'Clefable', volatile, value});
  const slot0 = (s: BattleState) => new Set(oppPolicy(s, 'beginner').full.map(e => e.joint.key.split('|')[0].split(':').slice(0, 2).join(':')));

  it('cov:throat-chop a Throat Chopped mon of mine cannot use a sound move', () => {
    expect(names(mine())).toContain('Hyper Voice');
    const t = names(mine([meVol('throatchop', true)]));
    expect(t).not.toContain('Hyper Voice');
    expect(t).toEqual(expect.arrayContaining(['Moonblast', 'Protect']));
  });
  it('cov:torment a Tormented mon of mine cannot repeat the move it used last', () => {
    const s = mine([{type: 'MoveUsed', side: 'me', species: 'Clefable', move: 'Moonblast'}, meVol('torment', true)]);
    expect(names(s)).not.toContain('Moonblast');
    expect(names(s)).toContain('Hyper Voice');
  });
  it('cov:torment the opponent policy drops the move its tormented mon used last', () => {
    const open = scenario({opp: OPP, events: [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Knock Off'}]});
    expect(slot0(open)).toContain('m:knockoff');
    const t = run(open, {type: 'VolatileChanged', side: 'opp', species: 'Incineroar', volatile: 'torment', value: true});
    expect(slot0(t)).not.toContain('m:knockoff');
  });
  it('cov:imprison a move that a foe\'s imprisoning mon has shown is not legal for me', () => {
    const s = mine([{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Protect'}, {type: 'VolatileChanged', side: 'opp', species: 'Incineroar', volatile: 'imprison', value: true}]);
    expect(names(s)).not.toContain('Protect');
    expect(names(s)).toContain('Moonblast');
  });
  it('cov:imprison the opponent policy drops every move my imprisoning mon has', () => {
    const base = scenario({me: [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Imprison', 'Protect', 'Close Combat', 'Knock Off']}), KING, G, KING], opp: OPP,
      events: [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Knock Off'}]});
    expect(slot0(base)).toContain('m:protect');
    const imp = run(base, {type: 'VolatileChanged', side: 'me', species: 'Sneasler', volatile: 'imprison', value: true});
    expect(slot0(imp)).not.toContain('m:protect');
    expect(slot0(imp)).not.toContain('m:knockoff');
  });
});

describe('moves that act within the turn (M7c C6)', () => {
  const FAST = (moves: string[], item?: string) => mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves, ...(item ? {item} : {})});
  const world = (lead: ReturnType<typeof mk>, events: Record<string, unknown>[] = [], opp = OPP) => scenario({me: [lead, KING, mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast']}), KING], opp, events});

  it('cov:encore-lock Encore replaces a slower foe\'s chosen move with the one it used last', () => {
    // Aimed at Sneasler (slot 0): since C12d the repeated Flare Blitz is added at the old target, so slot 1 reads the lost Knock Off alone.
    const last = (m: string) => [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: m, target: 'Sneasler'}, ...reveal('Incineroar', 'Intimidate', 'Sitrus Berry')];
    const hurt = (events: Record<string, unknown>[], my: ReturnType<typeof mv>) => {
      const s = world(FAST(['Encore', 'Close Combat']), events);
      return resolvePair(ctxOf(s), joint(my, pass(1)), [oppMove(s, 0, 'Knock Off', {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    };
    const differs = hurt(last('Flare Blitz'), mv(0, 'Encore', FOE0));
    const plain = hurt(last('Flare Blitz'), pass(0));
    const same = hurt(last('Knock Off'), mv(0, 'Encore', FOE0));
    expect(plain).toBeGreaterThan(5);
    expect(differs).toBeLessThan(plain * 0.2);
    expect(same).toBeCloseTo(plain, 6);
  });
  it('cov:encore-lock Mental Herb keeps the chosen move', () => {
    const s = world(FAST(['Encore', 'Close Combat']), [{type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Flare Blitz'}, ...reveal('Incineroar', 'Intimidate', 'Mental Herb')]);
    const enc = resolvePair(ctxOf(s), joint(mv(0, 'Encore', FOE0), pass(1)), [oppMove(s, 0, 'Knock Off', {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    const none = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Knock Off', {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    expect(enc).toBeCloseTo(none, 6);
  });
  it('cov:imprison Imprison stops a slower foe that chose a move the user has', () => {
    const s = world(FAST(['Imprison', 'Knock Off']), reveal('Incineroar', 'Intimidate', 'Sitrus Berry'));
    const hurt = (foeMove: string, my: ReturnType<typeof mv>) =>
      resolvePair(ctxOf(s), joint(my, pass(1)), [oppMove(s, 0, foeMove, {kind: 'foe', slot: 1}), oppPass(1)]).taken[1];
    const shared = hurt('Knock Off', mv(0, 'Imprison', SELF));
    expect(shared).toBeLessThan(hurt('Knock Off', pass(0)) * 0.2);
    expect(hurt('Flare Blitz', mv(0, 'Imprison', SELF))).toBeCloseTo(hurt('Flare Blitz', pass(0)), 6);
  });
  it('cov:trick Trick of a Choice Scarf onto a Trick Room setter is worth ValueWeights.choiceLock more than of another item', () => {
    const val = (item: string) => {
      const s = world(FAST(['Trick', 'Close Combat'], item), reveal('Incineroar', 'Intimidate', 'Leftovers'));
      return resolvePair(ctxOf(s), joint(mv(0, 'Trick', FOE0), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
    };
    expect(val('Choice Scarf') - val('Life Orb')).toBeCloseTo(TURN_CONFIG.value.choiceLock, 6);
    expect(val('Life Orb')).toBeCloseTo(0, 6); // Leftovers for Life Orb: the two item values cancel
  });
  it('cov:trick Trick takes a held item away from a target that has one, and fails on Sticky Hold or a Mega Stone', () => {
    const val = (ability: string, item: string) => {
      const s = world(FAST(['Trick', 'Close Combat'], 'Life Orb'), reveal('Incineroar', ability, item));
      return resolvePair(ctxOf(s), joint(mv(0, 'Trick', FOE0), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
    };
    expect(val('Intimidate', 'Choice Specs')).toBeLessThan(val('Intimidate', 'Leftovers'));
    expect(val('Sticky Hold', 'Leftovers')).toBeCloseTo(0, 6);
    const s = world(FAST(['Trick', 'Close Combat'], 'Garchompite Z'), reveal('Incineroar', 'Intimidate', 'Leftovers'));
    expect(resolvePair(ctxOf(s), joint(mv(0, 'Trick', FOE0), pass(1)), [oppPass(0), oppPass(1)]).statusValue).toBeCloseTo(0, 6);
  });
  it('cov:perish-song Perish Song is worth the trap: foes held by a Mega Gengar\'s Shadow Tag cost perish, others perishSwitchCost', () => {
    const G = mk('Gengar', 'Timid', [0, 0, 0, 32, 0, 32], {item: 'Gengarite', ability: 'Shadow Tag', moves: ['Perish Song', 'Shadow Ball']});
    const open = scenario({me: [G, KING, G, KING], opp: OPP});
    const mega = scenario({me: [G, KING, G, KING], opp: OPP, events: [{type: 'MoveUsed', side: 'me', species: 'Gengar-Mega', move: 'Shadow Ball'}]});
    const val = (s: BattleState) => resolvePair(ctxOf(s), joint(mv(0, 'Perish Song', SELF), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
    const w = TURN_CONFIG.value;
    expect(val(open)).toBeCloseTo(0, 6); // both sides can leave: two foes and two of mine cancel
    expect(val(mega)).toBeCloseTo(2 * (w.perish - w.perishSwitchCost), 6);
  });
  it('cov:perish-song a Soundproof mon is not counted', () => {
    const G = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Perish Song', 'Moonblast']});
    const s = scenario({me: [G, KING, G, KING], opp: OPP, events: reveal('Incineroar', 'Soundproof')});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Perish Song', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.statusValue).toBeCloseTo(-TURN_CONFIG.value.perishSwitchCost, 6); // Incineroar is skipped: one foe (+10) and two of mine (-20)
  });
  it('cov:spiky-shield a contact attacker that Spiky Shield blocks loses 1/8 of its HP; a distance move and Protect do not', () => {
    const s = world(FAST(['Close Combat', 'Poison Jab', 'Protect']), reveal('Incineroar', 'Intimidate'));
    const taken = (move: string, shield: string) =>
      resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [protectInfo(s, 0, shield), oppPass(1)]).taken[0];
    expect(taken('Close Combat', 'Spiky Shield')).toBeCloseTo(12.5, 6);
    expect(taken('Close Combat', 'Protect')).toBeCloseTo(0, 6);
    const g = scenario({me: [mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Dragon Pulse', 'Earthquake']}), KING, KING, KING], opp: OPP});
    expect(resolvePair(ctxOf(g), joint(mv(0, 'Dragon Pulse', FOE0), pass(1)), [protectInfo(g, 0, 'Spiky Shield'), oppPass(1)]).taken[0]).toBeCloseTo(0, 6);
  });
  it('cov:expanding-force on Psychic Terrain the move hits both foes; off it, one', () => {
    const G = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Expanding Force', 'Moonblast']});
    const hits = (events: Record<string, unknown>[]) => {
      const s = scenario({me: [G, KING, G, KING], opp: ['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], events});
      return resolvePair(ctxOf(s), joint(mv(0, 'Expanding Force', events.length ? {kind: 'spreadFoes'} : FOE0), pass(1)), IDLE).dealt;
    };
    const on = hits([{type: 'FieldChanged', kind: 'terrain', value: 'Psychic'}]);
    const off = hits([]);
    expect(on[0]).toBeGreaterThan(0);
    expect(on[1]).toBeGreaterThan(0);
    expect(off[1]).toBe(0);
    expect(on[0]).toBeGreaterThan(off[0] * 0.9);
    // The legal actions follow: a spread target on the terrain, single foe targets off it.
    const kinds = (events: Record<string, unknown>[]) => new Set(legalActions(scenario({me: [G, KING, G, KING], opp: OPP, events}), 0, TURN_CONFIG)
      .flatMap(a => (a.kind === 'move' && a.move === 'Expanding Force' ? [a.target.kind] : [])));
    expect([...kinds([{type: 'FieldChanged', kind: 'terrain', value: 'Psychic'}])]).toEqual(['spreadFoes']);
    expect([...kinds([])].sort()).toEqual(['foe']);
  });
});

describe('confusion and accuracy drops (M7c C6)', () => {
  const FLY = (moves: string[]) => mk('Clefable', 'Modest', [0, 0, 32, 0, 0, 32], {moves});
  const world = (lead: ReturnType<typeof mk>, events: Record<string, unknown>[] = []) =>
    scenario({me: [lead, KING, lead, KING], opp: ['Rillaboom', 'Garchomp', 'Incineroar', 'Sneasler'], events});
  const conf = (move: string, events: Record<string, unknown>[] = [], foe = FOE0) => {
    const s = world(FLY([move, 'Moonblast']), [...reveal('Rillaboom', 'Overgrow', 'Sitrus Berry'), ...events]);
    return resolvePair(ctxOf(s), joint(mv(0, move, foe), pass(1)), IDLE).statusValue;
  };

  it('cov:confusion Hurricane values a 30% confusion on the target; Own Tempo, Misty Terrain and a confused target take it away', () => {
    const v = conf('Hurricane');
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(0.3 * TURN_CONFIG.value.confusion + 1e-9);
    expect(conf('Hurricane', [{type: 'AbilityRevealed', side: 'opp', species: 'Rillaboom', ability: 'Own Tempo'}])).toBeCloseTo(0, 6);
    expect(conf('Hurricane', [{type: 'FieldChanged', kind: 'terrain', value: 'Misty'}])).toBeCloseTo(0, 6);
    expect(conf('Hurricane', [{type: 'VolatileChanged', side: 'opp', species: 'Rillaboom', volatile: 'confusion', value: true}])).toBeCloseTo(0, 6);
  });
  it('cov:confusion Hurricane\'s confusion is worth more than Moonblast\'s nothing, and the table lists the 30% and 100% rows', () => {
    expect(conf('Moonblast')).toBeCloseTo(0, 6);
    for (const id of COVERS['cov:confusion']) expect(conf(id)).toBeGreaterThan(0);
  });
  it('cov:accuracy-drop Muddy Water drops Attack and Special Attack by accDropEquiv x the stage, answered by Keen Eye and Clear Body', () => {
    const eq = TURN_CONFIG.value.accDropEquiv;
    expect(eq).toBeCloseTo(0.75, 9);
    expect(accuracyStages('Overgrow', -1, eq)).toEqual({atk: -0.75, spa: -0.75});
    expect(accuracyStages('Keen Eye', -1, eq)).toEqual({});
    expect(accuracyStages('Illuminate', -1, eq)).toEqual({});
    expect(accuracyStages('Clear Body', -1, eq)).toEqual({});
    expect(accuracyStages('Contrary', -1, eq)).toEqual({atk: 0.75, spa: 0.75});
    expect(accuracyStages('Defiant', -1, eq)).toEqual({atk: 1.25, spa: -0.75});
    const run1 = (ability: string) => {
      const s = world(FLY(['Muddy Water', 'Moonblast']), reveal('Rillaboom', ability, 'Sitrus Berry'));
      const o = resolvePair(ctxOf(s), joint(mv(0, 'Muddy Water', FOE0), pass(1)), IDLE);
      return {atk: o.stages!.opp[0].atk ?? 0, spa: o.stages!.opp[0].spa ?? 0, value: valueOf(o, TURN_CONFIG.value)};
    };
    const plain = run1('Overgrow'), keen = run1('Keen Eye');
    expect(plain.atk).toBeLessThan(0);
    expect(plain.spa).toBeCloseTo(plain.atk, 9);
    expect(keen.atk).toBeCloseTo(0, 9);
    expect(plain.value).toBeGreaterThan(keen.value);
  });
  it('cov:accuracy-drop every accuracy-only secondary in the table is listed with its family', () => {
    expect(COVERS['cov:accuracy-drop'].length).toBeGreaterThan(3);
    for (const id of COVERS['cov:accuracy-drop']) {
      const s = world(FLY([id, 'Moonblast']), reveal('Rillaboom', 'Overgrow', 'Sitrus Berry'));
      const o = resolvePair(ctxOf(s), joint(mv(0, id, FOE0), pass(1)), IDLE);
      expect(o.stages!.opp[0].atk ?? 0, id).toBeLessThan(0);
    }
  });
});
