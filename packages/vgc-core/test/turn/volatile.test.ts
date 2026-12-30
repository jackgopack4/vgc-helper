import {describe, expect, it} from 'vitest';
import {legalActions, validateEvent, apply, type BattleState} from '../../src';
import {makePokemon} from '../../src/calc/build';
import {confusionRolls} from '../../src/calc/confusion';
import {toMyCalcMon} from '../../src/state/select';
import {TURN_CONFIG} from '../../src/turn/config';
import {oppPolicy} from '../../src/turn/opponent';
import {resolvePair} from '../../src/turn/resolve';
import {confusionHit, statusActs} from '../../src/turn/status';
import {FOE0, FOE1, SELF, ctxOf, ev, joint, mkSet, mv, oppMove, oppPass, pass, run, scenario} from './helpers';

/**
 * Volatile state, status-aware P(acts) and action restrictions (M7b A4). Titles carry `cov:` tags the registry points to.
 * Champions values: sleep starts at 2, 3 or 3 tries; freeze thaws 1/4 per try and always on the third; full paralysis 1/8;
 * confusion self-hit 33/100 (sim-mechanics.json, `conditions`).
 */
const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Thunder Wave', 'Will-O-Wisp', 'Sleep Powder', 'Taunt', 'Protect', 'Trick Room']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const ME = [G, K, S, B];
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'];
const GARCHOMP = {side: 'opp', species: 'Garchomp'};
const vol = (volatile: string, value: unknown, who = GARCHOMP) => ({type: 'VolatileChanged', ...who, volatile, value});
const status = (st: string | null, who = GARCHOMP) => ({type: 'StatusChanged', ...who, status: st});
const endTurns = (n: number) => Array.from({length: n}, () => ({type: 'TurnEnded'}));
const scn = (events: Record<string, unknown>[] = [], me = ME) => scenario({me, opp: OPP, events});

/** What the opponent's slot-0 Iron Head does to my slot 0 (Gardevoir) in `s`. */
const ironHead = (s: BattleState) => resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Iron Head', FOE0), oppPass(1)]);
const awake = ironHead(scn()).taken[0];

describe('volatile state (M7b A4)', () => {
  it('cov:volatile-state Taunt, Encore and Disable count down at the turn end and end after their last turn', () => {
    let s = scn([vol('taunt', true), vol('encore', 'Earthquake'), vol('disable', 'Iron Head')]);
    const v = () => s.sides.opp.team[0].volatiles;
    expect(v()).toMatchObject({taunt: 3, encore: {move: 'Earthquake', turns: 3}, disable: {move: 'Iron Head', turns: 4}});
    s = run(s, ...endTurns(1));
    expect(v()).toMatchObject({taunt: 2, encore: {turns: 2}, disable: {turns: 3}});
    s = run(s, ...endTurns(2));
    expect(v()?.taunt).toBeUndefined();
    expect(v()?.encore).toBeUndefined();
    expect(v()?.disable).toMatchObject({turns: 1});
    s = run(s, ...endTurns(1));
    expect(v()).toBeUndefined();
  });

  it('cov:volatile-state volatiles clear on switch-out and on faint, but the sleep counter stays', () => {
    let s = scn([vol('taunt', true), vol('confusion', true), status('slp'), ...endTurns(1)]);
    expect(s.sides.opp.team[0].volatiles).toMatchObject({taunt: 2, confusion: 1, sleepTurns: 1});
    s = run(s, {type: 'BroughtRevealed', side: 'opp', species: ['Incineroar']}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Garchomp'});
    expect(s.sides.opp.team[0].volatiles).toEqual({sleepTurns: 1});
    let f = scn([vol('taunt', true)]);
    f = run(f, {type: 'Fainted', side: 'opp', species: 'Garchomp'});
    expect(f.sides.opp.team[0].volatiles).toBeUndefined();
  });

  it('cov:volatile-state Perish counts down each turn, and a count reported this turn is not ticked again', () => {
    let s = scn([vol('perish', 3)]);
    const p = () => s.sides.opp.team[0].volatiles?.perish;
    expect(p()).toBe(3);
    s = run(s, ...endTurns(1));
    expect(p()).toBe(3); // reported at this turn's end: already the count after it
    s = run(s, ...endTurns(1));
    expect(p()).toBe(2);
    s = run(s, vol('perish', 1), ...endTurns(1));
    expect(p()).toBe(1);
    s = run(s, ...endTurns(1));
    expect(p()).toBe(0);
    s = run(s, ...endTurns(1));
    expect(p()).toBe(0);
  });

  it('cov:volatile-state sleep and freeze counters start with the status and end with it', () => {
    let s = scn([status('slp')]);
    expect(s.sides.opp.team[0].volatiles?.sleepTurns).toBe(0);
    s = run(s, ...endTurns(2));
    expect(s.sides.opp.team[0].volatiles?.sleepTurns).toBe(2);
    s = run(s, status('slp'));
    expect(s.sides.opp.team[0].volatiles?.sleepTurns).toBe(2); // the same status again does not restart it
    s = run(s, status(null));
    expect(s.sides.opp.team[0].volatiles).toBeUndefined();
    s = run(s, status('frz'), ...endTurns(1));
    expect(s.sides.opp.team[0].volatiles?.freezeTurns).toBe(1);
  });

  it('cov:volatile-state the event validates and rejects bad values', () => {
    const ok = (e: Record<string, unknown>) => validateEvent(ev({type: 'VolatileChanged', side: 'opp', species: 'Garchomp', ...e})).ok;
    expect(ok({volatile: 'taunt', value: true})).toBe(true);
    expect(ok({volatile: 'encore', value: 'Earthquake'})).toBe(true);
    expect(ok({volatile: 'encore', value: true})).toBe(false);
    expect(ok({volatile: 'confusion', value: 3})).toBe(false);
    expect(ok({volatile: 'perish', value: 0})).toBe(true);
    expect(ok({volatile: 'nope', value: true})).toBe(false);
    expect(ok({volatile: 'taunt', value: false})).toBe(true);
    // An event for a mon that is not on the field is refused by the reducer, not thrown.
    const bad = apply(scn(), ev({type: 'VolatileChanged', side: 'opp', species: 'Incineroar', volatile: 'taunt', value: true}));
    expect(bad.ok).toBe(false);
  });
});

describe('status-aware P(acts) (M7b A4)', () => {
  it('cov:sleep-acts an asleep opponent deals nothing on its first try, a third on the second, and everything on the third (Champions 2, 3, 3)', () => {
    expect(awake).toBeGreaterThan(5);
    expect(ironHead(scn([status('slp')])).taken[0]).toBeCloseTo(0, 9);
    expect(ironHead(scn([status('slp'), ...endTurns(1)])).taken[0]).toBeCloseTo(awake / 3, 9);
    expect(ironHead(scn([status('slp'), ...endTurns(2)])).taken[0]).toBeCloseTo(awake, 9);
  });

  it('cov:sleep-acts Sleep Talk works asleep, and Early Bird wakes sooner', () => {
    const asleep = scn([status('slp')]);
    expect(statusActs(asleep, 'opp', 0, 'Sleep Talk').pass).toBe(1);
    expect(statusActs(asleep, 'opp', 0, 'Iron Head').pass).toBe(0);
    const EB = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Early Bird', moves: ['Moonblast']});
    const mine = scn([{type: 'StatusChanged', side: 'me', species: 'Gardevoir', status: 'slp'}], [EB, K, S, B]);
    expect(statusActs(mine, 'me', 0, 'Moonblast').pass).toBeCloseTo(1 / 3, 9);
  });

  it('cov:freeze-acts a frozen opponent thaws 1/4 per try and always on the third; a thawing move always works', () => {
    expect(ironHead(scn([status('frz')])).taken[0]).toBeCloseTo(awake / 4, 9);
    expect(ironHead(scn([status('frz'), ...endTurns(2)])).taken[0]).toBeCloseTo(awake, 9);
    const s = scn([status('frz')]);
    expect(statusActs(s, 'opp', 0, 'Flare Blitz').pass).toBe(1);
    expect(statusActs(s, 'opp', 0, 'Iron Head').pass).toBeCloseTo(1 / 4, 9);
  });

  it('cov:par-acts a paralysed opponent is fully paralysed 1/8 of the time (Champions, not 1/4)', () => {
    expect(ironHead(scn([status('par')])).taken[0]).toBeCloseTo(awake * 7 / 8, 9);
  });

  it('cov:confusion-acts a confused mon acts 67% of the time and hits itself otherwise, and the self-hit is counted as damage', () => {
    const s = scn([{type: 'VolatileChanged', side: 'me', species: 'Gardevoir', volatile: 'confusion', value: true}]);
    const dealtAwake = resolvePair(ctxOf(scn()), joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppPass(0), oppPass(1)]).dealt[0];
    const r = resolvePair(ctxOf(s), joint(mv(0, 'Moonblast', FOE0), pass(1)), [oppPass(0), oppPass(1)]);
    expect(r.dealt[0]).toBeCloseTo(dealtAwake * 0.67, 9);
    expect(r.taken[0]).toBeCloseTo(0.33 * confusionHit(s, 'me', 0).meanPct, 9);
    expect(r.taken[0]).toBeGreaterThan(1);
    // The same on the opponent: the self-hit shows up as damage dealt to its own slot.
    const o = ironHead(scn([vol('confusion', true)]));
    expect(o.taken[0]).toBeCloseTo(awake * 0.67, 9);
    expect(o.dealt[0]).toBeGreaterThan(0);
  });

  it('cov:confusion-acts later tries are less likely to roll the self-hit, and the fifth never does', () => {
    const at = (k: number) => statusActs(scn([vol('confusion', true), ...endTurns(k)]), 'opp', 0, 'Iron Head').selfHit;
    expect(at(0)).toBeCloseTo(0.33, 9);
    expect(at(1)).toBeCloseTo(0.33 * 3 / 4, 9);
    expect(at(2)).toBeCloseTo(0.33 * 2 / 3, 9);
    expect(at(3)).toBeCloseTo(0.33 / 2, 9);
    expect(at(4)).toBe(0);
  });

  it('cov:confusion-acts the self-hit uses 40 power, no type, the mon\'s own Attack and Defense, and the 16 rolls from 85 to 100', () => {
    const s = scn();
    const mon = toMyCalcMon(s.sides.me.team[0]);
    const raw = makePokemon(mon).rawStats;
    const level = makePokemon(mon).level;
    const maxHp = makePokemon(mon).maxHP();
    const base = Math.floor(Math.floor(Math.floor(Math.floor(2 * level / 5 + 2) * 40 * raw.atk) / raw.def) / 50) + 2;
    const rolls = confusionRolls(mon);
    expect(rolls).toHaveLength(16);
    expect(rolls[0]).toBeCloseTo(Math.floor(base * 0.85) / maxHp * 100, 9);
    expect(rolls[15]).toBeCloseTo(base / maxHp * 100, 9);
    // +2 Defense lowers it, +2 Attack raises it.
    expect(confusionRolls({...mon, boosts: {def: 2}})[15]).toBeLessThan(rolls[15]);
    expect(confusionRolls({...mon, boosts: {atk: 2}})[15]).toBeGreaterThan(rolls[15]);
  });

  it('cov:terrain-status Electric Terrain stops Sleep Powder and Misty Terrain stops every status on a grounded foe', () => {
    const val = (s: BattleState, move: string) => resolvePair(ctxOf(s), joint(mv(0, move, FOE0), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
    expect(val(scn(), 'Sleep Powder')).toBeGreaterThan(0);
    expect(val(scn([{type: 'FieldChanged', kind: 'terrain', value: 'electric'}]), 'Sleep Powder')).toBeCloseTo(0, 9);
    expect(val(scn([{type: 'FieldChanged', kind: 'terrain', value: 'electric'}]), 'Will-O-Wisp')).toBeGreaterThan(0);
    expect(val(scn([{type: 'FieldChanged', kind: 'terrain', value: 'misty'}]), 'Will-O-Wisp')).toBeCloseTo(0, 9);
    expect(val(scn([{type: 'FieldChanged', kind: 'terrain', value: 'misty'}]), 'Sleep Powder')).toBeCloseTo(0, 9);
  });

  it('cov:terrain-status Taunt and Encore are not worth casting on a mon that already has them, even with a status on it', () => {
    const val = (s: BattleState, move: string) => resolvePair(ctxOf(s), joint(mv(0, move, FOE1), pass(1)), [oppPass(0), oppPass(1)]).statusValue;
    const R = {side: 'opp', species: 'Rillaboom'};
    expect(val(scn([status('par', R)]), 'Taunt')).toBeGreaterThan(0);
    expect(val(scn([vol('taunt', true, R)]), 'Taunt')).toBeCloseTo(0, 9);
  });
});

describe('action restrictions from volatiles (M7b A4)', () => {
  const keyOf = (s: BattleState, slot: 0 | 1) => legalActions(s, slot, TURN_CONFIG).filter(a => a.kind === 'move').map(a => (a as {move: string}).move);
  const mine = (volatile: string, value: unknown) => scn([{type: 'VolatileChanged', side: 'me', species: 'Gardevoir', volatile, value}]);

  it('cov:taunt-actions a Taunted mon of mine has no status-move actions', () => {
    expect(keyOf(scn(), 0)).toEqual(expect.arrayContaining(['Thunder Wave', 'Protect', 'Moonblast']));
    const t = keyOf(mine('taunt', true), 0);
    expect(t).toContain('Moonblast');
    for (const m of ['Thunder Wave', 'Will-O-Wisp', 'Sleep Powder', 'Taunt', 'Protect', 'Trick Room']) expect(t).not.toContain(m);
  });

  it('cov:taunt-actions Encore locks my mon to the move it showed, and Disable removes one move', () => {
    expect([...new Set(keyOf(mine('encore', 'Sleep Powder'), 0))]).toEqual(['Sleep Powder']);
    const d = keyOf(mine('disable', 'Moonblast'), 0);
    expect(d).not.toContain('Moonblast');
    expect(d).toContain('Sleep Powder');
    // A taunted mon that is encored into a status move has nothing to use: it passes (Struggle is not modelled).
    const both = scn([
      {type: 'VolatileChanged', side: 'me', species: 'Gardevoir', volatile: 'encore', value: 'Sleep Powder'},
      {type: 'VolatileChanged', side: 'me', species: 'Gardevoir', volatile: 'taunt', value: true},
    ]);
    expect(legalActions(both, 0, TURN_CONFIG).filter(a => a.kind === 'move')).toEqual([]);
  });

  it('cov:taunt-actions the opponent policy drops status moves under Taunt, locks Encore and drops a Disabled move', () => {
    const slot0 = (s: BattleState) => new Set(oppPolicy(s, 'beginner').full.map(e => e.joint.key.split('|')[0].split(':').slice(0, 2).join(':')));
    const open = scn([{type: 'MoveUsed', ...GARCHOMP, move: 'Earthquake'}]);
    expect(slot0(open)).toContain('m:protect');
    expect(slot0(open)).toContain('m:earthquake');
    expect(slot0(run(open, vol('taunt', true)))).not.toContain('m:protect');
    expect([...slot0(run(open, vol('encore', 'Earthquake')))]).toEqual(['m:earthquake']);
    expect(slot0(run(open, vol('disable', 'Earthquake')))).not.toContain('m:earthquake');
  });
});

describe('Sturdy after the item is used (M7b A4)', () => {
  it('cov:sash a Sturdy mon whose item is used up still survives a single hit at full HP', () => {
    const mk = (ability: string) => mkSet('Sneasler', 'Jolly', [0, 0, 0, 0, 0, 32], {item: 'Sitrus Berry', ability, moves: ['Close Combat', 'Protect']});
    const opp = ['Talonflame', 'Rillaboom', 'Incineroar', 'Garchomp'];
    const consumed = {type: 'ItemRevealed', side: 'me', species: 'Sneasler', item: 'Sitrus Berry', consumed: true};
    const ko = (ability: string) => {
      const s = scenario({me: [mk(ability), K, mk(ability), K], opp, events: [consumed]});
      return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, 'Brave Bird', FOE0), oppPass(1)]).koMe[0];
    };
    expect(ko('Unburden')).toBeCloseTo(1, 9);
    expect(ko('Sturdy')).toBe(0);
  });
});
