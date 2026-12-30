import {beforeEach, describe, expect, it} from 'vitest';
import {calcDamage, clearCalcCache, type CalcMon} from '../../src';
import {toFieldState} from '../../src/state/select';
import {isGrounded} from '../../src/turn/order';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario} from './helpers';

/**
 * Field timers, Gravity, Magic Room and Wonder Room (M7b A12). Titles carry `cov:` tags the registry points to.
 * Showdown data/items.ts: Heat Rock, Damp Rock, Smooth Rock and Icy Rock extend weather to 8 turns, Terrain Extender terrain,
 * Light Clay the screens. data/moves.ts: Gravity, Magic Room and Wonder Room last 5 turns.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], moves = ['Protect']) => mkSet(species, nature, sp, {moves});
const K = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], ['Dragon Claw', 'Trick Room', 'Protect']);
const world = (events: Record<string, unknown>[] = [], opp = ['Rillaboom', 'Incineroar', 'Charizard', 'Sneasler']) =>
  scenario({me: [K, mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0])], opp, events});
const item = (species: string, name: string) => ({type: 'ItemRevealed', side: 'opp', species, item: name});
const field = (kind: string, value: string | boolean, extra: Record<string, unknown> = {}) => ({type: 'FieldChanged', kind, value, ...extra});
const RILL = {by: {side: 'opp', species: 'Rillaboom'}, side: 'opp'};
const turns = (n: number) => Array.from({length: n}, () => ({type: 'TurnEnded'}));

describe('extending items (M7b A12)', () => {
  it('cov:damp-rock a weather set by a holder of its Rock lasts 8 turns, any other weather 5', () => {
    expect(world([item('Rillaboom', 'Damp Rock'), field('weather', 'rain', {by: {side: 'opp', species: 'Rillaboom'}})]).field.weather?.turnsLeft).toBe(8);
    expect(world([field('weather', 'rain')]).field.weather?.turnsLeft).toBe(5);
    // The wrong Rock does nothing; a Rock on a mon that did not set it does nothing.
    expect(world([item('Rillaboom', 'Heat Rock'), field('weather', 'rain', {by: {side: 'opp', species: 'Rillaboom'}})]).field.weather?.turnsLeft).toBe(5);
    expect(world([item('Rillaboom', 'Damp Rock'), field('weather', 'rain', {by: {side: 'opp', species: 'Incineroar'}})]).field.weather?.turnsLeft).toBe(5);
  });
  it('cov:rocks each Rock goes with its own weather', () => {
    for (const [rock, w] of [['Heat Rock', 'sun'], ['Damp Rock', 'rain'], ['Smooth Rock', 'sand'], ['Icy Rock', 'snow']] as const) {
      expect(world([item('Rillaboom', rock), field('weather', w, {by: {side: 'opp', species: 'Rillaboom'}, side: 'opp'})]).field.weather?.turnsLeft, rock).toBe(8);
    }
  });
  it('without a named setter only an active holder on the event\'s side counts (M7c C4)', () => {
    expect(world([item('Incineroar', 'Smooth Rock'), field('weather', 'sand', {side: 'opp'})]).field.weather?.turnsLeft).toBe(8);
    expect(world([item('Incineroar', 'Smooth Rock'), field('weather', 'sand', {side: 'me'})]).field.weather?.turnsLeft).toBe(5);
    expect(world([item('Incineroar', 'Smooth Rock'), field('weather', 'sand')]).field.weather?.turnsLeft).toBe(5);
  });
  it('cov:terrain-extender terrain lasts 8 turns with it', () => {
    expect(world([item('Rillaboom', 'Terrain Extender'), field('terrain', 'grassy', {by: {side: 'opp', species: 'Rillaboom'}, side: 'opp'})]).field.terrain?.turnsLeft).toBe(8);
    expect(world([field('terrain', 'grassy')]).field.terrain?.turnsLeft).toBe(5);
  });
  it('cov:light-clay screens last 8 turns on the side whose mon holds it, 5 on the other', () => {
    const s = world([item('Rillaboom', 'Light Clay'), field('reflect', true, {side: 'opp'}), field('lightscreen', true, {side: 'opp'}), field('auroraveil', true, {side: 'opp'}), field('reflect', true, {side: 'me'})]);
    expect(s.field.sides.opp.reflect?.turnsLeft).toBe(8);
    expect(s.field.sides.opp.lightScreen?.turnsLeft).toBe(8);
    expect(s.field.sides.opp.auroraVeil?.turnsLeft).toBe(8);
    expect(s.field.sides.me.reflect?.turnsLeft).toBe(5);
  });
  it('an item shown right after the field starts lengthens it; a field already one turn old keeps its length', () => {
    const a = world([field('weather', 'rain', RILL), item('Rillaboom', 'Damp Rock')]);
    expect(a.field.weather?.turnsLeft).toBe(8);
    const b = world([field('weather', 'rain', RILL), ...turns(1), item('Rillaboom', 'Damp Rock')]);
    expect(b.field.weather?.turnsLeft).toBe(4);
    const c = world([field('reflect', true, {side: 'opp', by: {side: 'opp', species: 'Rillaboom'}}), item('Rillaboom', 'Light Clay')]);
    expect(c.field.sides.opp.reflect?.turnsLeft).toBe(8);
  });
  it('the longer weather runs down turn by turn and ends after 8 turn ends', () => {
    const s = world([item('Rillaboom', 'Heat Rock'), field('weather', 'sun', RILL), ...turns(7)]);
    expect(s.field.weather?.turnsLeft).toBe(1);
    expect(world([item('Rillaboom', 'Heat Rock'), field('weather', 'sun', RILL), ...turns(8)]).field.weather).toBeUndefined();
  });
});

describe('Gravity, Magic Room, Wonder Room (M7b A12)', () => {
  beforeEach(() => clearCalcCache());
  it('cov:gravity events start the three fields for 5 turns; they end after 5 turn ends or on an off event', () => {
    const s = world([field('gravity', true), field('magicroom', true), field('wonderroom', true)]);
    expect(s.field.gravity?.turnsLeft).toBe(5);
    expect(s.field.magicRoom?.turnsLeft).toBe(5);
    expect(s.field.wonderRoom?.turnsLeft).toBe(5);
    expect(toFieldState(s)).toMatchObject({gravity: true, magicRoom: true, wonderRoom: true});
    expect(toFieldState(world([field('gravity', true), ...turns(5)])).gravity).toBe(false);
    expect(toFieldState(world([field('magicroom', true), field('magicroom', false)])).magicRoom).toBe(false);
  });
  const GARCH: CalcMon = {species: 'Garchomp', nature: 'Jolly', ability: 'Rough Skin', statPoints: {atk: 32, spe: 32, hp: 2}};
  const ZARD: CalcMon = {species: 'Charizard', nature: 'Timid', ability: 'Blaze', statPoints: {spa: 32, spe: 32, hp: 2}};
  it('cov:gravity the calc lets Ground moves hit a Flying type under Gravity', () => {
    const o = {attackerSide: 'me' as const};
    expect(calcDamage(GARCH, 'Earthquake', ZARD, {}, o).max).toBe(0);
    expect(calcDamage(GARCH, 'Earthquake', ZARD, {gravity: true}, o).max).toBeGreaterThan(0);
  });
  it('cov:gravity a Flying type or a Levitate holder counts as grounded under Gravity', () => {
    const s = world();
    expect(isGrounded(s, {side: 'opp', idx: 2})).toBe(0);
    expect(isGrounded(world([field('gravity', true)]), {side: 'opp', idx: 2})).toBe(1);
  });
  it('cov:wonder-room the calc swaps Defense and Special Defense: a physical move meets the target\'s Special Defense', () => {
    const inc: CalcMon = {species: 'Incineroar', nature: 'Careful', ability: 'Blaze', statPoints: {hp: 32, spd: 32, def: 2}};
    const o = {attackerSide: 'me' as const};
    const base = calcDamage(GARCH, 'Dragon Claw', inc, {}, o).max;
    expect(calcDamage(GARCH, 'Dragon Claw', inc, {wonderRoom: true}, o).max).toBeLessThan(base * 0.8);
  });
  it('cov:magic-room the calc turns items off', () => {
    const orb: CalcMon = {...GARCH, item: 'Life Orb'};
    const o = {attackerSide: 'me' as const};
    const base = calcDamage(orb, 'Dragon Claw', ZARD, {}, o).max;
    expect(calcDamage(orb, 'Dragon Claw', ZARD, {magicRoom: true}, o).max).toBeLessThan(base * 0.9);
  });
  it('cov:magic-room Leftovers heal nothing in Magic Room', () => {
    const heal = (events: Record<string, unknown>[]) => {
      const s = world([{type: 'AbilityRevealed', side: 'opp', species: 'Rillaboom', ability: 'Overgrow'}, item('Rillaboom', 'Leftovers'), ...events]);
      return resolvePair(ctxOf(s), joint(mv(0, 'Dragon Claw', FOE0), pass(1)), [oppPass(0), oppPass(1)]).eot!.opp[0]!;
    };
    expect(heal([])).toBeGreaterThan(0);
    expect(heal([field('magicroom', true)])).toBeCloseTo(0, 9);
  });
});

describe('field value uses the turns left (M7b A12)', () => {
  it('cov:field-timer ending a Trick Room with 1 turn left is worth less than ending one with 4 left', () => {
    // Two slow leads against two fast foes: Trick Room (or ending it) changes the order a lot.
    const slow = mk('Conkeldurr', 'Brave', [0, 32, 0, 0, 0, 0], ['Trick Room', 'Protect']);
    const tr = (n: number) => {
      const s = scenario({me: [slow, mk('Basculegion', 'Brave', [0, 32, 0, 0, 0, 0]), K, slow], opp: ['Sneasler', 'Garchomp', 'Rillaboom', 'Incineroar'], events: [field('trickroom', true), ...turns(5 - n)]});
      return resolvePair(ctxOf(s), joint(mv(0, 'Trick Room', {kind: 'field'}), pass(1)), [oppPass(0), oppPass(1)]).fieldDelta.trickRoom;
    };
    const one = Math.abs(tr(1)), four = Math.abs(tr(4));
    expect(world([field('trickroom', true), ...turns(4)]).field.trickRoom?.turnsLeft).toBe(1);
    expect(one).toBeLessThan(four);
    expect(one).toBeCloseTo(0, 9);
    expect(four).toBeGreaterThan(0.1);
  });
});

describe('Tailwind timer (M7c C9)', () => {
  const setter = mk('Talonflame', 'Jolly', [0, 32, 0, 0, 0, 32], ['Tailwind', 'Protect']);
  const mine = [setter, mk('Conkeldurr', 'Brave', [0, 32, 0, 0, 0, 0]), K, K];
  const foes = ['Sneasler', 'Garchomp', 'Rillaboom', 'Incineroar'];
  const gain = (events: Record<string, unknown>[]) =>
    resolvePair(ctxOf(scenario({me: mine, opp: foes, events})), joint(mv(0, 'Tailwind', {kind: 'side'}), pass(1)), [oppPass(0), oppPass(1)]).fieldDelta.tailwind;
  it('cov:field-timer Tailwind lasts 4 turns and ends after the turn with 1 left', () => {
    const up = (n: number) => world([field("tailwind", true, {side: "me"}), ...turns(n)]).field.sides.me.tailwind?.turnsLeft;
    expect(up(0)).toBe(4);
    expect(up(3)).toBe(1);
    expect(up(4)).toBeUndefined();
  });
  it('cov:field-timer setting Tailwind while it is up gains nothing, and setting it with none up gains speed', () => {
    expect(gain([])).toBeGreaterThan(0.1);
    expect(gain([field('tailwind', true, {side: 'me'}), ...turns(3)])).toBeCloseTo(0, 9);
  });
});
