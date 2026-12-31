import {describe, expect, it} from 'vitest';
import {observeAll} from '../../src/turn/track';
import {ev, mkSet, scenario} from '../turn/helpers';

// Synthetic event sequences (hand-written, not from a replay).
const CERU = mkSet('Ceruledge', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Flash Fire', moves: ['Protect', 'Bitter Blade']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const encore = {type: 'MoveUsed', side: 'opp', species: 'Whimsicott', move: 'Encore', target: 'Ceruledge'};
const locked = (value: string) => ({type: 'VolatileChanged', side: 'me', species: 'Ceruledge', volatile: 'encore', value});
const ceru = (move: string) => ({type: 'MoveUsed', side: 'me', species: 'Ceruledge', move});

const run = (events: Record<string, unknown>[]) => {
  const s = scenario({me: [CERU, KING, CERU, KING], opp: ['Whimsicott', 'Basculegion', 'Garchomp', 'Gholdengo']});
  return observeAll(s, events.map(e => ev(e))).warnings.map(w => w.code);
};

describe('turn order after a mid-turn Encore', () => {
  it('does not compare the new move with a move made before the Encore', () => {
    expect(run([encore, locked('Protect'), ceru('Protect')])).not.toContain('InferenceContradiction');
  });

  it('still compares the new move with moves made after it', () => {
    const later = {type: 'MoveUsed', side: 'opp', species: 'Basculegion', move: 'Protect'};
    expect(run([encore, locked('Bitter Blade'), ceru('Bitter Blade'), later])).toContain('InferenceContradiction');
  });
});
