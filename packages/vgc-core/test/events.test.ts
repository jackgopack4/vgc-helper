import {describe, it, expect} from 'vitest';
import {validateEvent} from '../src/events';

const base = {source: 'cli', confidence: 1};
const ok = (e: unknown) => expect(validateEvent(e).ok).toBe(true);
const bad = (e: unknown, msg?: string) => {
  const r = validateEvent(e);
  expect(r.ok).toBe(false);
  if (msg && !r.ok) expect(r.errors.join(' ')).toContain(msg);
};

describe('validateEvent', () => {
  it('accepts every event type', () => {
    ok({...base, type: 'OpponentTeamSeen', species: ['Incineroar', 'Garchomp']});
    ok({...base, type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', ability: 'Rough Skin', item: 'Life Orb', moves: ['Earthquake'], nature: 'Jolly'}]});
    ok({...base, type: 'BroughtRevealed', side: 'opp', species: ['Garchomp']});
    ok({...base, type: 'SwitchedIn', side: 'me', species: 'Incineroar', slot: 0});
    ok({...base, type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake', target: 'Incineroar'});
    ok({...base, type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Protect', failed: true});
    ok({...base, type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 55});
    ok({...base, type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: null});
    ok({...base, type: 'StatChanged', side: 'me', species: 'Garchomp', stat: 'atk', delta: -1});
    ok({...base, type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Choice Scarf'});
    ok({...base, type: 'AbilityRevealed', side: 'opp', species: 'Garchomp', ability: 'Rough Skin'});
    ok({...base, type: 'FieldChanged', kind: 'weather', value: 'rain'});
    ok({...base, type: 'FieldChanged', kind: 'tailwind', value: true, side: 'me'});
    ok({...base, type: 'Fainted', side: 'opp', species: 'Garchomp'});
    ok({...base, type: 'TurnEnded'});
  });
  it('rejects a non-boolean failed flag', () => {
    bad({...base, type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Protect', failed: 'yes'}, 'failed');
  });
  it('rejects bad shapes without throwing', () => {
    bad(null);
    bad('x');
    bad({...base, type: 'Nope'}, 'unknown event type');
    bad({type: 'TurnEnded', source: 'telepathy', confidence: 1}, 'source');
    bad({type: 'TurnEnded', source: 'cli', confidence: 2}, 'confidence');
    bad({...base, type: 'HpChanged', side: 'opp', species: 'X', hpPct: 120}, 'hpPct');
    ok({...base, type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: 55, hp: 90});
    bad({...base, type: 'HpChanged', side: 'me', species: 'X', hpPct: 50, hp: -1}, 'hp must');
    bad({...base, type: 'HpChanged', side: 'me', species: 'X', hpPct: 50, hp: 'a'}, 'hp must');
    bad({...base, type: 'StatChanged', side: 'me', species: 'X', stat: 'atk', delta: 0}, 'delta');
    bad({...base, type: 'FieldChanged', kind: 'tailwind', value: true}, 'side');
    bad({...base, type: 'MoveUsed', side: 'left', species: 'X', move: 'Y'}, 'side');
  });
  it('forbids stat points on an open sheet', () => {
    bad({...base, type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', moves: [], statPoints: {hp: 32}}]}, 'no stat points');
    bad({...base, type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', moves: [], evs: {hp: 252}}]}, 'evs');
  });
});
