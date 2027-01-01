/**
 * A priority move that a level knows to be blocked is worth nothing to the opponent (engine fixes step 3): no damage, no KO
 * term and no flinch bonus, and the penalty stays.
 */
import {describe, expect, it} from 'vitest';
import {oppPolicy} from '../../src/turn/opponent';
import {mkSet, scenario} from './helpers';

const giraf = (ability: string) => mkSet('Farigiraf', 'Modest', [32, 0, 0, 32, 0, 0], {ability, moves: ['Protect', 'Psychic']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Iron Head', 'Protect']});
/** P that the opposing lead in slot 0 (Incineroar) uses Fake Out, at the intermediate level. */
const fakeOut = (ability: string): number => {
  const s = scenario({me: [giraf(ability), KING, KING, KING], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Sneasler']});
  return oppPolicy(s, 'intermediate').full.filter(e => e.joint.key.split('|')[0].startsWith('m:fakeout:')).reduce((a, e) => a + e.p, 0);
};

describe('Fake Out into a priority blocker', () => {
  it('cov:armor-tail intermediate gives it under 3% into Armor Tail', () => {
    expect(fakeOut('Armor Tail')).toBeLessThan(0.03);
  });

  it('its chance with no blocker is unchanged', () => {
    // The value of the source before this step.
    expect(fakeOut('Sap Sipper')).toBeCloseTo(0.16740700848303023, 9);
  });
});
