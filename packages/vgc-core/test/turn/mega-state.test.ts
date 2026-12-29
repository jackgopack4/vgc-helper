import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {calcDamage, currentForme, initBattle, isMegaForme, megaUsed, parsePaste, toMyCalcMon} from '../../src';
import {mySets, run} from '../infer/helpers';

const twoMega = parsePaste(readFileSync(resolve(__dirname, '../../../../fixtures/pastes/preview-twomega.txt'), 'utf8')).sets;
const CHAR = 1;
const GARCHOMP = {species: 'Garchomp'};
const heatWave = (s: ReturnType<typeof initBattle>) => calcDamage(toMyCalcMon(s.sides.me.team[CHAR]), 'Heat Wave', GARCHOMP, undefined, {attackerSide: 'me'}).max;

describe('Mega state (M7 step 1)', () => {
  it('my Mega set starts in base forme and gets Mega stats after the Mega Evolution', () => {
    let s = initBattle({me: mySets, opp: ['Garchomp']});
    const c = s.sides.me.team[CHAR];
    expect(c.species).toBe('Charizard-Mega-Y');
    expect(c.form).toBe('Charizard');
    expect(currentForme(c)).toBe('Charizard');
    expect(toMyCalcMon(c).species).toBe('Charizard');
    const before = heatWave(s);
    s = run(s, {type: 'SwitchedIn', side: 'me', species: 'Charizard-Mega-Y'}, {type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    expect(s.sides.me.team[CHAR].form).toBeUndefined();
    expect(toMyCalcMon(s.sides.me.team[CHAR]).species).toBe('Charizard-Mega-Y');
    expect(heatWave(s)).toBeGreaterThan(before);
  });

  it('my Mega never reverts when a later event names the base species', () => {
    const s = run(initBattle({me: mySets, opp: ['Garchomp']}),
      {type: 'SwitchedIn', side: 'me', species: 'Charizard-Mega-Y'},
      {type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'},
      {type: 'MoveUsed', side: 'me', species: 'Charizard', move: 'Heat Wave'});
    expect(currentForme(s.sides.me.team[CHAR])).toBe('Charizard-Mega-Y');
  });

  it('an opponent Mega survives a switch out and back in under the base name', () => {
    const s = run(initBattle({me: mySets, opp: ['Charizard', 'Garchomp', 'Rillaboom']}),
      {type: 'SwitchedIn', side: 'opp', species: 'Charizard'}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'},
      {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'},
      {type: 'SwitchedIn', side: 'opp', species: 'Rillaboom', replaces: 'Charizard'},
      {type: 'SwitchedIn', side: 'opp', species: 'Charizard', replaces: 'Rillaboom'});
    expect(s.sides.opp.team[0].species).toBe('Charizard');
    expect(s.sides.opp.team[0].form).toBe('Charizard-Mega-Y');
  });

  it('megaUsed is true for a side only after one of its Pokémon is in a Mega forme', () => {
    const fresh = initBattle({me: mySets, opp: ['Charizard', 'Garchomp']});
    expect(megaUsed(fresh, 'me')).toBe(false);
    expect(megaUsed(fresh, 'opp')).toBe(false);
    const s = run(fresh,
      {type: 'SwitchedIn', side: 'me', species: 'Charizard-Mega-Y'}, {type: 'SwitchedIn', side: 'opp', species: 'Charizard'},
      {type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    expect(megaUsed(s, 'me')).toBe(true);
    expect(megaUsed(s, 'opp')).toBe(false);
    const s2 = run(s, {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    expect(megaUsed(s2, 'opp')).toBe(true);
  });

  it('isMegaForme matches Mega names only', () => {
    expect(['Charizard-Mega-Y', 'Kangaskhan-Mega', 'Garchomp-Mega'].every(isMegaForme)).toBe(true);
    expect(['Charizard', 'Megalopolis', undefined].some(isMegaForme)).toBe(false);
  });

  it('my Mega Kangaskhan has its base ability until the Mega and the set ability after', () => {
    let s = initBattle({me: twoMega, opp: ['Garchomp']});
    const k = s.sides.me.team.findIndex(m => m.species === 'Kangaskhan-Mega');
    expect(s.sides.me.team[k].form).toBe('Kangaskhan');
    expect(toMyCalcMon(s.sides.me.team[k]).ability).toBe('Early Bird');
    s = run(s, {type: 'SwitchedIn', side: 'me', species: 'Kangaskhan-Mega'}, {type: 'MoveUsed', side: 'me', species: 'Kangaskhan-Mega', move: twoMega[k].moves[0]});
    expect(toMyCalcMon(s.sides.me.team[k]).ability).toBe('Parental Bond');
  });

  it('a second holder stays in base forme after the first Mega Evolves', () => {
    let s = initBattle({me: twoMega, opp: ['Garchomp']});
    const k = s.sides.me.team.findIndex(m => m.species === 'Kangaskhan-Mega');
    const g = s.sides.me.team.findIndex(m => m.species === 'Garchomp-Mega');
    s = run(s, {type: 'SwitchedIn', side: 'me', species: 'Kangaskhan-Mega'}, {type: 'MoveUsed', side: 'me', species: 'Kangaskhan-Mega', move: twoMega[k].moves[0]});
    expect(currentForme(s.sides.me.team[k])).toBe('Kangaskhan-Mega');
    expect(currentForme(s.sides.me.team[g])).toBe('Garchomp');
  });
});
