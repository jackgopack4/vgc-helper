import {describe, expect, it} from 'vitest';
import {moveRolesOf} from '../../src';
import {mySets} from './helpers';
import type {PokemonSet} from '../../src';

const by = (sp: string) => mySets.find(s => s.species === sp)!;
const withMoves = (moves: string[], extra: Partial<PokemonSet> = {}): PokemonSet => ({...by('Kingambit'), moves, ...extra});

describe('moveRolesOf', () => {
  it('reads the fixture paste', () => {
    expect(moveRolesOf(by('Whimsicott'))).toMatchObject({tailwind: true, protect: true, fakeOut: false, megaHolder: false});
    expect(moveRolesOf(by('Sneasler'))).toMatchObject({fakeOut: true, protect: true});
    expect(moveRolesOf(by('Charizard-Mega-Y')).megaHolder).toBe(true);
    const k = moveRolesOf(by('Kingambit'));
    expect(k).toMatchObject({fakeOut: false, redirect: false, tailwind: false, trickRoom: false, protect: false, megaHolder: false});
  });
  it('matches by id even when gen 0 lacks the move or its category', () => {
    expect(moveRolesOf(withMoves(['Spotlight'])).redirect).toBe(true);
    expect(moveRolesOf(withMoves(['Rage Powder'])).redirect).toBe(true);
    expect(moveRolesOf(withMoves(['Trick Room'])).trickRoom).toBe(true);
    expect(moveRolesOf(withMoves(['Tailwind'])).tailwind).toBe(true);
    expect(moveRolesOf(withMoves(['Wide Guard'])).wideGuard).toBe(true);
  });
  it('finds spread moves through the calc target', () => {
    const r = moveRolesOf(by('Charizard-Mega-Y'));
    expect(r.spreadFoes).toContain('Heat Wave');
    expect(r.spreadAll).toEqual([]);
    expect(moveRolesOf(withMoves(['Earthquake', 'Protect'])).spreadAll).toEqual(['Earthquake']);
  });
  it('detects a Mega holder through the stone or the species name', () => {
    expect(moveRolesOf(withMoves(['Protect'], {species: 'Garchomp', item: 'Garchompite'})).megaHolder).toBe(true);
    expect(moveRolesOf(withMoves(['Protect'], {species: 'Garchomp-Mega', item: undefined})).megaHolder).toBe(true);
  });
  it('counts speed-drop moves', () => {
    expect(moveRolesOf(withMoves(['Icy Wind', 'Thunder Wave', 'Protect'])).speedDrops).toBe(2);
  });
  it('does not throw on unknown moves', () => {
    expect(moveRolesOf(withMoves(['Not A Move'])).spreadFoes).toEqual([]);
  });
});
