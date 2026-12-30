import {describe, expect, it} from 'vitest';
import {step} from '../../src';
import type {CalcMon} from '../../src/calc/types';
import {effectiveSpeed} from '../../src/calc/speed';
import {resolvePair} from '../../src/turn/resolve';
import {oppPolicy} from '../../src/turn/opponent';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario, SELF} from './helpers';
import {ev, inf, initBattle, mySets, run as inferRun, weightOf} from '../infer/helpers';

/** M7c C4: reducer, events and inference fixes. Every test here fails on a90fdf4. */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], moves = ['Protect'], item?: string) => mkSet(species, nature, sp, {moves, item});
const ME = [mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32]), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]), mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0])];
const OPP = ['Rillaboom', 'Incineroar', 'Charizard', 'Sneasler'];
const world = (events: Record<string, unknown>[] = [], opp = OPP) => scenario({me: ME, opp, events});
const item = (species: string, name: string, side = 'opp') => ({type: 'ItemRevealed', side, species, item: name});
const field = (kind: string, value: string | boolean, extra: Record<string, unknown> = {}) => ({type: 'FieldChanged', kind, value, ...extra});
const turns = (n: number) => Array.from({length: n}, () => ({type: 'TurnEnded'}));
const RILL = {side: 'opp', species: 'Rillaboom'};

describe('M7c C4 Toxic and the leave-field counters', () => {
  it('cov:chip switching out and back in resets the Toxic stage to 0 and keeps the status', () => {
    const s = world([{type: 'StatusChanged', side: 'me', species: 'Gardevoir', status: 'tox'}, ...turns(3)]);
    expect(s.sides.me.team[0].volatiles?.toxicTurns).toBe(3);
    const back = inferRun0(s, [
      {type: 'SwitchedIn', side: 'me', species: 'Sneasler', slot: 0, replaces: 'Gardevoir'},
      {type: 'SwitchedIn', side: 'me', species: 'Gardevoir', slot: 0, replaces: 'Sneasler'},
    ]);
    expect(back.sides.me.team[0].status).toBe('tox');
    expect(back.sides.me.team[0].volatiles?.toxicTurns ?? 0).toBe(0);
    const chip = resolvePair(ctxOf(back), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]).eot!.me[0];
    const fresh = resolvePair(ctxOf(world([{type: 'StatusChanged', side: 'me', species: 'Gardevoir', status: 'tox'}])), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]).eot!.me[0];
    expect(chip).toBeCloseTo(fresh, 9);
  });
  it('the sleep counter survives a switch', () => {
    const s = world([{type: 'StatusChanged', side: 'me', species: 'Gardevoir', status: 'slp'}, ...turns(1)]);
    const back = inferRun0(s, [{type: 'SwitchedIn', side: 'me', species: 'Sneasler', slot: 0, replaces: 'Gardevoir'}, {type: 'SwitchedIn', side: 'me', species: 'Gardevoir', slot: 0, replaces: 'Sneasler'}]);
    expect(back.sides.me.team[0].volatiles?.sleepTurns).toBe(1);
  });
});

/** Apply events with `step` on a scenario state. */
function inferRun0(s: ReturnType<typeof world>, es: Record<string, unknown>[]) {
  return es.reduce((st, e) => {
    const r = step(st, ev(e));
    if (!r.ok) throw new Error(`${String(e.type)}: ${r.error.code} ${r.error.message}`);
    return r.state;
  }, s);
}

describe('M7c C4 sheet items and setter-only extension', () => {
  it('cov:damp-rock a Damp Rock on the open team sheet of the setter gives an 8-turn rain', () => {
    const s = scenario({me: ME, opp: OPP});
    const withSheet = inferRun0(s, [{type: 'OpponentSheetSeen', sheets: [{species: 'Rillaboom', item: 'Damp Rock', ability: 'Grassy Surge', moves: ['Grassy Glide']}]}]);
    const rain = inferRun0(withSheet, [field('weather', 'rain', {by: RILL, side: 'opp'})]);
    expect(rain.field.weather?.turnsLeft).toBe(8);
  });
  it('a field with no named setter never extends on a reveal', () => {
    expect(world([field('weather', 'rain', {side: 'opp'}), item('Rillaboom', 'Damp Rock')]).field.weather?.turnsLeft).toBe(5);
    expect(world([field('weather', 'rain', {by: RILL, side: 'opp'}), item('Rillaboom', 'Damp Rock')]).field.weather?.turnsLeft).toBe(8);
    // A Rock shown by a mon that did not set the weather does nothing.
    expect(world([field('weather', 'rain', {by: RILL, side: 'opp'}), item('Incineroar', 'Damp Rock')]).field.weather?.turnsLeft).toBe(5);
  });
  it('without `by`, only the acting side\'s active holders count at the event', () => {
    const sand = (side?: string) => world([item('Incineroar', 'Smooth Rock'), field('weather', 'sand', side ? {side} : {})]).field.weather?.turnsLeft;
    expect(sand('opp')).toBe(8);
    expect(sand('me')).toBe(5);
    expect(sand()).toBe(5);
  });
  it('an unknown setter species warns', () => {
    const r = step(world(), ev(field('weather', 'rain', {by: {side: 'opp', species: 'Pikachu'}, side: 'opp'})));
    expect(r.ok && r.warnings.some(w => w.code === 'UnknownSetter')).toBe(true);
  });
});

describe('M7c C4 rooms and Gravity', () => {
  it('cov:gravity a room set while it is up ends it; Gravity set while up is a no-op with a warning', () => {
    for (const [kind, key] of [['trickroom', 'trickRoom'], ['magicroom', 'magicRoom'], ['wonderroom', 'wonderRoom']] as const) {
      expect((world([field(kind, true)]).field as unknown as Record<string, unknown>)[key], kind).toBeDefined();
      expect((world([field(kind, true), field(kind, true)]).field as unknown as Record<string, unknown>)[key], kind).toBeUndefined();
    }
    const up = world([field('gravity', true), ...turns(2)]);
    expect(up.field.gravity?.turnsLeft).toBe(3);
    const again = step(up, ev(field('gravity', true)));
    expect(again.ok && again.state.field.gravity?.turnsLeft).toBe(3);
    expect(again.ok && again.warnings.some(w => w.code === 'FieldAlreadyUp')).toBe(true);
  });
});

describe('M7c C4 Magic Room and speed', () => {
  const SC: CalcMon = {species: 'Garchomp', nature: 'Jolly', ability: 'Rough Skin', item: 'Choice Scarf', statPoints: {hp: 2, atk: 32, spe: 32}};
  it('cov:magic-room effectiveSpeed ignores a Choice Scarf under Magic Room', () => {
    expect(effectiveSpeed(SC, {magicRoom: true}, 'opp')).toBe(effectiveSpeed({...SC, item: undefined}, {}, 'opp'));
    expect(effectiveSpeed(SC, {}, 'opp')).toBeGreaterThan(effectiveSpeed({...SC, item: undefined}, {}, 'opp'));
  });
  it('cov:magic-room turn order under Magic Room does not raise the Scarf candidates', () => {
    const OPPS = ['Garchomp', 'Incineroar', 'Farigiraf', 'Charizard', 'Staraptor', 'Kingambit'];
    const leads = (s: ReturnType<typeof initBattle>) => inferRun(s,
      {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});
    const scarf = (s: ReturnType<typeof initBattle>) => weightOf(inf(s, 0), c => c.item === 'Choice Scarf');
    const base = leads(initBattle({me: mySets, opp: OPPS}));
    const prior = scarf(base);
    const moves = [{type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast'}];
    expect(scarf(inferRun(base, ...moves))).toBeGreaterThan(prior * 2);
    expect(scarf(inferRun(inferRun(base, field('magicroom', true)), ...moves))).toBeCloseTo(prior, 6);
  });
});

describe('M7c C4 the opponent with no legal move', () => {
  it('cov:struggle uses Struggle when Taunt removes its only move', () => {
    const base = scenario({me: ME, opp: OPP});
    const sheet = inferRun0(base, [{type: 'OpponentSheetSeen', sheets: [{species: 'Rillaboom', moves: ['Swords Dance']}]}]);
    const taunted = inferRun0(sheet, [{type: 'VolatileChanged', side: 'opp', species: 'Rillaboom', volatile: 'taunt', value: true}]);
    const keys = oppPolicy(taunted, 'intermediate').full.map(e => e.joint.key.split('|')[0]);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some(k => k.startsWith('m:struggle'))).toBe(true);
    expect(oppPolicy(sheet, 'intermediate').full.some(e => e.joint.key.startsWith('m:struggle'))).toBe(false);
  });
});

describe('M7c C4 Taunt duration', () => {
  it('cov:taunt-duration Taunt lasts 4 when the target had already moved this turn, 3 otherwise', () => {
    const dur = (moved: boolean) => world([
      ...turns(1),
      ...(moved ? [{type: 'MoveUsed', side: 'opp', species: 'Rillaboom', move: 'Grassy Glide'}] : []),
      {type: 'VolatileChanged', side: 'opp', species: 'Rillaboom', volatile: 'taunt', value: true},
    ]).sides.opp.team[0].volatiles?.taunt;
    expect(dur(true)).toBe(4);
    expect(dur(false)).toBe(3);
  });
});

void FOE0; void mv; void SELF; void mk;
