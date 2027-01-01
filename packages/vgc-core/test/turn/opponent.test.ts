import {describe, expect, it} from 'vitest';
import {oppPolicy, policyPrefetch, runPrefetch, topOf} from '../../src/turn/opponent';
import {DamageTable} from '../../src/turn/table';
import {withTopCandidates} from '../../src/turn/view';
import {TURN_CONFIG, withTurnConfig} from '../../src/turn/config';
import type {BattleState} from '../../src';
import type {OppJointProb} from '../../src/turn/types';
import {mkSet, mySets, run, scenario} from './helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const sum = (xs: {p: number}[]) => xs.reduce((a, b) => a + b.p, 0);
/** P that the action in `slot` has this key. */
const marginal = (s: BattleState, level: 'beginner' | 'intermediate', slot: 0 | 1, key: string, cfg = TURN_CONFIG) =>
  oppPolicy(s, level, cfg).full.filter(e => e.joint.key.split('|')[slot] === key).reduce((a, b) => a + b.p, 0);

describe('opponent policy (M7 step 6)', () => {
  it('the full list sums to 1, the weighed list has at most 8 entries and sums to 1', () => {
    const s = scenario({opp: OPP});
    for (const lv of ['beginner', 'intermediate'] as const) {
      const p = oppPolicy(s, lv);
      expect(sum(p.full)).toBeCloseTo(1, 9);
      expect(p.top.length).toBeLessThanOrEqual(8);
      expect(sum(p.top)).toBeCloseTo(1, 9);
      const ps = p.full.map(e => e.p);
      expect(ps).toEqual([...ps].sort((a, b) => b - a));
    }
  });

  it('beginner never switches; intermediate does', () => {
    const s = scenario({opp: OPP});
    expect(oppPolicy(s, 'beginner').full.some(e => e.joint.key.includes('s:'))).toBe(false);
    expect(oppPolicy(s, 'intermediate').full.some(e => e.joint.key.includes('s:'))).toBe(true);
  });

  it('my Mega Gengar stops every opposing switch (Shadow Tag, step 10h)', () => {
    const G = mkSet('Gengar', 'Timid', [0, 0, 0, 32, 0, 32], {item: 'Gengarite', ability: 'Shadow Tag', moves: ['Shadow Ball', 'Protect']});
    const open = scenario({me: [G, ...mySets.slice(1)], opp: OPP});
    const trapped = scenario({me: [G, ...mySets.slice(1)], opp: OPP, events: [{type: 'MoveUsed', side: 'me', species: 'Gengar-Mega', move: 'Shadow Ball'}]});
    expect(oppPolicy(open, 'intermediate').full.some(e => e.joint.key.includes('s:'))).toBe(true);
    expect(oppPolicy(trapped, 'intermediate').full.some(e => e.joint.key.includes('s:'))).toBe(false);
  });

  it('no joint switches both slots to one team index', () => {
    const s = scenario({opp: OPP, events: [{type: 'BroughtRevealed', side: 'opp', species: ['Incineroar']}]});
    for (const e of oppPolicy(s, 'intermediate').full) {
      const [a, b] = e.joint.actions;
      expect(a.kind === 'switch' && b.kind === 'switch' && a.to !== 'unknown' && a.to === b.to).toBe(false);
    }
  });

  it('switchThreat raises P(switch) on a threatened mon only, up to switchMax', () => {
    const hurt = scenario({opp: OPP, events: [{type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 1}]});
    const cfg = (o: {switchThreat?: number; switchRate?: number}) => withTurnConfig({levels: {intermediate: {
      ...(o.switchRate === undefined ? {} : {switchRate: o.switchRate}), features: {switchThreat: o.switchThreat ?? 0},
    }}}).config;
    const pSwitch = (s: BattleState, slot: 0 | 1, c: typeof TURN_CONFIG) => oppPolicy(s, 'intermediate', c).full
      .filter(e => e.joint.actions[slot].kind === 'switch').reduce((a, b) => a + b.p, 0);
    // Slot 1 cannot double up on slot 0's switch-in, so only slot 0's marginal is compared exactly.
    const off = pSwitch(hurt, 0, cfg({}));
    expect(off).toBeCloseTo(pSwitch(hurt, 0, TURN_CONFIG), 12);
    expect(pSwitch(hurt, 0, cfg({switchThreat: 0.2}))).toBeGreaterThan(off + 0.1);
    expect(pSwitch(hurt, 0, cfg({switchThreat: 50}))).toBeLessThan(0.45);
    const calm = scenario({opp: OPP});
    // At full HP nothing of mine KOs either mon, so the term adds nothing.
    for (const slot of [0, 1] as const) expect(pSwitch(calm, slot, cfg({switchThreat: 0.2}))).toBeCloseTo(pSwitch(calm, slot, TURN_CONFIG), 12);
    expect(pSwitch(hurt, 0, cfg({switchRate: 0.5, switchThreat: 0.2}))).toBeGreaterThan(pSwitch(hurt, 0, cfg({switchThreat: 50})));
  });

  it('a type-effectiveness weight moves beginner toward the super-effective move', () => {
    const s = scenario({opp: OPP});
    const key = 'm:rockslide:sf';
    const withTE = marginal(s, 'beginner', 0, key);
    const noTE = marginal(s, 'beginner', 0, key, withTurnConfig({levels: {beginner: {features: {typeEff: 0}}}}).config);
    expect(withTE).toBeGreaterThan(noTE);
  });

  it('intermediate P(Protect) rises with my KO threat on the mon; beginner does not react', () => {
    const calm = scenario({opp: OPP});
    const hurt = scenario({opp: OPP, events: [{type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 15}]});
    const k = 'm:protect:self';
    expect(marginal(hurt, 'intermediate', 0, k)).toBeGreaterThan(marginal(calm, 'intermediate', 0, k));
    expect(marginal(hurt, 'beginner', 0, k)).toBeCloseTo(marginal(calm, 'beginner', 0, k), 9);
  });

  it('intermediate puts lower P on Fake Out into Psychic Terrain than beginner', () => {
    const s = scenario({opp: OPP, events: [{type: 'FieldChanged', kind: 'terrain', value: 'Psychic'}]});
    const k = 'm:fakeout:f0';
    expect(marginal(s, 'intermediate', 1, k)).toBeLessThan(marginal(s, 'beginner', 1, k));
  });

  it('two runs give deep-equal output', () => {
    const s = scenario({opp: OPP});
    const a = oppPolicy(s, 'intermediate');
    const b = oppPolicy(s, 'intermediate');
    expect(a.full).toEqual(b.full);
    expect(a.top).toEqual(b.top);
  });
});

describe('policy pieces for the stepped search', () => {
  const FLY = [{type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Fly', target: 'Gardevoir'}, {type: 'TurnEnded'}];
  const CASES: Record<string, () => BattleState> = {
    'Mega holder, Fake Out lead': () => scenario({opp: OPP, oppLead: [2, 1]}),
    'spread moves': () => scenario({opp: OPP}),
    Encore: () => scenario({opp: OPP, events: [{type: 'VolatileChanged', side: 'opp', species: 'Garchomp', volatile: 'encore', value: 'Earthquake'}]}),
    'charged move': () => run(scenario({opp: OPP}), ...FLY),
  };

  it('topOf is what oppPolicy weighs', () => {
    const s = scenario({opp: OPP});
    const full = oppPolicy(s, 'intermediate').full;
    for (const k of [0, 1, 3, 8, 10000]) {
      const cfg = withTurnConfig({search: {oppTopK: k}}).config;
      expect(topOf(full, k)).toEqual(oppPolicy(s, 'intermediate', cfg).top);
    }
  });

  it('the charged-move case is charging', () => {
    expect(CASES['charged move']().sides.opp.team[0].volatiles?.charging).toMatchObject({move: 'Fly'});
  });

  for (const [name, make] of Object.entries(CASES)) {
    for (const level of ['beginner', 'intermediate'] as const) {
      it(`after every prefetch task, oppPolicy adds no table entry: ${name}, ${level}`, () => {
        const view = withTopCandidates(make(), TURN_CONFIG.search.candidateMass, TURN_CONFIG.search.maxCandidates);
        const table = new DamageTable(view, TURN_CONFIG);
        const tasks = policyPrefetch(view, level, TURN_CONFIG, table);
        expect(table.entries).toBe(0);
        expect(tasks.length).toBeGreaterThan(0);
        for (const t of tasks) runPrefetch(table, t);
        const filled = table.entries;
        const pol = oppPolicy(view, level, TURN_CONFIG, table);
        expect(table.entries).toBe(filled);
        expect(pol.full).toEqual(oppPolicy(view, level, TURN_CONFIG, new DamageTable(view, TURN_CONFIG)).full);
      });
    }
  }
});

/** A made-up list as `oppPolicy` returns it: sorted by chance and then key, summing to 1. */
const listOf = (entries: [string, number][]): OppJointProb[] => {
  const total = entries.reduce((a, e) => a + e[1], 0);
  return entries.map(([key, p]) => ({joint: {key, actions: [{kind: 'pass' as const, slot: 0 as const}, {kind: 'pass' as const, slot: 1 as const}] as const}, p: p / total}))
    .sort((a, b) => b.p - a.p || (a.joint.key < b.joint.key ? -1 : 1)) as OppJointProb[];
};
/** Every pair of two slots' actions, with chances from `seed`. */
const product = (seed: number): OppJointProb[] => {
  let x = seed;
  const next = () => ((x = (x * 48271) % 2147483647) / 2147483647) ** 2;
  const a = Array.from({length: 2 + (seed % 5)}, next), b = Array.from({length: 2 + (seed % 7)}, next);
  return listOf(a.flatMap((pa, i) => b.map((pb, j): [string, number] => [`a${i}|b${j}`, pa * pb])));
};
/** Actions with a chance of 1/k or more in `full` that no weighed play has. */
const lost = (full: readonly OppJointProb[], k: number): string[] => [0, 1].flatMap(slot => {
  const m = new Map<string, number>();
  for (const e of full) { const key = e.joint.key.split('|')[slot]; m.set(key, (m.get(key) ?? 0) + e.p); }
  const kept = new Set(topOf(full, k).map(e => e.joint.key.split('|')[slot]));
  return [...m].filter(([key, p]) => p >= 1 / k - 1e-12 && !kept.has(key)).map(([key]) => key);
});

describe('the plays the search weighs (topOf)', () => {
  const lists = (): OppJointProb[][] => [
    ...['beginner', 'intermediate'].map(l => oppPolicy(scenario({opp: OPP}), l as 'beginner' | 'intermediate').full),
    ...Array.from({length: 200}, (_, i) => product(i + 1)),
  ];
  const ordered = (xs: readonly OppJointProb[]) => [...xs].sort((a, b) => b.p - a.p || (a.joint.key < b.joint.key ? -1 : 1));

  it('are plays of the full list, sum to 1, come out by weight and then key, and are the same each time', () => {
    for (const full of lists()) {
      const keys = new Set(full.map(e => e.joint.key));
      for (const k of [1, 2, 6, 8]) {
        const top = topOf(full, k);
        expect(top.length).toBeLessThanOrEqual(k);
        expect(sum(top)).toBeCloseTo(1, 9);
        expect(top.every(e => keys.has(e.joint.key))).toBe(true);
        expect(new Set(top.map(e => e.joint.key)).size).toBe(top.length);
        expect(top).toEqual(ordered(top));
        expect(topOf(full, k)).toEqual(top);
        if (full.length > k) for (const e of top) expect(e.p * k).toBeCloseTo(Math.round(e.p * k), 9);
      }
    }
  });

  it('are the whole list, unchanged, when it has k plays or fewer', () => {
    const full = listOf([['a0|b0', 5], ['a1|b0', 3], ['a0|b1', 2]]);
    for (const k of [3, 8]) expect(topOf(full, k)).toEqual(full);
  });

  it('keep an action that is likely alone but is in none of the k likeliest pairs', () => {
    // b1 has a 25% chance, but none of its pairs is among the three likeliest.
    const full = listOf([['a0|b0', 30], ['a1|b0', 30], ['a2|b0', 15], ['a0|b1', 10], ['a1|b1', 10], ['a2|b1', 5]]);
    expect(topOf(full, 3).map(e => e.joint.key.split('|')[1])).toContain('b1');
  });

  it('keep every action with a chance of 1/k or more, in real lists and wherever every pair exists', () => {
    for (const full of lists()) for (let k = 1; k <= 12; k++) expect(lost(full, k), `k ${k}`).toEqual([]);
  });

  it('can miss one when two actions cannot be taken together (both switching to one Pokémon)', () => {
    // Both slots cannot switch to the same Pokémon, so the policy's list has no s2|s2. The switch of slot 0 can then only be
    // weighed beside an action whose own chance is already covered, and here it loses every pick: 22% at k 6, not kept.
    // Accepted as a known limit of the rule.
    const full = listOf([['m1|m0', 2342], ['m2|m0', 2267], ['s2|m0', 2170], ['m1|s2', 1635], ['m2|s2', 1582], ['m0|m0', 3], ['m0|s2', 2]]);
    expect(lost(full, 6)).toEqual(['s2']);
  });
});
