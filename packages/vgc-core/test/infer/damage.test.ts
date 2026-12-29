import {describe, it, expect} from 'vitest';
import {initBattle, run, inf, sumW, weightOf, oppAttacker, oppDefender, calcDamage, toMyCalcMon, toFieldState, hpInterval, INFER_CONFIG, mySets, type BattleState, type Candidate} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const G = 0;
const D = 2;
const leads = (s: BattleState) => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});
const s0 = leads(initBattle({me: mySets, opp: OPP}));
const hit = {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Stone Edge', target: 'Whimsicott'};
const hurt = (pct: number, extra: Record<string, unknown> = {}) => ({type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: pct, ...extra});
const isAdamant = (c: Candidate) => c.nature === 'Adamant';
const isJolly = (c: Candidate) => c.nature === 'Jolly';

/** Damage of Garchomp candidate `c` on my Whimsicott as HP% of its max HP, all 16 rolls. */
function rollsPct(s: BattleState, c: Candidate, crit = false): number[] {
  const r = calcDamage(oppAttacker(s, G, c), 'Stone Edge', toMyCalcMon(s.sides.me.team[0]), toFieldState(s), {attackerSide: 'opp', targets: 1, isCrit: crit});
  return r.rolls.map(x => x / r.defenderMaxHp * 100);
}

describe('hpInterval', () => {
  it('is +-1 around the shown value for the unknown rule, widened for coarse sources', () => {
    expect(hpInterval(50, 'vision', INFER_CONFIG)).toEqual([49, 51]);
    expect(hpInterval(50, 'cli', INFER_CONFIG)).toEqual([48.5, 51.5]);
    expect(hpInterval(0, 'vision', INFER_CONFIG)[0]).toBe(0);
  });
  it('follows an explicit rounding rule', () => {
    expect(hpInterval(50, 'vision', {...INFER_CONFIG, hpRounding: 'floor'})).toEqual([50, 51]);
    expect(hpInterval(50, 'vision', {...INFER_CONFIG, hpRounding: 'ceil'})).toEqual([49, 50]);
  });
});

describe('damage evidence: damage dealt to me', () => {
  const adamant = inf(s0, G).candidates.find(isAdamant)!;
  const median = rollsPct(s0, adamant)[8];

  it('the median roll of an Adamant candidate raises Adamant over Jolly', () => {
    const s = run(s0, hit, hurt(100 - median, {source: 'vision'}));
    const m0 = inf(s0, G), m1 = inf(s, G);
    const ratio = (m: typeof m0) => weightOf(m, isAdamant) / weightOf(m, isJolly);
    expect(ratio(m1)).toBeGreaterThan(ratio(m0));
    expect(sumW(m1)).toBeCloseTo(1, 9);
  });
  it('a crit-level drop does not eliminate the non-crit candidates', () => {
    const top = Math.max(...inf(s0, G).candidates.map(c => rollsPct(s0, c, true)[15]));
    const s = run(s0, hit, hurt(100 - top));
    expect(inf(s, G).candidates.length).toBe(inf(s0, G).candidates.length);
    expect(inf(s, G).candidates.every(c => c.w > 0)).toBe(true);
    expect(sumW(inf(s, G))).toBeCloseTo(1, 9);
  });
  it('a Protected target gives no change', () => {
    const p = run(s0, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Protect'}, hit, hurt(100 - median));
    expect(inf(p, G).candidates).toEqual(inf(s0, G).candidates);
  });
  it('a lower-confidence reading moves the weights less', () => {
    const full = run(s0, hit, hurt(100 - median));
    const half = run(s0, hit, hurt(100 - median, {confidence: 0.5}));
    const d = (s: BattleState) => Math.abs(weightOf(inf(s, G), isAdamant) - weightOf(inf(s0, G), isAdamant));
    expect(d(half)).toBeLessThan(d(full));
  });
  it('a KO favors the candidates whose top roll reaches my remaining HP', () => {
    const low = run(s0, hurt(20));
    const s = run(low, hit, hurt(0));
    const reach = (st: BattleState, c: Candidate) => rollsPct(st, c)[15] >= 20;
    const before = weightOf(inf(low, G), c => reach(low, c));
    expect(weightOf(inf(s, G), c => reach(low, c))).toBeGreaterThanOrEqual(before);
    expect(sumW(inf(s, G))).toBeCloseTo(1, 9);
  });
  it('exact HP points from `hp` tighten the update', () => {
    const maxHp = calcDamage(oppAttacker(s0, G, adamant), 'Stone Edge', toMyCalcMon(s0.sides.me.team[0]), toFieldState(s0), {attackerSide: 'opp', targets: 1}).defenderMaxHp;
    const start = run(s0, hurt(100, {hp: maxHp}));
    const pts = Math.round(median / 100 * maxHp);
    const s = run(start, hit, hurt(100 - median, {hp: maxHp - pts}));
    expect(s.inference!.myHp[0]).toBe(maxHp - pts);
    expect(sumW(inf(s, G))).toBeCloseTo(1, 9);
  });
  it('an ambiguous single-target hit gives no change', () => {
    const noTarget = {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Stone Edge'};
    const s = run(s0, noTarget, hurt(100 - median));
    expect(inf(s, G).candidates).toEqual(inf(s0, G).candidates);
  });
  it('HP rising or staying gives no change', () => {
    const s = run(s0, hit, hurt(100));
    expect(inf(s, G).candidates).toEqual(inf(s0, G).candidates);
  });
});

describe('damage evidence: damage taken by the opponent', () => {
  const s1 = run(initBattle({me: mySets, opp: OPP}),
    {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
    {type: 'SwitchedIn', side: 'opp', species: 'Dragonite'}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});
  const multi = (m: ReturnType<typeof inf>) => weightOf(m, c => c.ability === 'Multiscale');
  const specs = (m: ReturnType<typeof inf>) => m.candidates.map(c => [c.nature, c.sp.join(',')]).sort();

  it('taking less than the worst-case minimum raises Multiscale and leaves the spreads', () => {
    const plain = inf(s1, D).candidates.find(c => c.ability !== 'Multiscale')!;
    const def = {...oppDefender(s1, D, 'Special', plain), hpPct: 100};
    const r = calcDamage(toMyCalcMon(s1.sides.me.team[0]), 'Moonblast', def, toFieldState(s1), {attackerSide: 'me', targets: 1});
    const observed = r.rolls[8] / r.defenderMaxHp * 100 / 2;
    const s = run(s1, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast', target: 'Dragonite'},
      {type: 'HpChanged', side: 'opp', species: 'Dragonite', hpPct: Math.round(100 - observed)});
    expect(multi(inf(s, D))).toBeGreaterThan(multi(inf(s1, D)));
    expect(specs(inf(s, D))).toEqual(specs(inf(s1, D)));
  });
  it('taking an ordinary amount changes nothing', () => {
    const plain = inf(s1, D).candidates.find(c => c.ability !== 'Multiscale')!;
    const def = {...oppDefender(s1, D, 'Special', plain), hpPct: 100};
    const r = calcDamage(toMyCalcMon(s1.sides.me.team[0]), 'Moonblast', def, toFieldState(s1), {attackerSide: 'me', targets: 1});
    const s = run(s1, {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast', target: 'Dragonite'},
      {type: 'HpChanged', side: 'opp', species: 'Dragonite', hpPct: Math.max(1, Math.round(100 - r.rolls[8] / r.defenderMaxHp * 100))});
    expect(multi(inf(s, D))).toBeCloseTo(multi(inf(s1, D)), 6);
  });
});
