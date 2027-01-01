/** Ally Switch has no target (engine fixes step 4): one action, no target in the label and no knockout range of zeros. */
import {describe, expect, it} from 'vitest';
import {legalActions} from '../../src/turn/actions';
import {advise} from '../../src';
import {mkSet, scenario} from './helpers';

const SNEAS = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Ally Switch', 'Close Combat', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const s = scenario({me: [SNEAS, KING, SNEAS, KING], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']});

// Two brought and Ally Switch alone in one set, so it is certainly in the list of choices.
const ONLY = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Ally Switch']});
const narrow = scenario({me: [ONLY, KING], bring: [0, 1], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']});

describe('Ally Switch has no target', () => {
  it('is one legal action', () => {
    const swaps = legalActions(s, 0).filter(a => a.kind === 'move' && a.move === 'Ally Switch');
    expect(swaps).toHaveLength(1);
    expect(swaps[0]).toMatchObject({target: {kind: 'self'}});
  });

  it('shows no target, damage or knockout range', () => {
    const parts = advise(narrow).top.flatMap(r => r.parts).filter(p => p.label.startsWith('Ally Switch'));
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) {
      expect(p.target).toBeFalsy();
      expect(p.dmgPct).toBeUndefined();
      expect(p.koPct).toBeUndefined();
    }
  });
});
