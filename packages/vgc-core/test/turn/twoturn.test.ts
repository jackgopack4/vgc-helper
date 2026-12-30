import {describe, expect, it} from 'vitest';
import {legalActions, validateEvent, type BattleState} from '../../src';
import {TURN_CONFIG} from '../../src/turn/config';
import {oppPolicy} from '../../src/turn/opponent';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, ev, joint, mkSet, mv, oppMove, oppPass, pass, run, scenario} from './helpers';

/**
 * Two-turn moves and semi-invulnerability (M7c C10). Showdown: the `twoturnmove` condition (`data/conditions.ts:287`), the exception lists
 * in `data/moves.ts` (Fly 5925, Bounce 1731, Dig 3616, Dive 3785, Phantom Force 13335), No Guard (`data/abilities.ts:2970`) and
 * `getMoveRequestData` (`sim/pokemon.ts:1104`), which locks the mon to the move.
 */
const DIGGER = () => mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Dig', 'Fly', 'Solar Beam', 'Earthquake', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const RILLA = mkSet('Rillaboom', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const OPP = ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'];
const world = (events: Record<string, unknown>[] = []) => scenario({me: [DIGGER(), KING, RILLA, DIGGER()], opp: OPP, events});
const used = (move: string, target = 'Incineroar') => ({type: 'MoveUsed', side: 'me', species: 'Garchomp', move, target});
const vol = (s: BattleState) => s.sides.me.team[0].volatiles?.charging;
const charged = (move = 'Dig') => world([used(move)]);
const nextTurn = (s: BattleState) => run(s, {type: 'TurnEnded'});
const oppUsed = (move: string) => ({type: 'MoveUsed', side: 'opp', species: 'Incineroar', move, target: 'Garchomp'});

describe('the two-turn volatile (M7c C10)', () => {
  it('cov:semi-invulnerable a charge move sets the volatile, the next turn keeps it, and the strike clears it', () => {
    let s = charged('Dig');
    expect(vol(s)).toMatchObject({move: 'Dig', turns: 2, target: 0});
    s = nextTurn(s);
    expect(vol(s)).toMatchObject({move: 'Dig', turns: 1});
    s = run(s, used('Dig'));
    expect(vol(s)).toBeUndefined();
  });
  it('cov:semi-invulnerable the volatile ends when the strike turn passes without the move, and when the mon leaves', () => {
    expect(vol(nextTurn(nextTurn(charged())))).toBeUndefined();
    const left = run(charged(), {type: 'SwitchedIn', side: 'me', species: 'Rillaboom', replaces: 'Garchomp'});
    expect(left.sides.me.team[0].volatiles?.charging).toBeUndefined();
  });
  it('cov:charge Solar Beam in sun is a one-turn move, and in rain it charges', () => {
    const sun = world([{type: 'FieldChanged', kind: 'weather', value: 'sun'}, used('Solar Beam')]);
    expect(vol(sun)).toBeUndefined();
    expect(vol(world([{type: 'FieldChanged', kind: 'weather', value: 'rain'}, used('Solar Beam')]))).toMatchObject({move: 'Solar Beam'});
  });
  it('cov:semi-invulnerable the event can set and end it, and takes a move name', () => {
    const set = {type: 'VolatileChanged', side: 'me', species: 'Garchomp', volatile: 'twoturn'};
    expect(validateEvent(ev({...set, value: 'Fly'})).ok).toBe(true);
    expect(validateEvent(ev({...set, value: false})).ok).toBe(true);
    expect(validateEvent(ev({...set, value: true})).ok).toBe(false);
    expect(vol(world([{...set, value: 'Fly'}]))).toMatchObject({move: 'Fly', turns: 2});
    expect(vol(world([{...set, value: 'Fly'}, {...set, value: false}]))).toBeUndefined();
  });
});

describe('a charging mon has no choice (M7c C10)', () => {
  it('cov:semi-invulnerable my mon can only use the move, aimed at the foe it chose, and cannot switch', () => {
    const s = nextTurn(charged('Fly'));
    const acts = legalActions(s, 0, TURN_CONFIG);
    expect(acts.length).toBeGreaterThan(0);
    expect(acts.every(a => a.kind === 'move' && a.move === 'Fly')).toBe(true);
    expect(acts.every(a => a.kind === 'move' && a.target.kind === 'foe' && a.target.slot === 0)).toBe(true);
    expect(legalActions(nextTurn(world()), 0, TURN_CONFIG).some(a => a.kind === 'switch')).toBe(true);
  });
  it('cov:semi-invulnerable the opponent policy keeps a charging mon on its move and in the slot', () => {
    const s = nextTurn(run(world(), oppUsed('Fly')));
    expect(s.sides.opp.team[0].volatiles?.charging).toMatchObject({move: 'Fly', turns: 1});
    const slot0 = new Set(oppPolicy(s, 'beginner').full.map(e => e.joint.key.split('|')[0].split(':').slice(0, 2).join(':')));
    expect([...slot0]).toEqual(['m:fly']);
  });
});

describe('semi-invulnerable turns in the resolver (M7c C10)', () => {
  const dig = (foeMove: string, myMove = 'Dig', s = world()) => {
    const my = joint(mv(0, myMove, FOE0), pass(1));
    return resolvePair(ctxOf(s), my, [oppMove(s, 0, foeMove, FOE0), oppPass(1)]);
  };
  it('cov:semi-invulnerable on the charge turn a single-target hit from a slower foe misses, and the Dig user still takes Earthquake', () => {
    const open = dig('Flare Blitz', 'Earthquake');
    const hidden = dig('Flare Blitz');
    expect(open.taken[0]).toBeGreaterThan(20);
    expect(hidden.taken[0]).toBeLessThan(open.taken[0] * 0.1);
    expect(dig('Earthquake').taken[0]).toBeGreaterThan(open.taken[0] * 0.3);
  });
  it('cov:semi-invulnerable Fly is not reached by Thunder or Hurricane, and Dive not by Surf', () => {
    const fly = (foe: string) => dig(foe, 'Fly').taken[0];
    expect(fly('Flare Blitz')).toBeLessThan(2);
    expect(fly('Hurricane')).toBeGreaterThan(5);
    expect(dig('Surf', 'Dive').taken[0]).toBeGreaterThan(5);
    expect(dig('Flare Blitz', 'Dive').taken[0]).toBeLessThan(2);
  });
  it('cov:semi-invulnerable No Guard on the attacker goes through', () => {
    const s = scenario({me: [DIGGER(), KING, RILLA, DIGGER()], opp: OPP, events: [{type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'No Guard'}]});
    expect(dig('Flare Blitz', 'Dig', s).taken[0]).toBeGreaterThan(20);
  });
  it('cov:semi-invulnerable on the strike turn a faster foe still misses, and the strike itself lands', () => {
    const s = nextTurn(charged('Dig'));
    const fast = dig('Fake Out', 'Dig', s);
    expect(fast.taken[0]).toBeLessThan(2);
    const strike = dig('Flare Blitz', 'Dig', s);
    expect(strike.dealt[0]).toBeGreaterThan(20);
    expect(dig('Flare Blitz', 'Dig', world()).dealt[0]).toBe(0);
  });
  it('cov:charge the charge turn books the strike as delayed damage on the target, less when the user may not live to use it', () => {
    const alone = (s: BattleState) => resolvePair(ctxOf(s), joint(mv(0, 'Dig', FOE0), pass(1)), [oppPass(0), oppPass(1)]);
    const plain = alone(world());
    expect(plain.dealt[0]).toBe(0);
    expect(plain.eot?.opp[0]).toBeLessThan(-10);
    // A foe that outspeeds and KOs the user first leaves nothing to book.
    const s = world();
    const hit = resolvePair(ctxOf(s), joint(mv(0, 'Dig', FOE0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    expect(hit.eot?.opp[0] ?? 0).toBeGreaterThanOrEqual(plain.eot!.opp[0]);
    expect(plain.eot!.opp[0]).toBeLessThan(hit.eot!.opp[0] - 0.001);
  });
});
