import {describe, it, expect} from 'vitest';
import {initBattle, run, inf, calcDamage, oppAttacker, oppDefender, toMyCalcMon, toFieldState, mySets, candidatesOf, moveProbs, itemProbs, abilityProbs, expectedDamage, outspeedProb} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const preview = () => initBattle({me: mySets, opp: OPP});
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('queries at preview (no active Pokémon, no step yet)', () => {
  const s = preview();
  it('candidate, move, item and ability views are consistent', () => {
    const c = candidatesOf(s, 0);
    expect(c.length).toBeGreaterThan(3);
    expect(c.map(x => x.w)).toEqual([...c.map(x => x.w)].sort((a, b) => b - a));
    near(c.reduce((a, x) => a + x.w, 0), 1);
    near(Object.values(itemProbs(s, 0)).reduce((a, b) => a + b, 0), 1);
    near(Object.values(abilityProbs(s, 0)).reduce((a, b) => a + b, 0), 1);
    expect(Object.values(moveProbs(s, 0)).reduce((a, b) => a + b, 0)).toBeGreaterThan(3);
  });
  it('queries do not change the state or create inference', () => {
    expect(s.inference).toBeUndefined();
    candidatesOf(s, 0);
    expect(s.inference).toBeUndefined();
  });
  it('a bad index gives empty results and never throws', () => {
    expect(candidatesOf(s, 99)).toEqual([]);
    expect(moveProbs(s, 99)).toEqual({});
    expect(expectedDamage(s, {side: 'opp', idx: 99}, 'Earthquake', {side: 'me', idx: 0}).warnings.length).toBe(1);
    expect(outspeedProb(s, 99, {side: 'me', idx: 0})).toEqual({oppFirst: 0, tie: 1, oppSecond: 0});
  });
});

describe('expectedDamage', () => {
  const s = preview();
  it('opponent attacker: meanPct equals the weighted mean of the per-candidate calcs', () => {
    const me = toMyCalcMon(s.sides.me.team[0]);
    let want = 0;
    for (const c of candidatesOf(s, 0)) {
      const r = calcDamage(oppAttacker(s, 0, c), 'Stone Edge', me, toFieldState(s), {attackerSide: 'opp'});
      want += c.w * r.rolls.reduce((a, x) => a + x / r.defenderMaxHp * 100, 0) / r.rolls.length;
    }
    const got = expectedDamage(s, {side: 'opp', idx: 0}, 'Stone Edge', {side: 'me', idx: 0}, {forms: 'actual'});
    near(got.meanPct, want);
    expect(got.minPct).toBeLessThanOrEqual(got.meanPct);
    expect(got.maxPct).toBeGreaterThanOrEqual(got.meanPct);
    expect(got.koProb).toBeGreaterThanOrEqual(0);
    expect(got.koProb).toBeLessThanOrEqual(1);
  });
  it('my attacker: bulk is the worst case and only item and ability vary', () => {
    const got = expectedDamage(s, {side: 'me', idx: 0}, 'Moonblast', {side: 'opp', idx: 2});
    const plain = candidatesOf(s, 2).find(c => c.ability !== 'Multiscale')!;
    const r = calcDamage(toMyCalcMon(s.sides.me.team[0]), 'Moonblast', oppDefender(s, 2, 'Special', plain), toFieldState(s), {attackerSide: 'me'});
    expect(got.maxPct).toBeGreaterThanOrEqual(r.rolls[15] / r.defenderMaxHp * 100 - 1e-9);
    expect(got.minPct).toBeLessThan(r.rolls[0] / r.defenderMaxHp * 100);
  });
  it('a crit raises the damage', () => {
    const a = expectedDamage(s, {side: 'opp', idx: 0}, 'Stone Edge', {side: 'me', idx: 0});
    const b = expectedDamage(s, {side: 'opp', idx: 0}, 'Stone Edge', {side: 'me', idx: 0}, {isCrit: true});
    expect(b.meanPct).toBeGreaterThan(a.meanPct);
  });
  it('status moves and same-side pairs give zeros', () => {
    expect(expectedDamage(s, {side: 'me', idx: 0}, 'Tailwind', {side: 'opp', idx: 0}).meanPct).toBe(0);
    expect(expectedDamage(s, {side: 'me', idx: 0}, 'Moonblast', {side: 'me', idx: 1}).warnings[0].code).toBe('BadQuery');
  });
  it('reflects evidence: after a Scarf-looking order the opponent mixture changes', () => {
    const live = run(s, {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'},
      {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast'});
    expect(inf(live, 0).candidates.length).toBeGreaterThan(0);
    const a = expectedDamage(s, {side: 'opp', idx: 0}, 'Stone Edge', {side: 'me', idx: 0}).meanPct;
    const b = expectedDamage(live, {side: 'opp', idx: 0}, 'Stone Edge', {side: 'me', idx: 0}).meanPct;
    expect(b).not.toBe(a);
  });
});

describe('outspeedProb', () => {
  const s = preview();
  it('the three probabilities sum to 1', () => {
    for (const i of [0, 1, 4]) {
      const o = outspeedProb(s, i, {side: 'me', idx: 0});
      near(o.oppFirst + o.tie + o.oppSecond, 1);
    }
  });
  it('Garchomp outspeeds my Whimsicott only through Scarf, and Trick Room flips it', () => {
    const o = outspeedProb(s, 0, {side: 'me', idx: 0}, {forms: 'actual'});
    expect(o.oppFirst).toBeGreaterThan(0);
    expect(o.oppFirst).toBeLessThan(0.5);
    const tr = run(s, {type: 'FieldChanged', kind: 'trickroom', value: true});
    near(outspeedProb(tr, 0, {side: 'me', idx: 0}, {forms: 'actual'}).oppFirst, o.oppSecond);
    near(outspeedProb(tr, 0, {side: 'me', idx: 0}, {forms: 'actual'}).oppSecond, o.oppFirst);
  });
  it('priority moves decide the order regardless of speed', () => {
    const o = outspeedProb(s, 0, {side: 'me', idx: 0}, {oppMove: 'Extreme Speed', myMove: 'Moonblast'});
    expect(o.oppFirst).toBe(1);
  });
});
