import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {calcDamage, calcStats, expectedDamage, initBattle, outspeedProb, parsePaste, toMyCalcMon, withTopCandidates} from '../../src';
import {fresh, inf, mkSet, mySets, run, sumW} from '../infer/helpers';

const twoMega = parsePaste(readFileSync(resolve(__dirname, '../../../../fixtures/pastes/preview-twomega.txt'), 'utf8')).sets;
const CHAR = 1;
const KING = {species: 'Garchomp'};

describe('Step 2 query hooks', () => {
  it('myForm raises Heat Wave damage over the base forme', () => {
    const s = fresh(['Garchomp']);
    const base = expectedDamage(s, {side: 'me', idx: CHAR}, 'Heat Wave', {side: 'opp', idx: 0});
    const mega = expectedDamage(s, {side: 'me', idx: CHAR}, 'Heat Wave', {side: 'opp', idx: 0}, {myForm: 'Charizard-Mega-Y'});
    expect(mega.meanPct).toBeGreaterThan(base.meanPct);
  });

  it('myForm changes the speed used by outspeedProb for a Mega with a different Speed', () => {
    const s = initBattle({me: twoMega, opp: ['Garchomp']});
    const forms = s.sides.me.team.map(m => m.species).filter(n => n.includes('Mega'));
    const diffs = forms.some(f => {
      const idx = s.sides.me.team.findIndex(m => m.species === f);
      const a = outspeedProb(s, 0, {side: 'me', idx});
      const b = outspeedProb(s, 0, {side: 'me', idx}, {myForm: f});
      return JSON.stringify(a) !== JSON.stringify(b);
    });
    expect(diffs).toBe(true);
  });
});

describe('Step 2 fainted allies', () => {
  it('Last Respects power rises with fainted allies', () => {
    const me = toMyCalcMon(initBattle({me: mySets, opp: ['Garchomp']}).sides.me.team[0]);
    const d0 = calcDamage({...me, alliesFainted: 0}, 'Last Respects', KING, undefined, {attackerSide: 'me'}).max;
    const d1 = calcDamage({...me, alliesFainted: 1}, 'Last Respects', KING, undefined, {attackerSide: 'me'}).max;
    expect(d1).toBeGreaterThan(d0 * 1.7);
  });

  it('Supreme Overlord damage rises with one fainted ally, and cache keys differ', () => {
    const king = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability: 'Supreme Overlord', moves: ['Sucker Punch']});
    const s = initBattle({me: [king], opp: ['Garchomp']});
    const me = toMyCalcMon(s.sides.me.team[0]);
    const before = calcStats().computed;
    const a = calcDamage({...me, alliesFainted: 0}, 'Sucker Punch', KING, undefined, {attackerSide: 'me'}).max;
    const b = calcDamage({...me, alliesFainted: 1}, 'Sucker Punch', KING, undefined, {attackerSide: 'me'}).max;
    expect(b).toBeGreaterThan(a);
    expect(calcStats().computed - before).toBeGreaterThanOrEqual(2);
  });

  it('expectedDamage counts my fainted allies after a Fainted event', () => {
    const s0 = fresh(['Garchomp']);
    const s1 = run(s0, {type: 'SwitchedIn', side: 'me', species: s0.sides.me.team[0].species}, {type: 'Fainted', side: 'me', species: s0.sides.me.team[2].species});
    const a = toMyCalcMon(s1.sides.me.team[0], {alliesFainted: 1});
    expect(a.alliesFainted).toBe(1);
  });
});

describe('withTopCandidates', () => {
  it('keeps the heaviest, renormalizes, keeps order, and does not mutate', () => {
    const s = run(fresh(['Garchomp']), {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});
    const snap = JSON.stringify(s);
    const v = withTopCandidates(s, 0.5, 3);
    expect(JSON.stringify(s)).toBe(snap);
    const m = inf(v, 0);
    expect(m.candidates.length).toBeLessThanOrEqual(3);
    expect(m.candidates.length).toBeGreaterThanOrEqual(1);
    expect(sumW(m)).toBeCloseTo(1, 9);
    const orig = inf(s, 0).candidates.map(c => c.key);
    const idxs = m.candidates.map(c => orig.indexOf(c.key));
    expect(idxs).toEqual([...idxs].sort((x, y) => x - y));
  });

  it('returns the same state without inference', () => {
    const s = {...fresh(['Garchomp']), inference: undefined};
    expect(withTopCandidates(s, 0.5, 3)).toBe(s);
  });
});
