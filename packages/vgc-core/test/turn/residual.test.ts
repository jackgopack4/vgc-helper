import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {TURN_CONFIG} from '../../src/turn/config';
import {valueOf} from '../../src/turn/value';
import {RECOIL, RESIDUAL} from '../../src/turn/residual';
import {FOE0, FOE1, SELF, ctxOf, joint, mkSet, mv, oppPass, pass, run, scenario, sw} from './helpers';

/**
 * Self effects of attacks, end-of-turn HP and switch-out effects (M7b A5). Titles carry `cov:` tags the registry points to.
 * Champions values: burn 1/16, poison 1/8, toxic stage/16, sand 1/16, Leftovers 1/16, Life Orb 1/10, recoil 33/100 of damage dealt.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], opts: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(species, nature, sp, opts);
const K = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']});
const G = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Protect']});
const OPP = ['Rillaboom', 'Incineroar', 'Garchomp', 'Sneasler'];
const GARCHOMP = {side: 'opp', species: 'Garchomp'};
const POOL = [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Protect']}), mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']}), mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Protect']}), G, K];
const mine = (lead: ReturnType<typeof mk>, events: Record<string, unknown>[] = []) =>
  scenario({me: [lead, ...POOL.filter(p => p.species !== lead.species).slice(0, 3)], opp: OPP, events});
const stay = (s: ReturnType<typeof mine>, move?: string, target = FOE0) =>
  resolvePair(ctxOf(s), joint(move ? mv(0, move, target) : pass(0), pass(1)), [oppPass(0), oppPass(1)]);
const val = (o: ReturnType<typeof stay>) => valueOf(o, TURN_CONFIG.value);
const status = (st: string | null, who: Record<string, string> = GARCHOMP) => ({type: 'StatusChanged', ...who, status: st});

describe('recoil, drain, Life Orb (M7b A5)', () => {
  it('cov:recoil Wave Crash costs the user 33/100 of the damage it deals', () => {
    const o = stay(mine(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash']})), 'Wave Crash');
    expect(o.dealt[0]).toBeGreaterThan(10);
    // Recoil is a share of the damage in HP points, so it follows the target-to-user max HP ratio.
    expect(o.taken[0] / (RECOIL.wavecrash * o.dealt[0])).toBeGreaterThan(0.8);
    expect(o.taken[0] / (RECOIL.wavecrash * o.dealt[0])).toBeLessThan(1.3);
  });

  it('cov:recoil Rock Head and Magic Guard take no recoil', () => {
    for (const ability of ['Rock Head', 'Magic Guard']) {
      const o = stay(mine(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {ability, moves: ['Wave Crash']})), 'Wave Crash');
      expect(o.taken[0]).toBeCloseTo(0, 9);
    }
  });

  it('cov:recoil recoil counts only the HP the target had left', () => {
    const s = mine(mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Wave Crash']}), [{type: 'HpChanged', side: 'opp', species: 'Rillaboom', hpPct: 5}]);
    const o = stay(s, 'Wave Crash');
    expect(o.taken[0]).toBeLessThanOrEqual(RECOIL.wavecrash * 5 * 1.3);
  });

  it('cov:drain Drain Punch heals the user by half the damage dealt', () => {
    const o = stay(mine(mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0], {moves: ['Drain Punch']})), 'Drain Punch');
    const ratio = o.eot!.me[0] / (0.5 * o.dealt[0]);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.3);
  });

  it('cov:life-orb Life Orb costs 10% of max HP when the move lands, and nothing with Magic Guard', () => {
    const base = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {item: 'Life Orb', moves: ['Iron Head']});
    expect(stay(mine(base), 'Iron Head').taken[0]).toBeCloseTo(10, 6); // Iron Head cannot miss
    const guard = {...base, ability: 'Magic Guard'};
    expect(stay(mine(guard), 'Iron Head').taken[0]).toBeCloseTo(0, 9);
    const noItem = {...base, item: undefined};
    expect(stay(mine(noItem), 'Iron Head').taken[0]).toBeCloseTo(0, 9);
  });
});

describe('self stage changes (M7b A5)', () => {
  const attacker = (moves: string[], ability = 'Pressure') => mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability, moves});
  it('cov:self-stage Draco Meteor lowers the user\'s Special Attack by 2 and the value drops', () => {
    const o = stay(mine(attacker(['Draco Meteor'])), 'Draco Meteor');
    expect(o.stages!.me[0].spa).toBeLessThan(-1);
    expect(o.stages!.me[0].spa).toBeGreaterThanOrEqual(-2);
    const calm = stay(mine(attacker(['Moonblast'])), 'Moonblast');
    expect(calm.stages!.me[0].spa ?? 0).toBe(0);
    const bare = {...o, stages: undefined};
    expect(val(bare) - val(o)).toBeCloseTo(-TURN_CONFIG.value.stage.spa * o.stages!.me[0].spa!, 6);
  });

  it('cov:self-stage Contrary turns the drop into a rise', () => {
    const o = stay(mine(attacker(['Draco Meteor'], 'Contrary')), 'Draco Meteor');
    expect(o.stages!.me[0].spa!).toBeGreaterThan(0);
  });

  it('cov:self-stage Close Combat lowers Defense and Special Defense by 1', () => {
    const o = stay(mine(mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat']})), 'Close Combat');
    expect(o.stages!.me[0].def!).toBeLessThan(0);
    expect(o.stages!.me[0].spd).toBe(o.stages!.me[0].def);
  });
});

describe('end of turn (M7b A5)', () => {
  const idle = (events: Record<string, unknown>[], lead = K) => stay(mine(lead, events));
  const me = (st: string) => ({type: 'StatusChanged', side: 'me', species: 'Kingambit', status: st});

  it('cov:chip burn takes 1/16, poison 1/8 and toxic stage/16 each turn', () => {
    expect(idle([me('brn')]).eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.burn, 6);
    expect(idle([me('psn')]).eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.poison, 6);
    expect(idle([me('tox')]).eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.toxicStep, 6);
    expect(idle([me('tox'), {type: 'TurnEnded'}, {type: 'TurnEnded'}]).eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.toxicStep * 3, 6);
  });

  it('cov:chip Leftovers heals 1/16 and the order of two stays follows it', () => {
    const l = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {item: 'Leftovers', moves: ['Protect']});
    const hurt = [{type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 60}];
    const withItem = idle(hurt, l), without = idle(hurt, K);
    expect(withItem.eot!.me[0]).toBeCloseTo(100 * RESIDUAL.leftovers, 6);
    expect(val(withItem)).toBeGreaterThan(val(without));
    // At full HP the heal is capped at what is missing.
    expect(idle([], l).eot!.me[0]).toBeCloseTo(0, 9);
  });

  it('cov:chip Sandstorm chips 1/16 unless the type or ability is immune', () => {
    const sand = {type: 'FieldChanged', kind: 'weather', value: 'Sand'};
    expect(idle([sand]).eot!.me[0]).toBeCloseTo(0, 9); // Kingambit is Steel
    expect(idle([sand], G).eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.sandstorm, 6);
    const guard = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Overcoat', moves: ['Protect']});
    expect(idle([sand], guard).eot!.me[0]).toBeCloseTo(0, 9);
  });

  it('cov:magic-guard Magic Guard takes no status chip', () => {
    const guard = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability: 'Magic Guard', moves: ['Protect']});
    expect(idle([me('psn')], guard).eot!.me[0]).toBeCloseTo(0, 9);
  });

  it('cov:poison-heal Poison Heal heals 1/8 when poisoned', () => {
    const ph = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability: 'Poison Heal', moves: ['Protect']});
    const hurt = {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 50};
    expect(idle([me('psn'), hurt], ph).eot!.me[0]).toBeCloseTo(100 * RESIDUAL.poison, 6);
  });

  it('cov:chip Leech Seed drains the seeded mon and heals a live foe slot by the same amount', () => {
    const o = idle([{type: 'VolatileChanged', ...{side: 'me', species: 'Kingambit'}, volatile: 'leechseed', value: true}]);
    expect(o.eot!.me[0]).toBeCloseTo(-100 * RESIDUAL.leechSeed, 6);
    expect(o.eot!.opp[0]).toBeCloseTo(100 * RESIDUAL.leechSeed, 6);
  });

  it('cov:perish-end a mon at Perish count 1 faints at turn end and the value shows it', () => {
    const base = idle([]);
    const o = idle([{type: 'VolatileChanged', side: 'me', species: 'Kingambit', volatile: 'perish', value: 1}]);
    expect(o.eot!.me[0]).toBeCloseTo(-100, 6);
    expect(o.koMe[0]).toBe(1);
    expect(val(o)).toBeLessThan(val(base));
  });

  it('cov:chip a mon that is KO\'d first takes no chip', () => {
    const o = idle([me('psn'), {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 5}]);
    expect(o.eot!.me[0]).toBeGreaterThanOrEqual(-5);
  });
});

describe('switch-out effects (M7b A5)', () => {
  const swap = (s: ReturnType<typeof scenario>) =>
    resolvePair(ctxOf(s), joint(sw(0, 2), pass(1)), [oppPass(0), oppPass(1)]);
  const lead = (ability: string) => mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0], {ability, moves: ['Protect']});
  const hurt = [{type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 40}];

  it('cov:regenerator Regenerator heals a third of max HP on switch-out', () => {
    expect(swap(mine(lead('Regenerator'), hurt)).eot!.me[0]).toBeCloseTo(100 * RESIDUAL.regenerator, 6);
    expect(swap(mine(lead('Pressure'), hurt)).eot!.me[0]).toBeCloseTo(0, 9);
  });

  it('cov:natural-cure Natural Cure removes the status on switch-out and the value rises by the cure weight', () => {
    const st = [{type: 'StatusChanged', side: 'me', species: 'Kingambit', status: 'slp'}];
    const cured = swap(mine(lead('Natural Cure'), st)), kept = swap(mine(lead('Pressure'), st));
    expect(cured.statusValue - kept.statusValue).toBeCloseTo(TURN_CONFIG.value.cure.slp, 6);
  });
});
