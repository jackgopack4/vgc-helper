import {describe, expect, it} from 'vitest';
import {TURN_CONFIG} from '../../../packages/vgc-core/src';
import {changedShare, decisions, trial} from '../decisions';
import {fullRun, loadFixtures, type FitTurn} from '../lib';
import {GROUP3, group3Value} from '../search';

const turn = (ev: number[], n = 1): FitTurn =>
  ({replay: 'a', side: 'p1', turn: n, winner: true, split: 'fit', full: true, keys: ev.map((_, i) => `k${i}`), hit: ev.map(() => true), ev});

describe('S7 full-run trials', () => {
  it('counts a turn as changed when any EV differs', () => {
    expect(changedShare([turn([1, 2], 1), turn([1, 2], 2)], [turn([1, 2], 1), turn([1, 3], 2)])).toBe(0.5);
  });

  it('gives the default weights at the start point', () => {
    const v = group3Value(Object.fromEntries(GROUP3.map(g => [g.name, g.start])), TURN_CONFIG.value);
    for (const [k, x] of Object.entries(v)) expect(x, k).toEqual(TURN_CONFIG.value[k as keyof typeof v]);
  });

  it('scores a fixture from stored states as a full run does', () => {
    const one = loadFixtures().slice(0, 1);
    const stored = trial(decisions(one, {}), {});
    const full = fullRun(one).turns;
    const byTurn = (a: FitTurn, b: FitTurn) => `${a.side}${a.turn}`.localeCompare(`${b.side}${b.turn}`);
    const view = (ts: FitTurn[]) => [...ts].sort(byTurn).map(t => ({side: t.side, turn: t.turn, ev: [...t.ev].sort((a, b) => a - b), hits: t.hit.filter(Boolean).length}));
    expect(view(stored)).toEqual(view(full));
    expect(stored.length).toBeGreaterThan(0);
  });
});
