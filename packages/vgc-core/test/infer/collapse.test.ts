import {describe, it, expect} from 'vitest';
import {initBattle, step, ev, run, inf, sumW, mySets, invariantProblems, type BattleState} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const s0 = run(initBattle({me: mySets, opp: OPP}),
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});

describe('collapse handling', () => {
  it('contradictory order evidence repeated ten times keeps finite weights that sum to 1', () => {
    let s: BattleState = run(s0, {type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: 'par'});
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      for (const e of [{type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast'}, {type: 'TurnEnded'}]) {
        const r = step(s, ev(e));
        if (!r.ok) throw new Error(r.error.message);
        s = r.state;
        codes.push(...r.warnings.map(w => w.code));
      }
    }
    const m = inf(s, 0);
    expect(m.candidates.every(c => Number.isFinite(c.w) && c.w > 0)).toBe(true);
    expect(sumW(m)).toBeCloseTo(1, 9);
    expect(invariantProblems(m)).toEqual([]);
    expect(codes).toContain('InferenceContradiction');
    expect(m.flags).toContain('EvidenceContradictsAll');
  });

  it('a hard reveal that conflicts with every candidate rebuilds the mon and says so', () => {
    const r = step(s0, ev({type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Leftovers'}));
    if (!r.ok) throw new Error(r.error.message);
    const m = inf(r.state, 0);
    expect(r.warnings.map(w => w.code)).toContain('InferenceReset');
    expect(m.flags).toContain('InferenceReset');
    expect(m.lowConfidence).toBe(true);
    expect(m.candidates.every(c => c.item === 'Leftovers')).toBe(true);
    expect(sumW(m)).toBeCloseTo(1, 9);
    expect(invariantProblems(m)).toEqual([]);
  });

  it('a soft (low-confidence) conflicting reveal never removes every candidate', () => {
    const r = step(s0, ev({type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Leftovers', confidence: 0.5}));
    if (!r.ok) throw new Error(r.error.message);
    const m = inf(r.state, 0);
    expect(m.candidates.length).toBeGreaterThan(1);
    expect(sumW(m)).toBeCloseTo(1, 9);
  });
});
