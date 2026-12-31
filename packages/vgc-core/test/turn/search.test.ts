import {describe, expect, it} from 'vitest';
import {clearCalcCache} from '../../src';
import {advise} from '../../src/turn/search';
import {riskNote} from '../../src/turn/risk';
import {oppPolicy} from '../../src/turn/opponent';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect', 'Wide Guard', 'Quick Guard', 'Fake Out']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect', 'Tailwind', 'Rock Slide', 'Earthquake']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const ME = [G, K, S, B];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const base = (events: Record<string, unknown>[] = []) => scenario({me: ME, opp: OPP, events});
const hp = (species: string, hpPct: number) => ({type: 'HpChanged', side: 'opp', species, hpPct});
const best = (r: ReturnType<typeof advise>, re: RegExp) => Math.max(...r.ranked.filter(x => re.test(x.key)).map(x => x.ev));

describe('advise (M7 step 8)', () => {
  it('S1: a forced KO ranks first and beats every Protect joint', () => {
    const s = base([hp('Garchomp', 5), hp('Rillaboom', 5)]);
    const r = advise(s, {config: {mode: {kind: 'fixed', level: 'intermediate'}}});
    expect(r.top.length).toBe(3);
    const t = r.top[0];
    expect(t.parts.some(p => p.koPct && p.koPct[1] === 100)).toBe(true);
    for (const x of r.ranked.filter(x => /protect/.test(x.key))) expect(t.ev).toBeGreaterThan(x.ev);
    expect(r.top[0].ev).toBeGreaterThanOrEqual(r.top[1].ev);
  });

  it('S7: same input gives the same output, also after the calc cache is cleared', () => {
    const s = base();
    const a = advise(s);
    clearCalcCache();
    const b = advise(s);
    expect(b.ranked).toEqual(a.ranked);
    expect(b.top.map(t => t.key)).toEqual(a.top.map(t => t.key));
    expect({...b.stats, calcComputed: 0, calcCalls: 0}).toEqual({...a.stats, calcComputed: 0, calcCalls: 0});
  });

  it('S8: the pair cap truncates and warns; default caps do not', () => {
    const s = base();
    const t = advise(s, {config: {search: {maxPairs: 50}}});
    expect(t.stats.pairs).toBeLessThanOrEqual(50);
    expect(t.stats.truncated).toBe(true);
    expect(t.warnings.some(w => w.code === 'SearchTruncated')).toBe(true);
    const f = advise(s);
    expect(f.stats.truncated).toBe(false);
  });

  it('S9: worst case never exceeds the posterior mix', () => {
    const s = base();
    const p = advise(s);
    const w = advise(s, {config: {mode: {kind: 'worstCase'}}});
    const pm = new Map(p.ranked.map(x => [x.key, x.ev]));
    for (const x of w.ranked) expect(x.ev).toBeLessThanOrEqual((pm.get(x.key) as number) + 1e-9);
  });

  it('S3: Trick Room raises the value of attacking when both foes are faster', () => {
    const cfg = {config: {mode: {kind: 'fixed' as const, level: 'beginner' as const}}};
    const fast = (events: Record<string, unknown>[]) => scenario({me: ME, opp: OPP, oppLead: [0, 3], events});
    const a = advise(fast([]), cfg);
    const b = advise(fast([{type: 'FieldChanged', kind: 'trickroom', value: true}]), cfg);
    expect(best(b, /^m:moonblast:f0\|/)).toBeGreaterThan(best(a, /^m:moonblast:f0\|/));
  });

  it('S2: Protect at streak 1 is worth less than at streak 0 and carries a ProtectFail note', () => {
    const cfg = {config: {mode: {kind: 'fixed' as const, level: 'intermediate' as const}}};
    const s0 = base();
    const s1 = base([{type: 'MoveUsed', side: 'me', species: 'Gardevoir', move: 'Protect'}, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Rock Slide'}, {type: 'TurnEnded'}]);
    expect(s1.sides.me.team[0].protectStreak).toBe(1);
    const key = 'm:protect:self|m:protect:self';
    const e = (st: typeof s0) => advise(st, cfg).ranked.find(x => x.key === key)!.ev;
    expect(e(s1)).toBeLessThan(e(s0));
    const ctx = ctxOf(s1);
    const info: [ReturnType<typeof oppMove>, ReturnType<typeof oppPass>] = [oppMove(s1, 0, 'Moonblast', FOE0), oppPass(1)];
    const my = joint(mv(0, 'Protect', SELF), pass(1));
    const out = resolvePair(ctx, my, info);
    const note = riskNote(ctx, my, [{key: 'x', p: 1, info, outcome: out}]);
    expect(note?.code).toBe('ProtectFail');
    expect(note?.text).toMatch(/Protect fails 67%/);
    void oppPolicy;
  });
});

describe('advise: Mega and switches', () => {
  it('S4: a Mega twin exists before the Mega and none after', () => {
    const s = scenario({opp: OPP});
    const r = advise(s);
    const mega = r.ranked.filter(x => /:M(\||$)/.test(x.key));
    expect(mega.length).toBeGreaterThan(0);
    for (const m of mega.slice(0, 5)) expect(r.ranked.some(x => x.key === m.key.replace(/:M(?=\||$)/g, ''))).toBe(true);
    const after = scenario({opp: OPP, events: [{type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'}, {type: 'TurnEnded'}]});
    expect(advise(after).ranked.some(x => /:M(\||$)/.test(x.key))).toBe(false);
  });

  it('S4b: Heat Wave as a Mega is worth more than as base Charizard', () => {
    const r = advise(scenario({opp: OPP}), {config: {mode: {kind: 'fixed', level: 'beginner'}}});
    expect(best(r, /m:heatwave:sf:M/)).toBeGreaterThan(best(r, /m:heatwave:sf(\||$)/));
  });

  it('S5: a weak mon switches into a Ground immunity', () => {
    const C = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32], {moves: ['Heat Wave', 'Protect']});
    const s = scenario({me: [K, G, S, C], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'], events: [{type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 10}]});
    // Pinned at the pre-M8 temperature, which expects the Ground move often enough. The fitted 50 spreads the opponent's choices
    // and the switch no longer beats staying (PHASE1-RESULTS.md, S7f).
    const r = advise(s, {config: {mode: {kind: 'fixed', level: 'beginner'}, levels: {beginner: {temperature: 25}}}});
    const stay = best(r, /^m:(?!protect)[a-z]+:[a-z0-9]+\|/);
    const away = best(r, /^s:3\|/);
    expect(away).toBeGreaterThan(stay);
  });
});
