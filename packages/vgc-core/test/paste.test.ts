import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parsePaste, pokepasteId, pokepasteJsonUrl, parsePokepasteJson} from '../src';

const fx = (n: string) => readFileSync(resolve(__dirname, '../../../fixtures/pastes', n), 'utf8');
const codes = (xs: {code: string}[]) => xs.map(x => x.code);

describe('parsePaste', () => {
  it('parses the real Reg M-D paste with no errors', () => {
    const r = parsePaste(fx('valid-regmd.txt'));
    expect(r.errors).toEqual([]);
    expect(r.sets.map(s => s.species)).toEqual(['Whimsicott', 'Charizard-Mega-Y', 'Kingambit', 'Sneasler', 'Basculegion', 'Regidrago']);
    expect(r.sets[0].statPoints).toEqual({hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32});
    expect(r.sets[0].nature).toBe('Timid');
    expect(r.sets[0].level).toBe(50);
    expect(r.warnings.filter(w => w.code === 'UnknownEntity')).toEqual([]);
  });
  it('warns when a set has no EVs line', () => {
    const r = parsePaste(fx('valid-regmd.txt'));
    const w = r.warnings.find(x => x.code === 'NoStatPoints');
    expect(w?.index).toBe(5);
  });
  it('handles CRLF line endings', () => {
    const r = parsePaste(fx('crlf-single.txt'));
    expect(r.errors).toEqual([]);
    expect(r.sets).toHaveLength(1);
    expect(r.sets[0].moves).toEqual(['Fake Out', 'Flare Blitz', 'Parting Shot', 'Protect']);
  });
  it('rejects EVs of 252', () => {
    const r = parsePaste(fx('bad-evs252.txt'));
    expect(codes(r.errors)).toContain('StatPointRange');
    expect(codes(r.errors)).toContain('StatPointTotal');
  });
  it('flags an unknown move as UnknownEntity without dropping it', () => {
    const r = parsePaste(fx('bad-unknown-move.txt'));
    const u = r.warnings.find(w => w.code === 'UnknownEntity') as any;
    expect(u.kind).toBe('move');
    expect(u.name).toBe('Flarebomb Supreme');
    expect(r.sets[0].moves).toContain('Flarebomb Supreme');
  });
  it('enforces the item clause', () => {
    const r = parsePaste(fx('bad-duplicate-item.txt'));
    expect(codes(r.errors)).toEqual(['ItemClause']);
  });
  it('enforces the species clause', () => {
    const one = fx('crlf-single.txt').replace(/\r\n/g, '\n');
    const r = parsePaste(one + '\n' + one.replace('Sitrus Berry', 'Leftovers'));
    expect(codes(r.errors)).toEqual(['SpeciesClause']);
  });
  it('rejects restricted legendaries', () => {
    const r = parsePaste('Miraidon @ Choice Specs\nAbility: Hadron Engine\nEVs: 32 SpA\nModest Nature\n- Electro Drift\n');
    expect(codes(r.errors)).toContain('IllegalSpecies');
  });
  it('returns errors, not exceptions, on bad input', () => {
    expect(codes(parsePaste('').errors)).toEqual(['EmptyPaste']);
    expect(codes(parsePaste('   \n  ').errors)).toEqual(['EmptyPaste']);
    expect(parsePaste('this is not a team at all').sets.length).toBeLessThanOrEqual(1);
    expect(() => parsePaste(undefined as unknown as string)).not.toThrow();
  });
  it('rejects more than 6 Pokémon', () => {
    const one = fx('crlf-single.txt').replace(/\r\n/g, '\n');
    const r = parsePaste(Array(7).fill(one).join('\n'));
    expect(codes(r.errors)).toContain('TeamTooLarge');
  });
});

describe('pokepaste url', () => {
  const id = '6f4bb9e6b5e99528';
  it('extracts ids from urls and bare ids', () => {
    expect(pokepasteId(id)).toBe(id);
    expect(pokepasteId(`https://pokepast.es/${id}`)).toBe(id);
    expect(pokepasteId(`https://pokepast.es/${id}/json`)).toBe(id);
    expect(pokepasteId(`pokepast.es/${id}/`)).toBe(id);
    expect(pokepasteId('https://example.com/abc')).toBeUndefined();
    expect(pokepasteId('nope')).toBeUndefined();
  });
  it('builds the json url', () => {
    expect(pokepasteJsonUrl(`https://pokepast.es/${id}`)).toBe(`https://pokepast.es/${id}/json`);
    expect(pokepasteJsonUrl('bad')).toBeUndefined();
  });
  it('parses the json body', () => {
    const body = readFileSync(resolve(__dirname, '../../../fixtures/pastes', `${id}.json`), 'utf8');
    const r = parsePokepasteJson(body);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.paste).toContain('Whimsicott');
    expect(parsePokepasteJson('{').ok).toBe(false);
    expect(parsePokepasteJson('{"a":1}').ok).toBe(false);
  });
});
