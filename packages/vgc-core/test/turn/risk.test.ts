import {describe, expect, it} from 'vitest';
import {expectedDamage} from '../../src/infer/query';
import {resolvePair, type PairOutcome} from '../../src/turn/resolve';
import {RISK_RULES, pickNote, riskContext, riskNote, type MixEntry} from '../../src/turn/risk';
import type {OppActionInfo} from '../../src/turn/opponent';
import type {BattleState} from '../../src';
import type {JointAction, RiskNote} from '../../src/turn/types';
import {FOE0, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect', 'Fake Out']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const base = (events: Record<string, unknown>[] = []) => scenario({me: [G, K, S, B], opp: OPP, events});
const oppUsed = (move: string) => ({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move});

type Info = [OppActionInfo, OppActionInfo];
/** The notes of each rule, `riskNote`, and the codes, for a one-entry mix. */
function rules(s: BattleState, my: JointAction, info: Info, edit: (o: PairOutcome) => PairOutcome = o => o) {
  const ctx = ctxOf(s);
  const mix: MixEntry[] = [{key: 'x', p: 1, info, outcome: edit(resolvePair(ctx, my, info))}];
  const c = riskContext(ctx, my, mix)!;
  const byRule = RISK_RULES.map(rule => rule(c));
  return {byRule, note: riskNote(ctx, my, mix), picked: pickNote(byRule.flat())};
}
const CODES = ['WideGuard', 'OutspedIfScarf', 'ProtectFail', 'Redirected', 'KOdFirst', 'FakeOutBlocked', 'FeintRisk', 'CritRisk'];

/** The rule at `index` fires, every note carries its own rule's code, and `riskNote` is the pick of all notes. */
function check(r: ReturnType<typeof rules>, index: number): void {
  expect(r.byRule[index].length).toBeGreaterThan(0);
  r.byRule.forEach((notes, i) => { for (const n of notes) expect(n.code).toBe(CODES[i]); });
  expect(r.note).toEqual(r.picked);
}

describe('risk rules and pickNote', () => {
  it('has the eight rules', () => {
    expect(RISK_RULES.length).toBe(CODES.length);
  });

  it('pickNote takes the largest EV loss, and the earlier note on a tie', () => {
    const n = (code: string, evLoss: number): RiskNote => ({code, text: code, evLoss});
    expect(pickNote([])).toBeUndefined();
    expect(pickNote([n('a', 1), n('b', 1)])!.code).toBe('a');
    expect(pickNote([n('a', 1), n('b', 1 + 1e-13)])!.code).toBe('a');
    expect(pickNote([n('a', 1), n('b', 2), n('c', 2)])!.code).toBe('b');
  });

  it('an empty mix gives no context and no note', () => {
    const s = base();
    const my = joint(mv(0, 'Protect', SELF), pass(1));
    expect(riskContext(ctxOf(s), my, [])).toBeUndefined();
    expect(riskNote(ctxOf(s), my, [])).toBeUndefined();
  });

  it('Wide Guard', () => {
    const s = base([oppUsed('Wide Guard'), {type: 'TurnEnded'}]);
    check(rules(s, joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}), pass(1)), [oppPass(0), oppPass(1)]), 0);
  });

  it('Protect fails', () => {
    const s = base([{type: 'MoveUsed', side: 'me', species: 'Gardevoir', move: 'Protect'}, oppUsed('Rock Slide'), {type: 'TurnEnded'}]);
    const r = rules(s, joint(mv(0, 'Protect', SELF), pass(1)), [oppMove(s, 0, 'Moonblast', FOE0), oppPass(1)]);
    check(r, 2);
    expect(r.note!.code).toBe('ProtectFail');
  });

  it('Redirected', () => {
    const s = base();
    check(rules(s, joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppPass(0), oppMove(s, 1, 'Follow Me', SELF)]), 3);
  });

  it('KO\'d before moving', () => {
    const s = base();
    const r = rules(s, joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppPass(0), oppPass(1)], o => ({...o, koBefore: {...o.koBefore, me: [0.5, 0]}}));
    check(r, 4);
  });

  it('Fake Out blocked by Psychic Terrain', () => {
    const s = base([{type: 'FieldChanged', kind: 'terrain', value: 'Psychic'}]);
    check(rules(s, joint(mv(0, 'Fake Out', FOE0), pass(1)), [oppPass(0), oppPass(1)]), 5);
  });

  it('Feint', () => {
    const s = base([oppUsed('Feint'), {type: 'TurnEnded'}]);
    check(rules(s, joint(mv(0, 'Protect', SELF), pass(1)), [oppPass(0), oppPass(1)]), 6);
  });

  it('a crit KOs', () => {
    const full = base();
    const hit = (isCrit: boolean) => expectedDamage(full, {side: 'opp', idx: 0}, 'Earthquake', {side: 'me', idx: 0}, {forms: 'worst', isCrit});
    const hp = Math.floor((hit(false).maxPct + hit(true).minPct) / 2);
    const s = base([{type: 'HpChanged', side: 'me', species: 'Gardevoir', hpPct: hp}]);
    const r = rules(s, joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppMove(s, 0, 'Earthquake', {kind: 'spreadAll'}), oppPass(1)],
      o => ({...o, taken: [hp - 1, o.taken[1]]}));
    check(r, 7);
  });
});
