import {describe, expect, it} from 'vitest';
import {observeAll} from '../../src/turn/track';
import {ev, mkSet, scenario} from '../turn/helpers';

// Synthetic event sequences (hand-written, not from a replay).
const BIRD = mkSet('Talonflame', 'Brave', [32, 32, 0, 0, 0, 0], {ability: 'Gale Wings', moves: ['Brave Bird', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Kowtow Cleave', 'Protect']});
const CLOUD = mkSet('Altaria', 'Modest', [32, 0, 0, 32, 0, 0], {ability: 'Cloud Nine', moves: ['Ice Beam', 'Protect']});

const fold = (me: typeof BIRD[], events: Record<string, unknown>[]) =>
  observeAll(scenario({me, opp: ['Dragapult', 'Kingambit', 'Garchomp', 'Gholdengo']}), events.map(e => ev(e)));
const move = (side: string, species: string, name: string, target?: string) => ({type: 'MoveUsed', side, species, move: name, ...(target ? {target} : {})});
const fieldOf = (me: typeof BIRD[], events: Record<string, unknown>[]) => fold(me, events).state.inference!.pending!.field;

describe('field effects in evidence', () => {
  const dark = move('opp', 'Dragapult', 'Shadow Ball', 'Kingambit');

  it('Cloud Nine removes the weather', () => {
    const rain = {type: 'FieldChanged', kind: 'weather', value: 'Rain'};
    expect(fieldOf([CLOUD, KING, CLOUD, KING], [rain, dark]).weather).toBeNull();
    expect(fieldOf([BIRD, KING, BIRD, KING], [rain, dark]).weather).toBe('Rain');
  });

  it('a Fairy Aura holder on the field sets the aura', () => {
    const shown = {type: 'AbilityRevealed', side: 'opp', species: 'Dragapult', ability: 'Fairy Aura'};
    expect(fieldOf([BIRD, KING, BIRD, KING], [shown, dark]).fairyAura).toBe(true);
    expect(fieldOf([BIRD, KING, BIRD, KING], [dark]).fairyAura).toBeFalsy();
  });

  it('Helping Hand boosts the ally that attacks, for that turn only', () => {
    const help = move('me', 'Talonflame', 'Helping Hand', 'Kingambit');
    const hit = move('me', 'Kingambit', 'Kowtow Cleave', 'Dragapult');
    expect(fieldOf([BIRD, KING, BIRD, KING], [help, hit]).sides?.me?.helpingHand).toBe(true);
    expect(fieldOf([BIRD, KING, BIRD, KING], [help, {type: 'TurnEnded'}, hit]).sides?.me?.helpingHand).toBeFalsy();
  });

  it('Gale Wings uses the HP at the start of the turn', () => {
    const out = fold([BIRD, KING, BIRD, KING], [
      move('me', 'Talonflame', 'Brave Bird', 'Dragapult'),
      {type: 'HpChanged', side: 'me', species: 'Talonflame', hpPct: 78, from: 'Recoil'},
      move('opp', 'Dragapult', 'Dragon Darts', 'Kingambit'),
    ]);
    expect(out.warnings.map(w => w.code)).not.toContain('InferenceContradiction');
  });

  it('a critical hit is compared with the crit rolls', () => {
    const codes = (crit?: boolean) => fold([KING, BIRD, KING, BIRD], [
      dark, {type: 'HpChanged', side: 'me', species: 'Kingambit', hpPct: 64, ...(crit ? {crit} : {})},
    ]).warnings.map(w => w.code);
    expect(codes()).toContain('InferenceContradiction');
    expect(codes(true)).not.toContain('InferenceContradiction');
  });
});
