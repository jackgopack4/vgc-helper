import {describe, expect, it} from 'vitest';
import {advise} from '../../src/turn/search';
import {rescore} from '../../src/turn/rescore';
import {TURN_CONFIG} from '../../src/turn/config';
import type {PairOutcome} from '../../src/turn/resolve';
import type {SearchResult} from '../../src/turn/types';
import {joint, mkSet, pass, scenario, sw} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect', 'Wide Guard']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect', 'Tailwind', 'Rock Slide']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const make = () => scenario({me: [G, K, S, K], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']});

const outcome = (dealt: number, ko: number): PairOutcome => ({
  dealt: [dealt, 0], taken: [0, 0], koOpp: [ko, 0], koMe: [0, 0], koBefore: {me: [0, 0], opp: [0, 0]},
  fieldDelta: {tailwind: 0, trickRoom: 0}, statusValue: 0, flags: {} as PairOutcome['flags'],
});

/** A hand-built result: `chip` deals 60 HP points, `ko` deals 10 and KOs half of the time. */
function synthetic(): SearchResult {
  const chip = joint(sw(0, 2), pass(1)), ko = joint(sw(0, 3), pass(1)), opp = joint(pass(0), pass(1));
  return {
    top: [], ranked: [], opponent: {posterior: TURN_CONFIG.prior, mode: TURN_CONFIG.mode, byLevel: {}},
    stats: {myJoints: 2, oppJoints: 1, pairs: 2, truncated: false, tableEntries: 0, calcCalls: 0, calcComputed: 0}, warnings: [],
    outcomes: {
      joints: [chip, ko], oppKeys: [opp.key], used: ['beginner'], dists: {beginner: [{joint: opp, p: 1}] as never},
      weights: {beginner: 1, intermediate: 0, advanced: 0}, mode: {kind: 'fixed', level: 'beginner'}, value: TURN_CONFIG.value,
      pairs: [[outcome(60, 0)], [outcome(10, 0.5)]],
    },
  };
}

describe('rescore (M8 S7a)', () => {
  it('leaves the result shape unchanged without keepOutcomes', () => {
    expect('outcomes' in advise(make())).toBe(false);
  });

  it('gives the ranking of advise with no new weights, in every mode', () => {
    for (const mode of [undefined, {kind: 'worstCase' as const}]) {
      const r = advise(make(), {keepOutcomes: true, ...(mode ? {config: {mode}} : {})});
      const again = rescore(r, {});
      expect(again.warnings).toEqual([]);
      expect(again.ranked.map(x => x.key)).toEqual(r.ranked.map(x => x.key));
      again.ranked.forEach((x, i) => expect(Math.abs(x.ev - r.ranked[i].ev)).toBeLessThan(1e-9));
    }
  });

  it('a raised ko weight moves the KO joint to first', () => {
    const r = synthetic();
    const [chip, ko] = r.outcomes!.joints;
    expect(rescore(r, {}).ranked.map(x => x.key)).toEqual([chip.key, ko.key]);
    expect(rescore(r, {ko: 200}).ranked.map(x => x.key)).toEqual([ko.key, chip.key]);
  });

  it('warns on a weight it cannot re-score and on a result without outcomes', () => {
    const r = advise(make(), {keepOutcomes: true});
    expect(rescore(r, {itemLoss: 1} as never).warnings.map(w => w.code)).toEqual(['RescoreUnknownWeight']);
    const bare = advise(make());
    const none = rescore(bare, {ko: 1});
    expect(none.ranked).toBe(bare.ranked);
    expect(none.warnings.map(w => w.code)).toEqual(['RescoreNoOutcomes']);
  });

  it('keeps outcomes that survive JSON', () => {
    const r = advise(make(), {keepOutcomes: true});
    const back = JSON.parse(JSON.stringify(r)) as SearchResult;
    expect(rescore(back, {ko: 60})).toEqual(rescore(r, {ko: 60}));
  });
});
