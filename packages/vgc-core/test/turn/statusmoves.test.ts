import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {TURN_CONFIG} from '../../src/turn/config';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario} from './helpers';
import type {TargetRef} from '../../src';

/** M7c C10: Toxic, Leech Seed and the stat-dropping status moves (Charm, Fake Tears, Scary Face). */
const user = (move: string, species = 'Clefable') => mkSet(species, 'Calm', [32, 0, 0, 0, 32, 0], {moves: [move, 'Protect']});
const PARTNER = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Protect']});
const world = (move: string, foe: string, events: Record<string, unknown>[] = [], opp = [foe, ...['Incineroar', 'Garchomp', 'Gholdengo', 'Rillaboom'].filter(x => x !== foe).slice(0, 3)]) =>
  scenario({me: [user(move), PARTNER, mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Protect']}), mkSet('Rillaboom', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']})], opp, events});
const val = (move: string, foe: string, events: Record<string, unknown>[] = [], target: TargetRef = FOE0) => {
  const s = world(move, foe, events);
  return resolvePair(ctxOf(s), joint(mv(0, move, target), pass(1)), [oppPass(0), oppPass(1)]);
};
const idle = (foe: string, events: Record<string, unknown>[] = []) => {
  const s = world('Toxic', foe, events);
  return resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppPass(0), oppPass(1)]);
};

describe('Toxic (M7c C10)', () => {
  it('cov:status-value Toxic is worth value.cure.tox on a healthy target', () => {
    const r = val('Toxic', 'Garchomp');
    expect(r.statusValue - idle('Garchomp').statusValue).toBeGreaterThan(TURN_CONFIG.value.cure.tox * 0.5);
  });
  it('cov:status-value Toxic does nothing to a Poison or Steel type, a mon with a status, or under Misty Terrain', () => {
    for (const foe of ['Gholdengo', 'Kingambit']) expect(val('Toxic', foe).statusValue).toBeCloseTo(idle(foe).statusValue, 9);
    const burnt = [{type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: 'brn'}];
    expect(val('Toxic', 'Garchomp', burnt).statusValue).toBeCloseTo(idle('Garchomp', burnt).statusValue, 9);
    const misty = [{type: 'FieldChanged', kind: 'terrain', value: 'misty'}];
    expect(val('Toxic', 'Garchomp', misty).statusValue).toBeCloseTo(idle('Garchomp', misty).statusValue, 9);
  });
});

describe('Leech Seed (M7c C10)', () => {
  it('cov:status-value Leech Seed is worth value.leechSeed on a non-Grass target, and nothing on a Grass type or a seeded mon', () => {
    const on = val('Leech Seed', 'Garchomp').statusValue - idle('Garchomp').statusValue;
    expect(on).toBeGreaterThan(TURN_CONFIG.value.leechSeed * 0.5);
    expect(val('Leech Seed', 'Rillaboom').statusValue).toBeCloseTo(idle('Rillaboom').statusValue, 9);
    const seeded = [{type: 'VolatileChanged', side: 'opp', species: 'Garchomp', volatile: 'leechseed', value: true}];
    expect(val('Leech Seed', 'Garchomp', seeded).statusValue).toBeCloseTo(idle('Garchomp', seeded).statusValue, 9);
  });
});

describe('stat-dropping status moves (M7c C10)', () => {
  const stage = (r: ReturnType<typeof val>, k: 'atk' | 'spd' | 'spe') => r.stages?.opp[0][k] ?? 0;
  it('cov:target-drop Charm, Fake Tears and Scary Face drop the target by two stages', () => {
    expect(stage(val('Charm', 'Garchomp'), 'atk')).toBeLessThan(-1);
    expect(stage(val('Fake Tears', 'Garchomp'), 'spd')).toBeLessThan(-1);
    expect(stage(val('Scary Face', 'Garchomp'), 'spe')).toBeLessThan(-1);
  });
  it('cov:target-drop Clear Body stops it and Contrary turns it into a boost', () => {
    const clear = (ab: string) => [{type: 'AbilityRevealed', side: 'opp', species: 'Garchomp', ability: ab}];
    expect(stage(val('Charm', 'Garchomp', clear('Clear Body')), 'atk')).toBeCloseTo(0, 9);
    expect(stage(val('Charm', 'Garchomp', clear('Contrary')), 'atk')).toBeGreaterThan(1);
  });
  it('cov:target-drop Cotton Spore drops both foes by two Speed stages, and a Grass type ignores it', () => {
    const spread: TargetRef = {kind: 'spreadFoes'};
    const r = val('Cotton Spore', 'Garchomp', [], spread);
    expect(stage(r, 'spe')).toBeLessThan(-1);
    expect(r.stages?.opp[1].spe ?? 0).toBeLessThan(-1);
    expect(stage(val('Cotton Spore', 'Rillaboom', [], spread), 'spe')).toBeCloseTo(0, 9);
  });
});
