import {describe, expect, it} from 'vitest';
import {undo} from '../../src';
import {TURN_CONFIG} from '../../src/turn/config';
import {describeLevels, effectiveLevels} from '../../src/turn/levels';
import {observe, observeAll} from '../../src/turn/track';
import {ev, mkSet, scenario} from './helpers';

const G = mkSet('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast', 'Heat Wave', 'Protect']});
const K = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const S = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 0], {moves: ['Close Combat', 'Protect']});
const B = mkSet('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash', 'Protect']});
const start = () => scenario({me: [G, K, S, B], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler']});
const me = (species: string, move: string) => ev({type: 'MoveUsed', side: 'me', species, move});
const opp = (species: string, move: string, target?: string) => ev({type: 'MoveUsed', side: 'opp', species, move, ...(target ? {target} : {})});
const end = () => ev({type: 'TurnEnded'});
const turn = (...es: ReturnType<typeof ev>[]) => [me('Gardevoir', 'Protect'), ...es, end()];

/** The posterior before any evidence. */
const PRIOR = effectiveLevels(TURN_CONFIG.prior, TURN_CONFIG);

describe('observe (M7 step 9)', () => {
  it('S6a: beginner-like play moves the posterior toward beginner', () => {
    const evs = [1, 2, 3].flatMap(() => turn(opp('Garchomp', 'High Horsepower', 'Kingambit'), opp('Rillaboom', 'Grassy Glide', 'Gardevoir')));
    const r = observeAll(start(), evs);
    expect(r.error).toBeUndefined();
    expect(r.state.levels!.posterior.beginner).toBeGreaterThan(0.5);
    expect(r.state.levels!.history.length).toBe(3);
  });

  it('S6b: intermediate-like play moves the posterior toward intermediate', () => {
    const evs = [
      ...turn(opp('Garchomp', 'Earthquake'), opp('Rillaboom', 'Fake Out', 'Gardevoir')),
      ...turn(opp('Garchomp', 'Protect'), opp('Rillaboom', 'Wood Hammer', 'Gardevoir')),
      ...turn(opp('Garchomp', 'Protect'), opp('Rillaboom', 'Wood Hammer', 'Gardevoir')),
    ];
    const r = observeAll(start(), evs);
    expect(r.error).toBeUndefined();
    expect(r.state.levels!.posterior.intermediate).toBeGreaterThan(PRIOR.intermediate);
  });

  it('S6c: undo restores the earlier levels deep-equal', () => {
    const s0 = start();
    const a = observeAll(s0, turn(opp('Garchomp', 'Earthquake'), opp('Rillaboom', 'Fake Out', 'Gardevoir'))).state;
    const b = observeAll(a, turn(opp('Garchomp', 'Protect'), opp('Rillaboom', 'Wood Hammer', 'Gardevoir')));
    expect(b.state.levels!.history.length).toBe(2);
    let cur = b.state;
    for (let i = 0; i < 4; i++) {
      const u = undo(cur);
      if (!u.ok) throw new Error('undo failed');
      cur = u.state;
    }
    expect(cur.levels).toEqual(a.levels);
    expect(cur.turn).toBe(a.turn);
  });

  it('S6d: describeLevels uses the fixed format', () => {
    expect(describeLevels(undefined, TURN_CONFIG)).toBe('opponent level: beginner 0.20 · intermediate 0.80 · advanced n/a (0 turns observed, 0 unmodeled)');
    const r = observeAll(start(), turn(opp('Garchomp', 'Earthquake'), opp('Rillaboom', 'Fake Out', 'Gardevoir')));
    expect(describeLevels(r.state.levels, TURN_CONFIG)).toMatch(/^opponent level: beginner \d\.\d\d · intermediate \d\.\d\d · advanced n\/a \(1 turns observed, 0 unmodeled\)$/);
  });

  it('an unmodeled observation leaves the posterior unchanged and warns', () => {
    const r = observeAll(start(), turn(opp('Garchomp', 'Splash'), opp('Rillaboom', 'Round')));
    const t = r.state.levels!;
    expect(t.posterior.beginner).toBeCloseTo(PRIOR.beginner, 9);
    expect(t.history[0].unmodeled).toBe(2);
    expect(r.warnings.some(w => w.code === 'ObservedActionUnmodeled')).toBe(true);
  });

  it('a 0-confidence observation changes nothing', () => {
    const e0 = (e: Record<string, unknown>) => ({...ev(e), confidence: 0});
    const evs = [me('Gardevoir', 'Protect'), e0({type: 'MoveUsed', side: 'opp', species: 'Rillaboom', move: 'Fake Out', target: 'Gardevoir'}), end()];
    const r = observeAll(start(), evs);
    expect(r.state.levels!.posterior.beginner).toBeCloseTo(PRIOR.beginner, 9);
  });

  it('reads a move on the partner as such when both teams have that species', () => {
    const mirror = () => scenario({me: [G, S, K, B], opp: ['Garchomp', 'Rillaboom', 'Incineroar', 'Sneasler'], oppLead: [0, 3]});
    const hit = (targetAlly: boolean) => observeAll(mirror(), [
      me('Gardevoir', 'Protect'),
      ev({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Dragon Claw', target: 'Sneasler', ...(targetAlly ? {targetAlly} : {})}),
    ]).state;
    const ally = hit(true), foe = hit(false);
    expect(ally.levels!.pending!.obs[0]).toMatchObject({target: {kind: 'ally'}, targetIdx: 3});
    expect(foe.levels!.pending!.obs[0]).toMatchObject({target: {kind: 'foe', slot: 1}, targetIdx: 1});
    expect(ally.sides.opp.team[0].lastTarget).toBeUndefined();
    expect(foe.sides.opp.team[0].lastTarget).toBe(1);
    expect(ally.inference!.pending!.targets).toEqual([]);
    expect(foe.inference!.pending!.targets).toEqual([1]);
  });

  it('observe returns the reducer error unchanged', () => {
    const r = observe(start(), ev({type: 'MoveUsed', side: 'opp', species: 'Nobody', move: 'Tackle'}));
    expect(r.ok).toBe(false);
  });
});
