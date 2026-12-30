import {describe, expect, it} from 'vitest';
import {clearCalcCache} from '../../src';
import {advise} from '../../src/turn/search';
import {observe} from '../../src/turn/track';
import {ev, mkSet, scenario} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect', 'Wide Guard', 'Quick Guard', 'Fake Out']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect', 'Tailwind', 'Rock Slide', 'Earthquake']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const ms = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };

const SCENARIOS: Record<string, () => ReturnType<typeof scenario>> = {
  'lead, no Mega': () => scenario({me: [G, K, S, B], opp: OPP}),
  'lead, Mega available': () => scenario({opp: OPP}),
  'Trick Room up': () => scenario({me: [G, K, S, B], opp: OPP, events: [{type: 'FieldChanged', kind: 'trickroom', value: true}]}),
  // Entry hazards on both sides (M7c C8): the replacement scoring reads `entryEffect` for every switch option.
  'hazards up': () => scenario({me: [G, K, S, B], opp: OPP, events: [
    {type: 'FieldChanged', kind: 'stealthrock', value: true, side: 'me'}, {type: 'FieldChanged', kind: 'spikes', value: 2, side: 'me'},
    {type: 'FieldChanged', kind: 'stealthrock', value: true, side: 'opp'}, {type: 'FieldChanged', kind: 'stickyweb', value: true, side: 'opp'}]}),
};

describe('timing (M7 step 10, logged, not a gate)', () => {
  for (const profile of ['cli', 'device'] as const) {
    for (const [name, make] of Object.entries(SCENARIOS)) {
      it(`${profile}: ${name}`, () => {
        const s = make();
        clearCalcCache();
        let cold: ReturnType<typeof advise> | undefined;
        const c = ms(() => { cold = advise(s, {profile}); });
        let warm: ReturnType<typeof advise> | undefined;
        const w = ms(() => { warm = advise(s, {profile}); });
        const st = (cold as ReturnType<typeof advise>).stats;
        console.log(`[timing] ${profile} | ${name} | cold ${c.toFixed(0)} ms | warm ${w.toFixed(0)} ms | calcs ${st.calcComputed} | pairs ${st.pairs} | joints ${st.myJoints}x${st.oppJoints} | truncated ${st.truncated}`);
        expect((warm as ReturnType<typeof advise>).ranked).toEqual((cold as ReturnType<typeof advise>).ranked);
      });
    }
  }

  it('observe: one full turn', () => {
    let s = scenario({me: [G, K, S, B], opp: OPP});
    const evs = [
      ev({type: 'MoveUsed', side: 'me', species: 'Gardevoir', move: 'Protect'}),
      ev({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}),
      ev({type: 'MoveUsed', side: 'opp', species: 'Rillaboom', move: 'Fake Out', target: 'Gardevoir'}),
      ev({type: 'TurnEnded'}),
    ];
    clearCalcCache();
    const t: number[] = [];
    for (const e of evs) {
      t.push(ms(() => {
        const r = observe(s, e);
        if (!r.ok) throw new Error(r.error.message);
        s = r.state;
      }));
    }
    console.log(`[timing] observe | events ${t.map(x => x.toFixed(0)).join('/')} ms | total ${t.reduce((a, b) => a + b, 0).toFixed(0)} ms`);
    expect(s.levels?.history.length).toBe(1);
  });
});
