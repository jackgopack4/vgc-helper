import {describe, it, expect} from 'vitest';
import {run, fresh, undo, stepAll, ev, invariantProblems} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Farigiraf', 'Charizard', 'Staraptor', 'Kingambit'];
const events: Record<string, unknown>[] = [
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'},
  {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'},
  {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Dragon Claw'},
  {type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Life Orb'},
];

describe('undo restores inference', () => {
  it('step 5 events, undo twice: inference deep-equals the inference after 3 events', () => {
    const three = run(fresh(OPP), ...events.slice(0, 3));
    let s = run(fresh(OPP), ...events);
    for (let i = 0; i < 2; i++) {
      const r = undo(s);
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.inference).toEqual(three.inference);
    expect(JSON.stringify(s.inference)).toBe(JSON.stringify(three.inference));
  });
  it('stepping never mutates an earlier state', () => {
    const a = run(fresh(OPP), ...events.slice(0, 3));
    const snap = JSON.stringify(a.inference);
    run(a, ...events.slice(3));
    expect(JSON.stringify(a.inference)).toBe(snap);
  });
  it('stepAll reports the failing index and keeps invariants', () => {
    const r = stepAll(fresh(OPP), [...events.slice(0, 3), {type: 'MoveUsed', side: 'opp', species: 'Pelipper', move: 'Hurricane'}].map(ev));
    expect(r.error?.index).toBe(3);
    for (const m of r.state.inference!.opp) expect(invariantProblems(m)).toEqual([]);
  });
});
