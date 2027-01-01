/** Replay fixes, step 4: what the range lines and the recommendations say. */
import {describe, expect, it} from 'vitest';
import {parsePlay, type Recommendation} from '../../../packages/vgc-core/src';
import {mkSet, scenario} from '../../../packages/vgc-core/test/turn/helpers';
import type {OppAction} from '../../../packages/vgc-core/src/turn/types';
import {rangeLines, type EngineFigures} from '../ranges';
import {myText} from '../reasons';
import {recLine} from '../session';

const me = [
  mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 32], {ability: 'Defiant', moves: ['Sucker Punch', 'Iron Head', 'Protect', 'Kowtow Cleave']}),
  mkSet('Regieleki', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Transistor', moves: ['Volt Switch', 'Protect', 'Thunderbolt', 'Electroweb']}),
  mkSet('Incineroar', 'Careful', [32, 0, 0, 0, 32, 0], {ability: 'Intimidate', moves: ['Fake Out', 'Flare Blitz', 'Parting Shot', 'Protect']}),
  mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Unburden', moves: ['Close Combat', 'Dire Claw', 'Protect', 'Fake Out']}),
];
const state = () => scenario({me, opp: ['Whimsicott', 'Garchomp', 'Incineroar', 'Gholdengo']});
const pass = (slot: 0 | 1) => ({kind: 'pass' as const, slot});
const theirs = (move: string, slot: 0 | 1, idx: number): OppAction => ({kind: 'move', slot, idx, move, target: {kind: 'foe', slot: 0}});
const hit = (move: string, target = 0 as 0 | 1) => ({kind: 'move' as const, slot: 0 as const, move, target: {kind: 'foe' as const, slot: target}});
/** An engine that does no damage anywhere, so every range differs from it. */
const NONE: EngineFigures = {dealt: [0, 0], koOpp: [0, 0], taken: [0, 0], koMe: [0, 0]};
const lines = (move: string, their: readonly OppAction[], s = state()) =>
  rangeLines(s, {key: '', actions: [hit(move), pass(1)]}, their, NONE).filter(l => l.startsWith(`Kingambit ${move}`));

describe('the cause beside a range the engine disagrees with', () => {
  it('names Sucker Punch into a target that does not attack', () => {
    expect(lines('Sucker Punch', [theirs('Tailwind', 0, 0), pass(1)])[0]).toContain('before other effects: Sucker Punch fails, as Whimsicott is not attacking)');
    expect(lines('Sucker Punch', [theirs('Moonblast', 0, 0), pass(1)])[0]).toContain('(range is before other effects)');
  });
  it('names Encore on the attacker', () => {
    expect(lines('Iron Head', [theirs('Encore', 0, 0), pass(1)])[0]).toContain('before other effects: Encore on Kingambit)');
  });
  it('names a Focus Sash that keeps a full-HP target in', () => {
    const s = structuredClone(state());
    s.sides.opp.team[0].revealed.item = 'Focus Sash';
    s.sides.me.team[0].boosts.atk = 6;
    expect(lines('Iron Head', [pass(0), pass(1)], s)[0]).toContain('before other effects: Focus Sash)');
  });
  it('names a target that may leave first', () => {
    const their: OppAction[] = [{kind: 'move', slot: 0, idx: 0, move: 'U-turn', target: {kind: 'foe', slot: 1}}, pass(1)];
    expect(lines('Iron Head', their)[0]).toContain('before other effects: Whimsicott may leave first)');
  });
});

describe('a pivot', () => {
  const joint = {key: '', actions: [pass(0), {kind: 'move' as const, slot: 1 as const, move: 'Volt Switch', target: {kind: 'foe' as const, slot: 1 as const}, then: 3}] as const};
  it('says who comes in, in words, and reads back', () => {
    const text = myText(state(), {key: '', actions: [joint.actions[0], joint.actions[1]]});
    expect(text).toContain('Regieleki: Volt Switch → Garchomp, then Sneasler comes in');
    const r = parsePlay(state(), text);
    expect(r.ok && r.play.real.find(Boolean)).toEqual({kind: 'move', move: 'Volt Switch', target: {kind: 'foe', slot: 1}, then: 3, mega: false});
  });
});

describe('a knockout chance', () => {
  const rec = (dmgPct: [number, number]) => ({ev: 1, key: '', parts: [
    {slot: 0, species: 'Incineroar', label: 'Fake Out', target: 'Gholdengo', dmgPct, koPct: [50, 50]},
    {slot: 1, species: 'Regieleki', label: 'Protect'},
  ]}) as unknown as Recommendation;
  it('is not printed on a move that does no damage to its target', () => {
    expect(recLine(state(), rec([0, 0]))).not.toContain('KO');
    expect(recLine(state(), rec([10, 20]))).toContain('(KO 50%)');
  });
});
