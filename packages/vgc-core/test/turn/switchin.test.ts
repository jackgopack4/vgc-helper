import {describe, expect, it} from 'vitest';
import {legalActions} from '../../src/turn/actions';
import {TURN_CONFIG} from '../../src/turn/config';
import {mkSet, run, scenario} from './helpers';

/** `turnsActive` counts turns in which the mon could act: a mid-turn switch-in does not spend its first turn. */
const fake = (species: string) => mkSet(species, 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Fake Out', 'Protect']});
const ME = [fake('Sneasler'), mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']}), fake('Incineroar'), mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Protect']})];
const OPP = ['Garchomp', 'Gholdengo', 'Incineroar', 'Rillaboom'];
const start = () => scenario({me: ME, opp: OPP});
const canFakeOut = (s: ReturnType<typeof start>) => legalActions(s, 0, TURN_CONFIG).some(a => a.kind === 'move' && a.move === 'Fake Out');
const END = {type: 'TurnEnded'};
const swap = {type: 'SwitchedIn', side: 'me', species: 'Incineroar', replaces: 'Sneasler'};

describe('Fake Out after a switch-in', () => {
  it('is legal on the turn after a mid-turn switch-in, and not one turn later', () => {
    const next = run(start(), swap, END);
    expect(canFakeOut(next)).toBe(true);
    expect(canFakeOut(run(next, END))).toBe(false);
  });
  it('is legal after a replacement that enters between turns', () => {
    const s = run(start(), {type: 'Fainted', side: 'me', species: 'Sneasler'}, END, {type: 'SwitchedIn', side: 'me', species: 'Incineroar', slot: 0});
    expect(canFakeOut(s)).toBe(true);
    expect(canFakeOut(run(s, END))).toBe(false);
  });
  it('is not legal on turn two for a lead', () => {
    expect(canFakeOut(run(start(), END))).toBe(false);
  });
});
