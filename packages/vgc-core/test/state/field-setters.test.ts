import {describe, it, expect} from 'vitest';
import {initBattle, observeAll, parseCommand, type BattleEvent, type BattleState, type PokemonSet} from '../../src';

const set = (species: string, ability: string, item?: string): PokemonSet =>
  ({species, ability, ...(item ? {item} : {}), nature: 'Hardy', moves: ['Protect'], statPoints: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0}, level: 50});
const ME = [set('Indeedee', 'Psychic Surge'), set('Charizard', 'Blaze', 'Charizardite Y'), set('Torkoal', 'Drought', 'Heat Rock'), set('Kingambit', 'Defiant')];
const base = {source: 'cli', confidence: 1} as const;
const sw = (species: string, side: 'me' | 'opp' = 'me', replaces?: string): BattleEvent => ({...base, type: 'SwitchedIn', side, species, ...(replaces ? {replaces} : {})});
const run = (events: BattleEvent[]) => {
  const r = observeAll(initBattle({me: ME, opp: ['Rillaboom', 'Incineroar']}), events);
  expect(r.error).toBeUndefined();
  return r;
};
const field = (s: BattleState) => ({terrain: s.field.terrain?.name, weather: s.field.weather?.name});

describe('abilities set the field on entry', () => {
  it('a Surge sets its terrain for 5 turns', () => {
    const r = run([sw('Indeedee')]);
    expect(r.state.field.terrain).toMatchObject({name: 'Psychic', turnsLeft: 5, setBy: {side: 'me', species: 'Indeedee'}});
  });
  it('a weather rock lengthens the weather', () => {
    expect(run([sw('Torkoal')]).state.field.weather).toMatchObject({name: 'Sun', turnsLeft: 8});
  });
  it('a Mega forme ability applies on the Mega Evolution, by move or by forme change', () => {
    const lead = sw('Charizard');
    expect(field(run([lead]).state).weather).toBeUndefined();
    expect(field(run([lead, {...base, type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Protect'}]).state).weather).toBe('Sun');
    expect(field(run([lead, {...base, type: 'FormeChanged', side: 'me', species: 'Charizard', forme: 'Charizard-Mega-Y'}]).state).weather).toBe('Sun');
  });
  it('an unknown opponent ability sets nothing and says how to enter it', () => {
    const r = run([sw('Rillaboom', 'opp')]);
    expect(field(r.state).terrain).toBeUndefined();
    expect(r.warnings.find(w => w.code === 'FieldMaybeSet')?.message).toContain('terrain grassy');
  });
  it('a mon without a setter ability leaves the field alone', () => {
    expect(field(run([sw('Kingambit'), sw('Incineroar', 'opp')]).state)).toEqual({terrain: undefined, weather: undefined});
  });
});

describe('terrain command', () => {
  it('parses terrain names and none', () => {
    expect(parseCommand('terrain grassy').events).toEqual([expect.objectContaining({type: 'FieldChanged', kind: 'terrain', value: 'grassy'})]);
    expect(parseCommand('terrain Psychic Terrain').events[0]).toMatchObject({value: 'psychic'});
    expect(parseCommand('terrain none').events[0]).toMatchObject({value: 'none'});
    expect(parseCommand('terrain lava').warnings[0].code).toBe('BadSyntax');
  });
});
