import {describe, it, expect} from 'vitest';
import {initBattle, step, ev, mySets, calcStats, resetCalcStats, clearCalcCache, type BattleState} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const turn = (a: string, b: string) => [
  {type: 'MoveUsed', side: 'opp', species: a, move: 'Stone Edge', target: 'Whimsicott'},
  {type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: 70, hp: 120},
  {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast', target: b},
  {type: 'HpChanged', side: 'opp', species: b, hpPct: 60},
  {type: 'MoveUsed', side: 'opp', species: b, move: 'Flare Blitz', target: 'Kingambit'},
  {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 80},
  {type: 'TurnEnded'},
];
const events: Record<string, unknown>[] = [
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'},
  ...turn('Garchomp', 'Incineroar'),
  {type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: 100},
  {type: 'HpChanged', side: 'opp', species: 'Incineroar', hpPct: 100},
  ...turn('Garchomp', 'Incineroar'),
];

describe('timing (logged, not a gate)', () => {
  it('steps a two-turn battle and records the cost', () => {
    clearCalcCache(); resetCalcStats();
    let s: BattleState = initBattle({me: mySets, opp: OPP});
    const t: {type: string; ms: number}[] = [];
    for (const e of events) {
      const t0 = performance.now();
      const r = step(s, ev(e));
      const ms = performance.now() - t0;
      if (!r.ok) throw new Error(`${String(e.type)}: ${r.error.message}`);
      s = r.state;
      t.push({type: String(e.type), ms});
    }
    const all = t.map(x => x.ms).sort((a, b) => a - b);
    const mean = all.reduce((a, b) => a + b, 0) / all.length;
    const p95 = all[Math.min(all.length - 1, Math.ceil(all.length * 0.95) - 1)];
    const worst = t.reduce((a, b) => (b.ms > a.ms ? b : a));
    console.log(`step() timing over ${all.length} events: mean ${mean.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms, max ${worst.ms.toFixed(2)} ms (${worst.type}); calc stats ${JSON.stringify(calcStats())}`);
    expect(all.every(Number.isFinite)).toBe(true);
    expect(s.inference).toBeDefined();
  });
});
