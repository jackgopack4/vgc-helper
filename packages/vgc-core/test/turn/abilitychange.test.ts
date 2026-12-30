import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {ABILITY_CHANGERS} from '../../src/turn/selffx';
import {COVERS} from './coverage/covers';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario} from './helpers';

/**
 * Ability changers (M7c C7). Base `data/moves.ts`: Gastro Acid :6432, Worry Seed :21063, Simple Beam :16486, Entrainment :4865,
 * Role Play :15328, Doodle :3819. The change reaches the resolver's later ability reads only (the calc damage keeps the old ability).
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const BOOM = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Explosion', 'Earthquake']});
const ACID = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Gastro Acid', 'Moonblast']});
const damp = {type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Damp'};
const world = () => scenario({me: [BOOM, ACID, mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']}), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast']})], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler'], events: [damp]});
const IDLE = [oppPass(0), oppPass(1)] as const;

describe('ability changers (M7c C7)', () => {
  it('cov:ability-change Gastro Acid on a Damp foe lets the partner Explosion go off', () => {
    const s = world();
    const held = resolvePair(ctxOf(s), joint(mv(0, 'Explosion', FOE0), pass(1)), IDLE);
    const acid = resolvePair(ctxOf(s), joint(mv(0, 'Explosion', FOE0), mv(1, 'Gastro Acid', FOE0)), IDLE);
    expect(held.koMe[0]).toBeLessThan(0.01);
    expect(acid.koMe[0]).toBeGreaterThan(0.3);
  });
  it('cov:ability-change every changer in the registry has a table row', () => {
    for (const id of COVERS['cov:ability-change']) expect(ABILITY_CHANGERS[id], id).toBeDefined();
  });
});

describe('contact ability swaps (M7c C7)', () => {
  const run = (foe: string, ability: string, move: string) => {
    const wet = mk('Bellibolt', 'Bold', [32, 0, 32, 0, 0, 0], {ability: 'Damp', moves: [move, 'Protect']});
    const s = scenario({me: [wet, BOOM, mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']}), mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Moonblast']})], opp: [foe, 'Rillaboom', 'Garchomp', 'Sneasler'], events: [{type: 'AbilityRevealed', side: 'opp', species: foe, ability}]});
    return resolvePair(ctxOf(s), joint(mv(0, move, FOE0), mv(1, 'Explosion', {kind: 'foe', slot: 1})), IDLE);
  };
  it('cov:ability-swap a contact hit on a Mummy holder takes away the attacker\'s Damp, so the partner Explosion goes off', () => {
    const contactHit = run('Cofagrigus', 'Mummy', 'Body Slam');
    const noContact = run('Cofagrigus', 'Mummy', 'Surf');
    expect(noContact.koMe[1]).toBeLessThan(0.01);
    expect(contactHit.koMe[1]).toBeGreaterThan(0.3);
  });
  it('cov:ability-swap Wandering Spirit swaps the two abilities, so Damp moves to the foe and still stops the Explosion', () => {
    expect(run('Runerigus', 'Wandering Spirit', 'Body Slam').koMe[1]).toBeLessThan(0.01);
  });
});
