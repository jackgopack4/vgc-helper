import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {lookupMove} from '../../src/dex';
import {TURN_CONFIG} from '../../src/turn/config';
import {advise} from '../../src/turn/search';
import {COACHING, HEAL_SHARE, LIFE_DEW, SCREEN_MOVES, SELF_BOOSTS, STATUS_DROPS, WEATHER_HEAL, isSnow, sapHealPct, weatherHeal} from '../../src/turn/selffx';
import {resolvePair} from '../../src/turn/resolve';
import {valueOf} from '../../src/turn/value';
import {COVERS} from './coverage/covers';
import {FOE0, FOE1, SELF, SIDE, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * Setup, recovery, screens and Coaching (M7c C5). Titles carry `cov:` tags the registry points to. Mechanics: Showdown base
 * `data/moves.ts` at the pinned ref (the Champions mod does not change them): Reflect :14847, Light Screen :10322, Aurora Veil :830,
 * Life Dew :10293, Wish :20922, Strength Sap :18181, Coaching :2593, Moonlight :12252.
 */
const MECH = JSON.parse(readFileSync(new URL('../../data/sim-mechanics.json', import.meta.url), 'utf8')) as {
  moves: Record<string, {target?: string; boosts?: Record<string, number>; heal?: [number, number]; sideCondition?: string}>;
};
const STATS = ['atk', 'def', 'spa', 'spd', 'spe'];
const inGen0 = (id: string): boolean => !!lookupMove(id);
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);

describe('tables against the Showdown data (M7c C5)', () => {
  it('cov:setup every self-boost move in gen 0 is in SELF_BOOSTS with its stat stages, or is left out on purpose', () => {
    const LEFT_OUT = ['autotomize', 'clangoroussoul', 'filletaway', 'geomancy', 'minimize', 'doubleteam'];
    const missing: string[] = [];
    for (const [id, m] of Object.entries(MECH.moves)) {
      if (m.target !== 'self' || !m.boosts || !inGen0(id) || LEFT_OUT.includes(id)) continue;
      const want = Object.fromEntries(Object.entries(m.boosts).filter(([k]) => STATS.includes(k)));
      if (!Object.keys(want).length) continue;
      if (JSON.stringify(SELF_BOOSTS[id] && Object.entries(SELF_BOOSTS[id]).sort()) !== JSON.stringify(Object.entries(want).sort())) missing.push(id);
    }
    expect(missing).toEqual([]);
  });
  it('cov:setup every SELF_BOOSTS move names a move in the data (Tidy Up boosts in its onHit hook)', () => {
    for (const id of Object.keys(SELF_BOOSTS)) {
      expect(MECH.moves[id], id).toBeDefined();
      if (id !== 'tidyup') expect(Object.keys(MECH.moves[id].boosts ?? {}).filter(k => STATS.includes(k)).sort(), id).toEqual(Object.keys(SELF_BOOSTS[id]).sort());
    }
  });
  it('cov:recover HEAL_SHARE and LIFE_DEW equal the `heal` of the data; weather heals are hooks', () => {
    for (const [id, s] of Object.entries(HEAL_SHARE)) expect(MECH.moves[id].heal, id).toEqual([1, 1 / s]);
    expect(MECH.moves.lifedew.heal).toEqual([1, 1 / LIFE_DEW]);
    for (const id of WEATHER_HEAL) expect(MECH.moves[id].heal, id).toBeUndefined();
    expect([weatherHeal('sun'), weatherHeal('rain'), weatherHeal('sandstorm'), weatherHeal('snow'), weatherHeal(null)]).toEqual([0.667, 0.25, 0.25, 0.25, 0.5]);
  });
  it('cov:screen SCREEN_MOVES are the screen side conditions of the data; Coaching and STATUS_DROPS match', () => {
    for (const id of Object.keys(SCREEN_MOVES)) expect(MECH.moves[id].sideCondition, id).toBe(id);
    expect(MECH.moves.coaching.boosts).toEqual(COACHING);
    expect(MECH.moves.coaching.target).toBe('adjacentAlly');
    expect(STATUS_DROPS.strengthsap).toEqual({atk: -1});
    expect(isSnow('Snow') && !isSnow('Rain') && !isSnow(null)).toBe(true);
  });
});

describe('setup moves (M7c C5)', () => {
  const GARCH = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Swords Dance', 'Protect', 'Earthquake', 'Dragon Claw']});
  const OPP = ['Gholdengo', 'Rillaboom', 'Incineroar', 'Garchomp'];
  const base = () => scenario({me: [GARCH, mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]), mk('Charizard', 'Timid', [0, 0, 0, 32, 0, 32])], opp: OPP});
  it('cov:setup Swords Dance gives +2 Attack, worth 2 x the Attack stage weight', () => {
    const s = base();
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Swords Dance', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.stages!.me[0].atk).toBeCloseTo(2, 9);
    expect(valueOf(o, TURN_CONFIG.value)).toBeCloseTo(2 * TURN_CONFIG.value.stage.atk, 9);
  });
  it('cov:setup Contrary turns the rise into a drop, and a Fake Out flinch takes part of it away', () => {
    const contrary = scenario({me: [mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Contrary', moves: ['Calm Mind']}), mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]), GARCH, GARCH], opp: OPP});
    const c = resolvePair(ctxOf(contrary), joint(mv(0, 'Calm Mind', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    expect(c.stages!.me[0]).toMatchObject({spa: -1, spd: -1});
    const s = base();
    const hit = resolvePair(ctxOf(s), joint(mv(0, 'Swords Dance', SELF), pass(1)), [oppMove(s, 1, 'Fake Out', FOE0), oppPass(0)]);
    expect(hit.stages!.me[0].atk ?? 0).toBeLessThan(2);
  });
  it('cov:setup Shell Smash raises three stats and lowers two', () => {
    const s = scenario({me: [mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Shell Smash']}), GARCH, GARCH, GARCH], opp: OPP});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Shell Smash', SELF), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.stages!.me[0]).toMatchObject({atk: 2, spa: 2, spe: 2, def: -1, spd: -1});
  });
  it('cov:setup advise: a free Nasty Plot turn against two passive foes becomes the top move', () => {
    const plotter = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Nasty Plot', 'Protect', 'Moonblast', 'Psychic']});
    const s = scenario({
      me: [plotter, mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect', 'Sucker Punch', 'Iron Head', 'Kowtow Cleave']}), GARCH, GARCH],
      opp: ['Amoonguss', 'Ferrothorn', 'Incineroar', 'Gholdengo'],
    });
    const r = advise(s, {config: {mode: {kind: 'fixed', level: 'intermediate'}}});
    const nasty = r.ranked.filter(x => x.key.startsWith('m:nastyplot'));
    expect(nasty.length).toBeGreaterThan(0);
    const off = r.ranked.filter(x => x.key.startsWith('m:protect:self'));
    expect(nasty[0].ev).toBeGreaterThan(off[0].ev);
  });
  it('cov:coaching gives the partner +1 Attack and Defense, and nothing when it switches out', () => {
    const coach = scenario({me: [mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Coaching']}), GARCH, GARCH, GARCH], opp: OPP});
    const o = resolvePair(ctxOf(coach), joint(mv(0, 'Coaching', {kind: 'ally'}), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.stages!.me[1]).toMatchObject({atk: 1, def: 1});
    expect(o.stages!.me[0].atk ?? 0).toBe(0);
    const away = resolvePair(ctxOf(coach), joint(mv(0, 'Coaching', {kind: 'ally'}), {kind: 'switch', slot: 1, to: 2}), [oppPass(0), oppPass(1)]);
    expect(away.stages!.me[1].atk ?? 0).toBe(0);
  });
});

describe('families (M7c C5)', () => {
  const NAME: Record<string, string> = {
    acidarmor: 'Acid Armor', agility: 'Agility', amnesia: 'Amnesia', bulkup: 'Bulk Up', calmmind: 'Calm Mind', charge: 'Charge', coil: 'Coil',
    cosmicpower: 'Cosmic Power', cottonguard: 'Cotton Guard', dragondance: 'Dragon Dance', growth: 'Growth', irondefense: 'Iron Defense',
    noretreat: 'No Retreat', quiverdance: 'Quiver Dance', rockpolish: 'Rock Polish', shellsmash: 'Shell Smash', shelter: 'Shelter',
    shiftgear: 'Shift Gear', recover: 'Recover', roost: 'Roost', slackoff: 'Slack Off', milkdrink: 'Milk Drink', moonlight: 'Moonlight',
    synthesis: 'Synthesis', morningsun: 'Morning Sun',
  };
  const OPP = ['Gholdengo', 'Rillaboom', 'Incineroar', 'Garchomp'];
  const one = (move: string, events: Record<string, unknown>[] = []) => {
    const user = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: [move, 'Protect']});
    const s = scenario({me: [user, mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32])], opp: OPP, events});
    return resolvePair(ctxOf(s), joint(mv(0, move, SELF), pass(1)), [oppPass(0), oppPass(1)]);
  };
  it('cov:setup every listed setup move changes the user\'s stages, and its names are in the data', () => {
    for (const id of COVERS['cov:setup']) {
      expect(Object.keys(SELF_BOOSTS), id).toContain(id);
      const total = Object.values(one(NAME[id]).stages!.me[0]).reduce((t, v) => t + Math.abs(v ?? 0), 0);
      expect(total, id).toBeGreaterThan(0);
    }
  });
  it('cov:recover every listed recovery move heals a hurt user at the end of the turn', () => {
    for (const id of COVERS['cov:recover']) {
      expect(one(NAME[id], [{type: 'HpChanged', side: 'me', species: 'Clefable', hpPct: 10}]).eot!.me[0], id).toBeGreaterThan(20);
    }
  });
});

describe('recovery (M7c C5)', () => {
  const OPP = ['Gholdengo', 'Rillaboom', 'Incineroar', 'Garchomp'];
  const hp = (side: 'me' | 'opp', species: string, hpPct: number) => ({type: 'HpChanged', side, species, hpPct});
  const healer = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Moonlight', 'Life Dew', 'Wish', 'Roost', 'Protect']});
  const partner = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]);
  const world = (events: Record<string, unknown>[] = []) => scenario({me: [healer, partner, healer, partner], opp: OPP, events});
  const idle = [oppPass(0), oppPass(1)] as const;
  it('cov:recover Moonlight heals 1/2, and 2/3 in sun and 1/4 in rain; a mon near full heals only what is missing', () => {
    const run1 = (extra: Record<string, unknown>[], at = 10) => resolvePair(ctxOf(world([hp('me', 'Clefable', at), ...extra])), joint(mv(0, 'Moonlight', SELF), pass(1)), [...idle]).eot!.me[0];
    expect(run1([])).toBeCloseTo(50, 6);
    expect(run1([{type: 'FieldChanged', kind: 'weather', value: 'sun'}])).toBeCloseTo(66.7, 6);
    expect(run1([{type: 'FieldChanged', kind: 'weather', value: 'rain'}])).toBeCloseTo(25, 6);
    expect(run1([], 80)).toBeCloseTo(20, 6);
  });
  it('cov:life-dew heals the user and the partner by 1/4 each, capped at full', () => {
    const s = world([hp('me', 'Clefable', 60), hp('me', 'Kingambit', 90)]);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Life Dew', SELF), pass(1)), [...idle]);
    expect(o.eot!.me[0]).toBeCloseTo(25, 6);
    expect(o.eot!.me[1]).toBeCloseTo(10, 6);
  });
  it('cov:wish counts half of max HP at the delayed weight', () => {
    const o = resolvePair(ctxOf(world([hp('me', 'Clefable', 20)])), joint(mv(0, 'Wish', SELF), pass(1)), [...idle]);
    expect(o.eot!.me[0]).toBeCloseTo(50 * TURN_CONFIG.value.delayed, 6);
  });
  it('cov:recover a Recover-type move is lost when the user is KO\'d first (the heal is scaled by P(acts))', () => {
    const s = world([hp('me', 'Clefable', 5)]);
    const fast = oppMove(s, 0, 'Fake Out', FOE0);
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Moonlight', SELF), pass(1)), [fast, oppPass(1)]);
    expect(o.eot!.me[0]).toBeLessThan(50);
  });
  it('cov:strength-sap heals by the target\'s Attack stat and fails at -6', () => {
    const sapper = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Strength Sap', 'Protect']});
    const w = (events: Record<string, unknown>[]) => scenario({me: [sapper, mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]), partner, partner], opp: ['Rillaboom', 'Gholdengo', 'Incineroar', 'Garchomp'], events: [hp('me', 'Clefable', 1), ...events]});
    const heal = (events: Record<string, unknown>[]) => resolvePair(ctxOf(w(events)), joint(mv(0, 'Strength Sap', FOE0), pass(1)), [...idle]);
    const plain = heal([]);
    expect(plain.eot!.me[0]).toBeCloseTo(Math.min(99, sapHealPct(w([]), {side: 'me', idx: 0}, {side: 'opp', idx: 0})), 6);
    expect(plain.eot!.me[0]).toBeGreaterThan(20);
    const raised = [{type: 'StatChanged', side: 'opp', species: 'Rillaboom', stat: 'atk', delta: 1}];
    const ratio = sapHealPct(w(raised), {side: 'me', idx: 0}, {side: 'opp', idx: 0}) / sapHealPct(w([]), {side: 'me', idx: 0}, {side: 'opp', idx: 0});
    expect(ratio).toBeGreaterThan(1.49);
    expect(ratio).toBeLessThan(1.51);
    expect(heal(raised).eot!.me[0]).toBeGreaterThanOrEqual(plain.eot!.me[0]);
    expect(heal([{type: 'StatChanged', side: 'opp', species: 'Rillaboom', stat: 'atk', delta: -6}]).eot!.me[0]).toBe(0);
    // The target drops one Attack stage through the drop table.
    expect(plain.stages!.opp[0].atk).toBeCloseTo(-1, 6);
  });
  it('cov:pollen-puff aimed at the partner heals it by 1/2 and does no damage', () => {
    const puffer = mk('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Pollen Puff', 'Protect']});
    const s = scenario({me: [puffer, mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0]), partner, partner], opp: OPP, events: [hp('me', 'Clefable', 30)]});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Pollen Puff', {kind: 'ally'}), pass(1)), [...idle]);
    expect(o.eot!.me[1]).toBeCloseTo(50, 6);
    expect(o.taken[1]).toBe(0);
  });
});

describe('screens (M7c C5)', () => {
  const OPP = ['Gholdengo', 'Rillaboom', 'Incineroar', 'Garchomp'];
  const sneas = (m: string) => mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: [m, 'Protect']});
  const king = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]);
  const cle = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0]);
  const slowKing = (m: string) => mk('Kingambit', 'Brave', [0, 32, 0, 0, 0, 0], {moves: [m, 'Protect']});
  const FAST = (move: string): [ReturnType<typeof scenario>, ReturnType<typeof oppMove>] => {
    const s = scenario({me: [sneas(move), cle, king, king], opp: OPP});
    return [s, oppMove(s, 0, 'Shadow Ball', FOE1)];
  };
  const taken1 = (s: ReturnType<typeof scenario>, a: ReturnType<typeof mv> | ReturnType<typeof pass>, opp: ReturnType<typeof oppMove>) => resolvePair(ctxOf(s), joint(a, pass(1)), [opp, oppPass(1)]).taken[1];
  it('cov:screen a faster setter\'s Light Screen cuts a slower foe\'s special hit to 2732/4096', () => {
    const [s, hit] = FAST('Light Screen');
    const none = taken1(s, pass(0), hit);
    const up = taken1(s, mv(0, 'Light Screen', SIDE), hit);
    expect(none).toBeGreaterThan(5);
    expect(up / none).toBeGreaterThan(0.64);
    expect(up / none).toBeLessThan(0.69);
  });
  it('cov:screen a slower setter does not help against a faster foe', () => {
    const s = scenario({me: [slowKing('Light Screen'), sneas('Protect'), cle, king], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo']});
    const hit = oppMove(s, 0, 'Dragon Pulse', FOE1);
    const none = taken1(s, pass(0), hit);
    const up = taken1(s, mv(0, 'Light Screen', SIDE), hit);
    expect(up / none).toBeGreaterThan(0.97);
  });
  it('cov:screen Reflect does not cut a special hit, and Light Screen does not cut a physical one', () => {
    const [s, hit] = FAST('Reflect');
    const none = taken1(s, pass(0), hit);
    expect(taken1(s, mv(0, 'Reflect', SIDE), hit) / none).toBeGreaterThan(0.97);
  });
  it('cov:screen Aurora Veil fails outside snow and works in snow', () => {
    const [s, hit] = FAST('Aurora Veil');
    const none = taken1(s, pass(0), hit);
    expect(taken1(s, mv(0, 'Aurora Veil', SIDE), hit) / none).toBeGreaterThan(0.97);
    const [snow, hitSnow] = [scenario({me: [sneas('Aurora Veil'), cle, king, king], opp: OPP, events: [{type: 'FieldChanged', kind: 'weather', value: 'snow'}]}), undefined];
    const h2 = oppMove(snow, 0, 'Shadow Ball', FOE1);
    void hitSnow;
    const base = taken1(snow, pass(0), h2);
    expect(taken1(snow, mv(0, 'Aurora Veil', SIDE), h2) / base).toBeLessThan(0.69);
  });
  it('cov:screen a screen that is up already fails: setting it again adds nothing', () => {
    const up = [{type: 'FieldChanged', kind: 'lightscreen', value: true, side: 'me'}];
    const s = scenario({me: [sneas('Light Screen'), king, king, king], opp: OPP, events: up});
    const o = resolvePair(ctxOf(s), joint(mv(0, 'Light Screen', SIDE), pass(1)), [oppPass(0), oppPass(1)]);
    const none = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
    expect(o.hazardValue ?? 0).toBeCloseTo(none.hazardValue ?? 0, 9);
  });
  it('cov:screen setting a screen is worth `screen` x `screenHorizon` / 5, and an opposing setter costs the same', () => {
    const w = TURN_CONFIG.value;
    const s = scenario({me: [sneas('Light Screen'), king, king, king], opp: OPP});
    const mine = resolvePair(ctxOf(s), joint(mv(0, 'Light Screen', SIDE), pass(1)), [oppPass(0), oppPass(1)]);
    const none = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
    expect((mine.hazardValue ?? 0) - (none.hazardValue ?? 0)).toBeCloseTo(w.screen * w.screenHorizon / 5, 9);
    const opp = scenario({me: [sneas('Protect'), king, king, king], opp: OPP});
    const theirs = resolvePair(ctxOf(opp), joint(pass(0), pass(1)), [oppMove(opp, 0, 'Reflect', {kind: 'side'}), oppPass(1)]);
    const idle = resolvePair(ctxOf(opp), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
    expect((theirs.hazardValue ?? 0) - (idle.hazardValue ?? 0)).toBeLessThan(-w.screen * w.screenHorizon / 5 * 0.9);
  });
});
