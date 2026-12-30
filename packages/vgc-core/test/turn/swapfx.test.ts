import {describe, expect, it} from 'vitest';
import {resolvePair} from '../../src/turn/resolve';
import {FOE0, ctxOf, joint, mkSet, mv, oppPass, pass, scenario, sw} from './helpers';

/**
 * Court Change with Tailwind, Toxic Spikes taken off by a Poison type, and Trick with a Choice item (M7c C11).
 * Showdown `data/moves.ts` at the pinned ref: Court Change :3035 (`sideConditions` list names `tailwind`), Toxic Spikes :19756-19790
 * (`onSwitchIn`: a grounded Poison type removes them), Trick :19872.
 */
const INCI = mkSet('Incineroar', 'Adamant', [32, 32, 0, 0, 0, 0], {ability: 'Blaze', moves: ['Court Change', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0]);
const GLIM = mkSet('Glimmora', 'Modest', [0, 0, 0, 32, 0, 32]);
const CHOMP = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]);
const OPP = ['Garchomp', 'Clefable', 'Incineroar', 'Gholdengo'];
const none = [oppPass(0), oppPass(1)] as const;
const ev = (kind: string, value: boolean | number, side: 'me' | 'opp') => ({type: 'FieldChanged', kind, value, side});
const turns = (n: number) => Array.from({length: n}, () => ({type: 'TurnEnded'}));

describe('Court Change moves a Tailwind to the other side (M7c C11)', () => {
  const delta = (events: Record<string, unknown>[]) => {
    const s = scenario({me: [INCI, KING, GLIM, CHOMP], opp: OPP, events});
    return resolvePair(ctxOf(s), joint(mv(0, 'Court Change', FOE0), pass(1)), [...none]).fieldDelta.tailwind;
  };
  it('cov:court-change taking the foe\'s Tailwind helps me, giving mine away hurts me, and both or neither change nothing', () => {
    expect(delta([ev('tailwind', true, 'opp')])).toBeGreaterThan(0.2);
    expect(delta([ev('tailwind', true, 'me')])).toBeLessThan(-0.2);
    expect(delta([ev('tailwind', true, 'me'), ev('tailwind', true, 'opp')])).toBe(0);
    expect(delta([])).toBe(0);
  });
  it('cov:court-change a Tailwind with fewer turns left is worth less', () => {
    const full = delta([ev('tailwind', true, 'opp')]);
    const old = delta([ev('tailwind', true, 'opp'), ...turns(2)]);
    expect(old / full).toBeCloseTo(1 / 3, 6);
    expect(delta([ev('tailwind', true, 'opp'), ...turns(3)])).toBeCloseTo(0, 9);
  });
});

describe('a Poison type takes the Toxic Spikes off its side (M7c C11)', () => {
  const into = (to: number) => {
    const s = scenario({me: [INCI, KING, GLIM, CHOMP], opp: OPP, events: [ev('toxicspikes', 2, 'me')]});
    return resolvePair(ctxOf(s), joint(sw(0, to), pass(1)), [...none]).hazardValue ?? 0;
  };
  it('cov:toxic-spikes the grounded Poison type that enters is worth the later cost of the spikes; another grounded mon is not', () => {
    expect(into(2) - into(3)).toBeGreaterThan(3);
  });
});

describe('Trick moves the stat of a Choice item with it (M7c C11)', () => {
  const stages = (item: string) => {
    const user = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {item, moves: ['Trick', 'Close Combat']});
    const s = scenario({me: [user, KING, GLIM, CHOMP], opp: OPP, events: [{type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Leftovers'}]});
    return resolvePair(ctxOf(s), joint(mv(0, 'Trick', FOE0), pass(1)), [...none]).stages!;
  };
  it('cov:trick a Choice Scarf given away is +1 Speed for the target and -1 for the user; Band and Specs the same for Attack and Special Attack', () => {
    const scarf = stages('Choice Scarf');
    expect(scarf.opp[0].spe).toBeCloseTo(1, 6);
    expect(scarf.me[0].spe).toBeCloseTo(-1, 6);
    expect(stages('Choice Band').opp[0].atk).toBeCloseTo(1, 6);
    expect(stages('Choice Specs').opp[0].spa).toBeCloseTo(1, 6);
    expect(stages('Life Orb').opp[0].spe ?? 0).toBeCloseTo(0, 6);
  });
});
