import {describe, expect, it} from 'vitest';
import {observeAll} from '../../src/turn/track';
import {ev, mkSet, scenario} from '../turn/helpers';

// Synthetic event sequences (hand-written, not from a replay).
const CERU = mkSet('Ceruledge', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Flash Fire', moves: ['Protect', 'Bitter Blade']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const encore = {type: 'MoveUsed', side: 'opp', species: 'Whimsicott', move: 'Encore', target: 'Ceruledge'};
const locked = (value: string) => ({type: 'VolatileChanged', side: 'me', species: 'Ceruledge', volatile: 'encore', value});
const ceru = (move: string) => ({type: 'MoveUsed', side: 'me', species: 'Ceruledge', move});

const fold = (events: Record<string, unknown>[]) => {
  const s = scenario({me: [CERU, KING, CERU, KING], opp: ['Whimsicott', 'Basculegion', 'Garchomp', 'Gholdengo']});
  return observeAll(s, events.map(e => ev(e)));
};
const run = (events: Record<string, unknown>[]) => fold(events).warnings.map(w => w.code);

describe('turn order after a mid-turn Encore', () => {
  it('does not compare the new move with a move made before the Encore', () => {
    expect(run([encore, locked('Protect'), ceru('Protect')])).not.toContain('InferenceContradiction');
  });

  it('still compares the new move with moves made after it', () => {
    const later = {type: 'MoveUsed', side: 'opp', species: 'Basculegion', move: 'Protect'};
    expect(run([encore, locked('Bitter Blade'), ceru('Bitter Blade'), later])).toContain('InferenceContradiction');
  });

  it('takes no speed bound from the pair it skips', () => {
    const speeds = (events: Record<string, unknown>[]) => fold(events).state.inference!.opp[0].candidates;
    expect(speeds([encore, locked('Protect'), ceru('Protect')])).toEqual(speeds([encore, locked('Protect')]));
  });

  it('keeps order evidence on a later turn of the same Encore', () => {
    const later = {type: 'MoveUsed', side: 'opp', species: 'Basculegion', move: 'Protect'};
    const turn1 = [encore, locked('Bitter Blade'), ceru('Bitter Blade'), {type: 'TurnEnded'}];
    expect(run(turn1)).not.toContain('InferenceContradiction');
    expect(run([...turn1, ceru('Bitter Blade'), later])).toContain('InferenceContradiction');
  });
});
