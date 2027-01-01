import {describe, expect, it} from 'vitest';
import {matchName, rankNames, soundKey} from '../match';
import {parsePhrase, tokens, type Candidates} from '../phrase';

const values = (text: string, c: Candidates) => parsePhrase(text, c).map(s => `${s.their ? 'their ' : ''}${s.value}`);
const turn: Candidates = {
  species: ['Incineroar', 'Rillaboom', 'Garchomp', 'Basculegion'], moves: ['Protect', 'Fake Out', 'Tailwind', 'Taunt', 'Earthquake'],
  items: ['White Herb'], abilities: ['Intimidate'],
};

describe('matchName', () => {
  it('keeps alike names apart', () => {
    expect(matchName('protect', ['Detect', 'Protect']).accepted).toBe('Protect');
    expect(matchName('detect', ['Detect', 'Protect']).accepted).toBe('Detect');
    expect(matchName('tail wind', ['Taunt', 'Tailwind']).accepted).toBe('Tailwind');
    expect(matchName('taunt', ['Tailwind', 'Taunt']).accepted).toBe('Taunt');
  });
  it('asks when two names are as near as each other', () => {
    const m = matchName('basculegion', ['Basculegion-M', 'Basculegion-F']);
    expect(m.accepted).toBeUndefined();
    expect(m.ranked.map(r => r.name)).toEqual(['Basculegion-M', 'Basculegion-F']);
  });
  it('joins a name split into several words', () => {
    expect(matchName('in sin a roar', ['Sneasler', 'Incineroar', 'Kingambit']).accepted).toBe('Incineroar');
    expect(matchName('bass cue legion', ['Basculegion', 'Basculegion-F', 'Sylveon']).accepted).toBe('Basculegion');
    expect(matchName('real boom', ['Rillaboom', 'Raichu']).accepted).toBe('Rillaboom');
  });
  it('takes nothing from an empty transcript', () => {
    expect(matchName('', ['Protect', 'Detect']).accepted).toBeUndefined();
    expect(matchName('anything', [])).toEqual({ranked: [], accepted: undefined});
    expect(parsePhrase('', turn)).toEqual([]);
  });
  it('takes nothing for an unknown name', () => {
    expect(matchName('refrigerator', ['Sneasler', 'Incineroar', 'Kingambit']).accepted).toBeUndefined();
  });
  it('only offers a name from the wider pool', () => {
    const m = matchName('earth power', ['Earthquake', 'Protect'], undefined, ['Earth Power', 'Earthquake', 'Protect']);
    expect(m.accepted).toBeUndefined();
    expect(m.ranked[0].name).toBe('Earth Power');
    expect(matchName('earthquake', ['Earthquake'], undefined, ['Earth Power', 'Earthquake']).accepted).toBe('Earthquake');
  });
  it('gives the same result on every run, ties in candidate order', () => {
    const run = () => rankNames('tort', ['Taunt', 'Torment', 'Taunt']);
    expect(run()).toEqual(run());
    expect(run().map(r => r.name)).toHaveLength(2);
  });
  it('has a sound key', () => {
    expect([soundKey('Fake Out'), soundKey('Pelipper'), soundKey('Incineroar'), soundKey('Whimsicott')]).toEqual(['fkt', 'plpr', 'Ansnr', 'mskt']);
  });
});

describe('parsePhrase', () => {
  it('writes numbers as digits and "there" as "their"', () => {
    expect(tokens("There Incineroar, eighty one; a hundred. Thirteen!")).toEqual(['their', 'incineroar', '81', '100', '13']);
  });
  it('splits a phrase into its slots', () => {
    expect(values('Basculegion Fake Out their Incineroar sixty two', turn)).toEqual(['Basculegion', 'Fake Out', 'their Incineroar', '62']);
    expect(values('Garchomp Protect on Rillaboom blocked', turn)).toEqual(['Garchomp', 'Protect', 'Rillaboom', 'blocked']);
    expect(values('their in sin a roar tail wind', turn)).toEqual(['their Incineroar', 'Tailwind']);
    expect(values('Rillaboom in for Garchomp', turn)).toEqual(['Rillaboom', 'in for', 'Garchomp']);
    expect(values('Incineroar ability intimidate', turn)).toEqual(['Incineroar', 'ability', 'Intimidate']);
    expect(values('Garchomp item white herb', turn)).toEqual(['Garchomp', 'item', 'White Herb']);
    expect(values('Garchomp down', turn)).toEqual(['Garchomp', 'down']);
    expect(values('Garchomp forty', turn)).toEqual(['Garchomp', '40']);
  });
});
