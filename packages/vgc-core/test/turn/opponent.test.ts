import {describe, expect, it} from 'vitest';
import {oppPolicy} from '../../src/turn/opponent';
import {TURN_CONFIG, withTurnConfig} from '../../src/turn/config';
import type {BattleState} from '../../src';
import {mkSet, mySets, scenario} from './helpers';

const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const sum = (xs: {p: number}[]) => xs.reduce((a, b) => a + b.p, 0);
/** P that the action in `slot` has this key. */
const marginal = (s: BattleState, level: 'beginner' | 'intermediate', slot: 0 | 1, key: string, cfg = TURN_CONFIG) =>
  oppPolicy(s, level, cfg).full.filter(e => e.joint.key.split('|')[slot] === key).reduce((a, b) => a + b.p, 0);

describe('opponent policy (M7 step 6)', () => {
  it('the full list sums to 1, the top-K list has at most 8 entries and sums to 1', () => {
    const s = scenario({opp: OPP});
    for (const lv of ['beginner', 'intermediate'] as const) {
      const p = oppPolicy(s, lv);
      expect(sum(p.full)).toBeCloseTo(1, 9);
      expect(p.top.length).toBeLessThanOrEqual(8);
      expect(sum(p.top)).toBeCloseTo(1, 9);
      expect(p.top.map(e => e.joint.key)).toEqual(p.full.slice(0, p.top.length).map(e => e.joint.key));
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
