/** A typed Solar Beam by a Mega Sol holder fires at once, without sun, so nothing is left charging. */
import {describe, expect, it} from 'vitest';
import {initBattle, observeAll, type BattleEvent, type BattleState} from '../../src';
import {parseCommand} from '../../src/commands';
import {legalActions} from '../../src/turn';
import {mkSet} from '../turn/helpers';

const meganium = (species: string, ability: string) => mkSet(species, 'Modest', [0, 0, 0, 32, 0, 32], {ability, item: 'Meganiumite', moves: ['Solar Beam', 'Protect']});
const others = ['Incineroar', 'Garchomp', 'Sneasler'].map(s => mkSet(s, 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Protect']}));

/** Typed lines, each read against the state the lines before it left, as a session does. */
function typed(species: string, ability: string, ...lines: string[]): BattleState {
  let state = initBattle({me: [meganium(species, ability), ...others]});
  const start = ['opp Meganium, Garchomp, Incineroar, Sneasler', 'lead Meganium, Incineroar', 'opp lead Meganium, Garchomp'];
  for (const line of [...start, ...lines]) {
    const parsed = parseCommand(line, state);
    expect(parsed.events.length, `${line}: ${parsed.warnings.map(w => w.message)}`).toBeGreaterThan(0);
    const out = observeAll(state, parsed.events as BattleEvent[], {});
    expect(out.error, line).toBeUndefined();
    state = out.state;
  }
  return state;
}
const charging = (s: BattleState, side: 'me' | 'opp') => s.sides[side].team[0].volatiles?.charging?.move;
const protects = (s: BattleState) => legalActions(s, 0).some(a => a.kind === 'move' && a.move === 'Protect');

describe('a typed Solar Beam with no sun', () => {
  for (const [label, species, ability] of [['a set listed as Meganium', 'Meganium', 'Overgrow'], ['a set listed as the Mega', 'Meganium-Mega', 'Mega Sol']]) {
    it(`by my Mega Meganium (${label}) leaves nothing charging`, () => {
      const s = typed(species, ability, 'my Meganium used Solar Beam on Garchomp mega', 'end turn');
      expect(charging(s, 'me')).toBeUndefined();
      expect(protects(s)).toBe(true);
    });
    it(`by my Meganium before its Mega (${label}) charges`, () => {
      const s = typed(species, ability, 'my Meganium used Solar Beam on Garchomp', 'end turn');
      expect(charging(s, 'me')).toBe('Solar Beam');
      expect(protects(s)).toBe(false);
    });
  }

  it('by the opponent\'s Mega Meganium leaves nothing charging', () => {
    expect(charging(typed('Meganium', 'Overgrow', 'opp Meganium used Solar Beam on Incineroar mega', 'end turn'), 'opp')).toBeUndefined();
  });
  it('by an opponent whose ability was said to be Mega Sol leaves nothing charging', () => {
    expect(charging(typed('Meganium', 'Overgrow', 'opp Meganium ability Mega Sol', 'opp Meganium used Solar Beam on Incineroar'), 'opp')).toBeUndefined();
  });
  it('by an opponent with nothing known charges', () => {
    expect(charging(typed('Meganium', 'Overgrow', 'opp Meganium used Solar Beam on Incineroar'), 'opp')).toBe('Solar Beam');
  });
});
