/** M8 S3b core fixes: Ally Switch positions (F2), Mega abilities (F4), refills in the level tracker (F1b). */
import {describe, expect, it} from 'vitest';
import {observeAll} from '../../src/turn/track';
import {ev, mkSet, run, scenario} from '../turn/helpers';
import {apply} from '../../src/state/reducer';
import {calcDamage, toFieldState, toMyCalcMon} from '../../src';

const SNEAS = mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Ally Switch', 'Close Combat', 'Protect']});
const KING = mkSet('Kingambit', 'Adamant', [32, 32, 0, 0, 0, 0], {moves: ['Sucker Punch', 'Protect']});
const ALLY = {type: 'MoveUsed', side: 'me', species: 'Sneasler', move: 'Ally Switch'};

describe('F2: Ally Switch swaps positions', () => {
  const world = () => scenario({me: [SNEAS, KING, SNEAS, KING], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']});
  const slots = (s: ReturnType<typeof world>) => [s.sides.me.actives, s.sides.me.team[0].slot, s.sides.me.team[1].slot];
  it('swaps the two slots and actives', () => {
    expect(slots(run(world(), ALLY))).toEqual([[1, 0], 1, 0]);
  });
  it('a failed use leaves the slots and ends the chain', () => {
    const s = run(world(), ALLY, {type: 'TurnEnded'}, {...ALLY, failed: true});
    expect(slots(s)).toEqual([[1, 0], 1, 0]);
    expect(s.sides.me.team[0].allySwitchStreak).toBe(0);
  });
  it('with no partner it warns and does not throw', () => {
    const s = run(world(), {type: 'Fainted', side: 'me', species: 'Kingambit'});
    const r = apply(s, ev(ALLY));
    expect(r.ok && r.warnings.map(w => w.code)).toContain('AllySwitchNoPartner');
    expect(r.ok && r.state.sides.me.team[0].slot).toBe(0);
  });
});

describe('F4: a Mega Evolved mon has its Mega ability', () => {
  const sheet = {species: 'Floette-Eternal', ability: 'Flower Veil', item: 'Floettite', nature: 'Modest', moves: ['Moonblast', 'Protect', 'Dazzling Gleam', 'Calm Mind']};
  const mega = [
    {type: 'FormeChanged', side: 'opp', species: 'Floette-Eternal', forme: 'Floette-Mega'},
    {type: 'AbilityRevealed', side: 'opp', species: 'Floette-Eternal', ability: 'Fairy Aura'},
  ];
  const world = () => scenario({me: [KING, SNEAS, KING, SNEAS], opp: ['Floette-Eternal', 'Rillaboom', 'Garchomp', 'Gholdengo'], events: [{type: 'OpponentSheetSeen', sheets: [sheet]}]});

  it('no AbilityMismatch, and damage that needs Fairy Aura is no contradiction', () => {
    const s = world();
    const before = observeAll(s, mega.map(e => ev(e)));
    expect(before.warnings.map(w => w.code)).not.toContain('AbilityMismatch');
    // The highest roll with Fairy Aura, from the strongest candidate: more than any roll without the aura can deal.
    const c = before.state.inference!.opp[0].candidates;
    const top = Math.max(...c.map(x => calcDamage(
      {species: 'Floette-Mega', nature: x.nature, statPoints: Object.fromEntries(['hp', 'atk', 'def', 'spa', 'spd', 'spe'].map((k, i) => [k, x.sp[i]])) as never, item: 'Floettite', ability: 'Fairy Aura'},
      'Moonblast', toMyCalcMon(before.state.sides.me.team[1]), toFieldState(before.state), {attackerSide: 'opp'},
    ).maxPct));
    const after = observeAll(before.state, [
      ev({type: 'MoveUsed', side: 'opp', species: 'Floette-Eternal', move: 'Moonblast', target: 'Sneasler'}),
      ev({type: 'HpChanged', side: 'me', species: 'Sneasler', hpPct: Math.floor(100 - top)}),
    ]);
    expect(after.error).toBeUndefined();
    expect(after.warnings.map(w => w.code)).not.toContain('InferenceContradiction');
  });
  it('a wrong ability on a mon that is not Mega still warns', () => {
    const r = apply(world(), ev({type: 'AbilityRevealed', side: 'opp', species: 'Floette-Eternal', ability: 'Fairy Aura'}));
    expect(r.ok && r.warnings.map(w => w.code)).toContain('AbilityMismatch');
  });
});

describe('F1b: a refill is not the fainted mon choice', () => {
  it('a KO before the mon acts and a refill before the turn ends record nothing for that slot', () => {
    const s = scenario({me: [KING, SNEAS, KING, SNEAS], opp: ['Incineroar', 'Rillaboom', 'Garchomp', 'Gholdengo']});
    const r = observeAll(s, [
      ev({type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Protect'}),
      ev({type: 'Fainted', side: 'opp', species: 'Incineroar'}),
      ev({type: 'SwitchedIn', side: 'opp', species: 'Garchomp', slot: 0}),
      ev({type: 'TurnEnded'}),
    ]);
    expect(r.error).toBeUndefined();
    expect(r.warnings.map(w => w.code)).not.toContain('ObservedActionUnmodeled');
    expect(r.state.levels!.history[0].unmodeled).toBe(0);
    for (const l of Object.values(r.state.levels!.history[0].likelihood)) expect(l).toBeCloseTo(1, 9);
  });
});
