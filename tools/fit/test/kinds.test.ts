import {describe, expect, it} from 'vitest';
import {levelTurns, type TurnSeen} from '../levels';
import {
  analyze, classify, collect, fitShift, forecast, listFault, overall, rateFault, render, shift, testKind, timing, type SlotRow,
} from '../kinds';
import {loadFixtures} from '../lib';
import {OPTS} from '../../cli/eval-replays';
import {parseReplay, type ParsedReplay} from '../../replay/parse';
import type {OppAction, OppJointProb} from '../../../packages/vgc-core/src/turn/types';

const NO = {switch: {y: 0}, protect: {y: 0}};

describe('S8 slot outcomes', () => {
  it('reads an observed action by its kind', () => {
    expect(classify({kind: 'switch', to: 2}, undefined, false)).toEqual({switch: {y: 1}, protect: {y: 0}});
    expect(classify({kind: 'move', move: 'Protect'}, undefined, true)).toEqual({switch: {y: 0}, protect: {y: 1}});
    expect(classify({kind: 'move', move: 'Wide Guard'}, undefined, false)).toEqual(NO);
  });

  it('counts a mon that fainted unseen as no in both tests', () => {
    expect(classify(undefined, undefined, true)).toEqual(NO);
  });

  it('reads cant by its reason, before fainting', () => {
    for (const reason of ['flinch', 'recharge', 'Disable']) expect(classify(undefined, reason, true)).toEqual(NO);
    expect(classify(undefined, 'slp', true)).toEqual({switch: {y: 0}, protect: {left: 'cant: slp'}});
  });

  it('leaves a slot cut off by the game\'s end out of both', () => {
    const left = {left: 'hidden, did not faint'};
    expect(classify(undefined, undefined, false)).toEqual({switch: left, protect: left});
  });
});

const move = (name: string): OppAction => ({kind: 'move', slot: 0, idx: 0, move: name, target: {kind: 'self'}});
const joint = (a: OppAction, p: number): OppJointProb => ({joint: {actions: [a, a], key: ''}, p});

describe('S8 forecast', () => {
  it('weights the levels by the posterior and sums to 1', () => {
    const swap: OppAction = {kind: 'switch', slot: 0, idx: 0, to: 1};
    const f = forecast(
      {beginner: [joint(move('Protect'), 0.1), joint(move('Splash'), 0.9)], intermediate: [joint(swap, 0.2), joint(move('Splash'), 0.8)]},
      {beginner: 0.25, intermediate: 0.75, advanced: 0}, 0,
    );
    expect(f.protect).toBeCloseTo(0.025, 12);
    expect(f.switch).toBeCloseTo(0.15, 12);
    expect(f.switch + f.protect + f.other).toBeCloseTo(1, 12);
  });
});

/** `events` of `n` slots did it, spread over 20 replays. */
function rows(n: number, events: number, p: number, threatened: boolean, streak = 0): SlotRow[] {
  return Array.from({length: n}, (_, k) => {
    const y: 0 | 1 = Math.floor((k + 1) * events / n) > Math.floor(k * events / n) ? 1 : 0;
    return {
      replay: `r${k % 20}`, side: 'p1', turn: k, slot: 0, group: 'headline', split: 'fit', species: 'x', threatened, streak,
      p: {switch: p, protect: p, other: 1 - 2 * p}, unlisted: false,
      outcome: {switch: {y}, protect: {y}},
    };
  });
}

describe('S8 measures', () => {
  // A logit shift of ln 2.25 takes 0.1 to 0.2 and 0.3 to 0.4909.
  const shifted = [...rows(100, 20, 0.1, false), ...rows(112, 55, 0.3, true)];

  it('shifts the forecasts so that their mean is the mean outcome', () => {
    const xs = [{p: 0.02, y: 1}, {p: 0.4, y: 0}, {p: 0, y: 1}, {p: 0.9, y: 0}, {p: 0.1, y: 1}];
    const b = fitShift(xs);
    expect(xs.reduce((a, x) => a + shift(x.p, b), 0) / xs.length).toBeCloseTo(0.6, 9);
  });

  it('gives no timing contrast to a plain rate error, and finds the rate fault', () => {
    const r = testKind(shifted, 'switch');
    expect(Math.abs(r.contrast.mean)).toBeLessThan(0.005);
    expect(rateFault(r.rate)).toBe(true);
  });

  it('times Protect on streak 0 only, and measures its rate on every slot', () => {
    const r = testKind([...shifted, ...rows(40, 0, 0.3, true, 1)], 'protect');
    expect(r.slots).toBe(252);
    expect(r.threatened.n + r.rest.n).toBe(212);
    expect(Math.abs(r.contrast.mean)).toBeLessThan(0.005);
  });

  it('keeps a slot with no chance of the action out of the test', () => {
    const r = testKind([...rows(10, 0, 0, false), ...rows(10, 5, 0.1, true)], 'switch');
    expect(r.slots).toBe(10);
    expect(r.closed).toBe(10);
  });
});

describe('S8 bars', () => {
  it('returns each verdict at the edges', () => {
    expect(timing({mean: 0.05, lo: 0.001, hi: 0.2})).toBe('design needed');
    expect(timing({mean: 0.0499, lo: 0.01, hi: 0.0999})).toBe('no design needed');
    expect(timing({mean: 0.05, lo: 0, hi: 0.1})).toBe('undecided');
    expect(timing({mean: 0.0499, lo: 0.01, hi: 0.1})).toBe('undecided');
    expect(overall(['no design needed', 'design needed'])).toBe('design needed');
    expect(overall(['no design needed', 'undecided'])).toBe('undecided');
    expect(overall(['no design needed', 'no design needed'])).toBe('no design needed');
  });

  it('calls a list fault only over 10%', () => {
    expect(listFault(100, 10)).toBe(false);
    expect(listFault(100, 11)).toBe(true);
    expect(listFault(0, 0)).toBe(false);
  });

  it('calls a rate fault at 0.03 when the interval excludes 0', () => {
    expect(rateFault({mean: 0.03, lo: 0.001, hi: 0.06})).toBe(true);
    expect(rateFault({mean: -0.03, lo: -0.06, hi: -0.001})).toBe(true);
    expect(rateFault({mean: 0.029, lo: 0.001, hi: 0.06})).toBe(false);
    expect(rateFault({mean: 0.05, lo: 0, hi: 0.1})).toBe(false);
  });

  it('does not change the verdict for a rate fault alone', () => {
    const a = analyze({slots: [...rows(1000, 300, 0.05, false), ...rows(1000, 300, 0.05, true)], turns: []});
    expect(a.kinds.switch.rateFault).toBe(true);
    expect(a.verdict).toBe('no design needed');
  });
});

describe('S8 replay pass', () => {
  const fixtures = loadFixtures();

  it('passes a turn whose only action is unlisted to the callback, and returns the same turns with or without one', () => {
    const f = fixtures[0];
    const r = parseReplay(f.log, {id: f.id});
    const seen: TurnSeen[] = [];
    const plain = levelTurns(r, 'p1', f.split);
    expect(levelTurns(r, 'p1', f.split, OPTS, s => seen.push(s))).toEqual(plain);

    const n = plain.find(t => seen.find(s => s.turn.n === t.turn)!.pending.obs.every(o => !o || o.kind === 'move'))!.turn;
    // The parsed events are changed in memory: every opponent move of that turn becomes one that no list holds.
    const changed: ParsedReplay = {...r, turns: r.turns.map(t => (t.n !== n ? t : {...t, events: {...t.events, p1View:
      t.events.p1View.map(e => (e.type === 'MoveUsed' && e.side === 'opp' ? {...e, move: 'Splash', target: undefined} : e))}}))};
    const after: number[] = [];
    const turns = levelTurns(changed, 'p1', f.split, OPTS, s => after.push(s.turn.n));
    expect(after).toContain(n);
    expect(turns.map(t => t.turn)).not.toContain(n);
  });

  it('gives the same report twice', () => {
    const run = () => render(analyze(collect(fixtures.slice(0, 4))), 'machine', 0);
    expect(run()).toBe(run());
  });
});
