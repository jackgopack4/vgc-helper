import {describe, expect, it} from 'vitest';
import {resolvePair, type Leaver} from '../../src/turn/resolve';
import {sumTail, sumUniformTail, thresholdHit, type HitLoad} from '../../src/turn/order';
import {FOE0, FOE1, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario, sw} from './helpers';

type Iv = readonly [number, number];

/** P(X + Y >= t) for uniform X on a and Y on b, by integrating over X. The integrand is piecewise linear, so the trapezoid rule on its breakpoints is exact. */
function tail2(t: number, a: Iv, b: Iv): number {
  const [a0, a1] = a, [b0, b1] = b;
  if (a1 === a0) return tailOf(t - a0, b);
  const f = (x: number) => tailOf(t - x, b);
  const pts = [...new Set([a0, a1, t - b0, t - b1].filter(v => v >= a0 && v <= a1))].sort((p, q) => p - q);
  let area = 0;
  for (let i = 1; i < pts.length; i++) area += (pts[i] - pts[i - 1]) * (f(pts[i]) + f(pts[i - 1])) / 2;
  return area / (a1 - a0);
}
function tailOf(t: number, iv: Iv): number {
  const [lo, hi] = iv;
  if (hi === lo) return lo >= t ? 1 : 0;
  return Math.min(1, Math.max(0, (hi - t) / (hi - lo)));
}
/** P(hp - S in (0, at]) over subsets, with S a sum of at most two uniforms, by the same integration. */
function brute(hp: number, hits: HitLoad[], at: number): number {
  let total = 0;
  const n = hits.length;
  for (let m = 1; m < 1 << n; m++) {
    let pr = 1;
    const ivs: Iv[] = [];
    hits.forEach((h, j) => { if (m & (1 << j)) { pr *= h.p; ivs.push(h.iv); } else pr *= 1 - h.p; });
    const tl = (t: number) => ivs.length === 1 ? tailOf(t, ivs[0]) : tail2(t, ivs[0], ivs[1]);
    total += pr * (tl(hp - at) - tl(hp));
  }
  return total;
}

describe('HP thresholds (M7b A6)', () => {
  it('sumTail agrees with sumUniformTail for one and two intervals', () => {
    const cases: [number, Iv, Iv][] = [[60, [20, 35], [18, 30]], [40, [10, 20], [30, 30]], [100, [40, 60], [40, 60]], [10, [0, 5], [0, 4]], [55, [25, 25], [30, 30]]];
    for (const [hp, a, b] of cases) {
      expect(sumTail(hp, [a, b])).toBeCloseTo(sumUniformTail(hp, a, b), 12);
      expect(sumTail(hp, [a])).toBeCloseTo(sumUniformTail(hp, a, [0, 0]), 12);
    }
  });

  it('thresholdHit matches an independent integration for one and two hits', () => {
    const cases: {hp: number; hits: HitLoad[]; at: number}[] = [
      {hp: 100, hits: [{p: 1, iv: [30, 40]}], at: 65},
      {hp: 100, hits: [{p: 0.7, iv: [30, 40]}], at: 50},
      {hp: 100, hits: [{p: 1, iv: [20, 30]}, {p: 1, iv: [25, 35]}], at: 50},
      {hp: 80, hits: [{p: 0.9, iv: [20, 30]}, {p: 0.6, iv: [10, 50]}], at: 50},
      {hp: 70, hits: [{p: 1, iv: [30, 30]}, {p: 0.5, iv: [5, 25]}], at: 25},
      {hp: 100, hits: [{p: 1, iv: [40, 55]}, {p: 1, iv: [40, 55]}], at: 25},
    ];
    for (const c of cases) expect(thresholdHit(c.hp, c.hits, c.at)).toBeCloseTo(brute(c.hp, c.hits, c.at), 9);
  });

  it('hand cases: a fixed hit crosses the line or it does not; a KO is not a threshold hit', () => {
    expect(thresholdHit(100, [{p: 1, iv: [60, 60]}], 50)).toBe(1);
    expect(thresholdHit(100, [{p: 1, iv: [40, 40]}], 50)).toBe(0);
    expect(thresholdHit(100, [{p: 0.5, iv: [60, 60]}], 50)).toBeCloseTo(0.5, 12);
    expect(thresholdHit(100, [{p: 1, iv: [100, 100]}], 50)).toBe(0);
    expect(thresholdHit(100, [{p: 1, iv: [90, 120]}], 25)).toBeCloseTo(brute(100, [{p: 1, iv: [90, 120]}], 25), 12);
    expect(thresholdHit(30, [{p: 1, iv: [10, 20]}], 50)).toBe(0); // already below the line: no fall
  });

  it('three hits sum exactly (checked against the two-hit result when the third is fixed at zero)', () => {
    const two: HitLoad[] = [{p: 1, iv: [20, 30]}, {p: 0.8, iv: [15, 25]}];
    const three: HitLoad[] = [...two, {p: 1, iv: [0, 0]}];
    expect(thresholdHit(100, three, 40)).toBeCloseTo(thresholdHit(100, two, 40), 12);
    const t3 = thresholdHit(100, [{p: 1, iv: [10, 20]}, {p: 1, iv: [10, 20]}, {p: 1, iv: [10, 20]}], 60);
    // Three uniforms on [10,20] sum to 30..60. P(sum < 40) is the Irwin-Hall CDF at 1, which is 1/6.
    expect(t3).toBeCloseTo(5 / 6, 12);
  });
});

describe('occupant change inside the turn (M7b A6)', () => {
  const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Protect']});
  const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
  const I = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Intimidate', moves: ['Protect']});
  const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
  const s0 = scenario({me: [G, S, K, I], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']});
  const hit = (move: string) => oppMove(s0, 0, move, {kind: 'foe', slot: 0});
  const leave = (to: number, after: Leaver['after'], p?: number): Leaver => ({side: 'me', slot: 0, after, to, ...(p === undefined ? {} : {p})});
  const run = (my: ReturnType<typeof joint>, o0: ReturnType<typeof hit>, leavers?: Leaver[]) =>
    resolvePair({...ctxOf(s0), ...(leavers ? {leavers} : {})}, my, [o0, oppPass(1)]);
  const stay = joint(pass(0), pass(1));
  const guardAfter = joint(pass(0), pass(1)); // the slot-1 actor passes: the leave is taken as already done

  it('cov:leaves a leaver that is gone before the hitter acts: the hit lands on the replacement, as with a switch', () => {
    const viaSwitch = run(joint(sw(0, 2), pass(1)), hit('Iron Head'));
    const viaLeave = run(guardAfter, hit('Iron Head'), [leave(2, {side: 'me', slot: 1})]);
    expect(viaLeave.taken[0]).toBeCloseTo(viaSwitch.taken[0], 9);
    expect(viaLeave.koMe[0]).toBeCloseTo(viaSwitch.koMe[0], 9);
    expect(viaLeave.taken[0]).not.toBeCloseTo(run(stay, hit('Iron Head')).taken[0], 3);
  });

  it('cov:leaves the hit is the leaver\'s own: a hitter that moves first, or is the actor it leaves after, still hits the leaver', () => {
    const none = run(stay, hit('Iron Head'));
    const self = run(stay, hit('Iron Head'), [leave(2, {side: 'opp', slot: 0})]);
    expect(self.taken[0]).toBeCloseTo(none.taken[0], 9);
    // Fake Out has priority over my Close Combat, so it lands before the leave.
    const fo = oppMove(s0, 0, 'Fake Out', {kind: 'foe', slot: 0});
    const first = resolvePair({...ctxOf(s0), leavers: [leave(2, {side: 'me', slot: 1})]}, joint(pass(0), mv(1, 'Close Combat', FOE1)), [fo, oppPass(1)]);
    const base = resolvePair(ctxOf(s0), joint(pass(0), mv(1, 'Close Combat', FOE1)), [fo, oppPass(1)]);
    expect(first.taken[0]).toBeCloseTo(base.taken[0], 9);
  });

  it('cov:leaves a chance p of leaving splits the hit between the leaver and the replacement', () => {
    const a = run(stay, hit('Iron Head')).taken[0];
    const b = run(joint(sw(0, 2), pass(1)), hit('Iron Head')).taken[0];
    const half = run(guardAfter, hit('Iron Head'), [leave(2, {side: 'me', slot: 1}, 0.5)]).taken[0];
    expect(half).toBeCloseTo(0.5 * a + 0.5 * b, 9);
  });

  it('cov:leaves the replacement\'s Intimidate lowers only the attackers that act after it enters', () => {
    const viaSwitch = run(joint(sw(0, 3), pass(1)), hit('Iron Head'));
    const after = run(guardAfter, hit('Iron Head'), [leave(3, {side: 'me', slot: 1})]);
    expect(after.taken[0]).toBeCloseTo(viaSwitch.taken[0], 9);
    const noIntimidate = run(guardAfter, hit('Iron Head'), [leave(2, {side: 'me', slot: 1})]);
    // Same attacker, same leave, replacement without Intimidate: more damage than with it, on a comparable body.
    expect(after.taken[0]).not.toBeCloseTo(noIntimidate.taken[0], 3);
    // The hitter that moves first is not lowered, and neither is the partner's target slot.
    const fo = oppMove(s0, 0, 'Fake Out', {kind: 'foe', slot: 1});
    const early = resolvePair({...ctxOf(s0), leavers: [leave(3, {side: 'me', slot: 1})]}, joint(pass(0), mv(1, 'Close Combat', FOE1)), [fo, oppPass(1)]);
    const plain = resolvePair(ctxOf(s0), joint(pass(0), mv(1, 'Close Combat', FOE1)), [fo, oppPass(1)]);
    expect(early.taken[1]).toBeCloseTo(plain.taken[1], 9);
  });

  it('cov:leaves the end-of-turn effects use the replacement', () => {
    const k = scenario({me: [G, S, K, I], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'], events: [{type: 'FieldChanged', kind: 'weather', value: 'Sand'}]});
    const sand = resolvePair({...ctxOf(k), leavers: [leave(2, {side: 'me', slot: 1})]}, guardAfter, [oppPass(0), oppPass(1)]);
    const sandStay = resolvePair(ctxOf(k), guardAfter, [oppPass(0), oppPass(1)]);
    expect(sandStay.eot!.me[0]).toBeCloseTo(-6.25, 9); // Gardevoir takes sand chip
    expect(sand.eot!.me[0]).toBeCloseTo(0, 9); // its Steel replacement does not
  });
});
