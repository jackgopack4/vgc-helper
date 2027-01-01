/**
 * The opposing ability follows the forme (engine fixes step 1). A stone holder has its base ability while it only stands or
 * switches in, and its Mega forme's ability when it moves, whatever the team sheet lists.
 */
import {describe, expect, it} from 'vitest';
import {oppAbilities} from '../../src/turn/oppability';
import {resolvePair} from '../../src/turn/resolve';
import {ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, scenario, FOE0, FOE1} from './helpers';
import type {BattleState, OpponentSheet} from '../../src';

const FOE: Record<string, {item: string; ability: string; moves: string[]}> = {
  Raichu: {item: 'Raichunite Y', ability: 'Lightning Rod', moves: ['Zap Cannon', 'Protect']},
  Charizard: {item: 'Charizardite Y', ability: 'Blaze', moves: ['Heat Wave', 'Protect']},
  Salamence: {item: 'Salamencite', ability: 'Intimidate', moves: ['Protect']},
  Kingambit: {item: 'Leftovers', ability: 'Defiant', moves: ['Iron Head']},
  Rillaboom: {item: 'Miracle Seed', ability: 'Grassy Surge', moves: ['Grassy Glide', 'Protect']},
};
const GAMBIT = mkSet('Kingambit', 'Adamant', [0, 0, 0, 0, 0, 0], {moves: ['Focus Blast', 'Protect']});
const ELEC = mkSet('Kilowattrel', 'Timid', [0, 0, 0, 32, 0, 32], {moves: ['Thunderbolt', 'Hurricane', 'Protect', 'Tailwind']});
const MAMO = mkSet('Mamoswine', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Icicle Crash', 'Rock Slide', 'Protect', 'Bulldoze']});
const ZARD = mkSet('Charizard', 'Timid', [0, 0, 0, 32, 0, 32], {moves: ['Heat Wave', 'Protect']});
const CHOMP = mkSet('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Dragon Claw', 'Protect']});

type Mode = 'open' | 'closed';
function world(mode: Mode, opp: string[], me = [MAMO, CHOMP, ZARD, ELEC], events: Record<string, unknown>[] = []): BattleState {
  const sheets: OpponentSheet[] = opp.map(species => ({species, ...FOE[species]}));
  // Closed sheets: the Mega Stone is seen, which leaves only the candidates that hold it.
  const known = mode === 'open'
    ? [{type: 'OpponentSheetSeen', sheets}]
    : opp.filter(species => /ite( [XY])?$/.test(FOE[species].item))
      .map(species => ({type: 'ItemRevealed', side: 'opp', species, item: FOE[species].item}));
  return scenario({me, opp, events: [...known, ...events]});
}
const mega = (species: string) => [{type: 'MoveUsed', side: 'opp', species, move: 'Protect'}, {type: 'TurnEnded'}];
const taken = (s: BattleState, move: string) => resolvePair(ctxOf(s), joint(pass(0), pass(1)), [oppMove(s, 0, move, FOE0), oppPass(1)]).taken[0];

describe.each<Mode>(['open', 'closed'])('opposing abilities follow the forme, %s sheets', mode => {
  const opp = ['Raichu', 'Kingambit'];

  // Kingambit leads, takes no part and survives the hit, so the damage it takes is the damage times the accuracy.
  const zap = (st: BattleState) => {
    const ctx = ctxOf(st);
    const full = ctx.table.opp(0, 'Zap Cannon', 0, {targets: 1, hh: false}).meanPct;
    const out = resolvePair(ctx, joint(pass(0), pass(1)), [oppMove(st, 0, 'Zap Cannon', FOE0), oppPass(1)]);
    return {taken: out.taken[0], full};
  };

  it('Zap Cannon from a Raichu with Raichunite Y always lands, before and after the Mega Evolution', () => {
    for (const events of [[], mega('Raichu-Mega-Y')]) {
      const {taken, full} = zap(world(mode, opp, [GAMBIT, CHOMP, MAMO, ELEC], events));
      expect(full).toBeLessThan(100);
      expect(taken).toBeCloseTo(full, 6);
    }
  });

  it('my inaccurate move at it always lands when it moves', () => {
    // A weak 70% move into the slot Zap Cannon is not aimed at, so neither the HP left nor a knockout gets in the way.
    const weak = world(mode, opp, [GAMBIT, CHOMP, MAMO, ELEC]);
    const ctx = ctxOf(weak);
    const blast = joint(mv(0, 'Focus Blast', FOE0), pass(1));
    const moving = resolvePair(ctx, blast, [oppMove(weak, 0, 'Zap Cannon', FOE1), oppPass(1)]).dealt[0];
    const standing = resolvePair(ctx, blast, [oppPass(0), oppPass(1)]).dealt[0];
    expect(moving / standing).toBeCloseTo(1 / 0.7, 2);
  });

  it('Charizard with Charizardite Y brings sun', () => {
    const s = world(mode, ['Charizard', 'Kingambit'], [ZARD, CHOMP, MAMO, ELEC]);
    const ctx = ctxOf(s);
    const fire = joint(mv(0, 'Heat Wave', {kind: 'spreadFoes'}), pass(1));
    const sunny = resolvePair(ctx, fire, [oppMove(s, 0, 'Protect', {kind: 'self'}), oppPass(1)]).dealt[1];
    const dry = resolvePair(ctx, fire, [oppPass(0), oppPass(1)]).dealt[1];
    expect(sunny / dry).toBeCloseTo(1.5, 1);
  });

  it('a Salamence that switches in has Intimidate', () => {
    const s = world(mode, ['Kingambit', 'Rillaboom', 'Salamence']);
    const swing = joint(pass(0), mv(1, 'Dragon Claw', FOE0));
    const ctx = ctxOf(s);
    const with_ = resolvePair(ctx, swing, [oppPass(0), oppSwitch(s, 1, 2)]).dealt[0];
    const without = resolvePair(ctx, swing, [oppPass(0), oppPass(1)]).dealt[0];
    expect(with_ / without).toBeLessThan(0.75);
  });

  it('a Raichu-Mega-Y that is already out has No Guard and no other ability', () => {
    const after = world(mode, opp, undefined, mega('Raichu-Mega-Y'));
    const s = oppAbilities(after, 0);
    expect(s).toEqual({'No Guard': 1});
  });
});

describe('Lightning Rod is kept only against my Electric attacks', () => {
  const OPP = ['Raichu', 'Kingambit'];
  const sheets: OpponentSheet[] = OPP.map(species => ({species, ...FOE[species]}));
  const withSheets = (me: typeof MAMO[]) => scenario({me, opp: OPP, events: [{type: 'OpponentSheetSeen', sheets}]});

  it('it draws my Thunderbolt while it moves', () => {
    const s = withSheets([ELEC, CHOMP, MAMO, ZARD]);
    const out = resolvePair(ctxOf(s), joint(mv(0, 'Thunderbolt', {kind: 'foe', slot: 1}), pass(1)), [oppMove(s, 0, 'Protect', {kind: 'self'}), oppPass(1)]);
    expect(out.dealt[1]).toBe(0);
  });

  it('without an Electric attack on my side it has Mega Evolved', () => {
    const s = withSheets([MAMO, CHOMP, ZARD, ELEC]);
    expect(oppAbilities(s, 0, 1)['No Guard']).toBeCloseTo(1, 9);
    const t = withSheets([ELEC, CHOMP, MAMO, ZARD]);
    expect(oppAbilities(t, 0, 1)['Lightning Rod']).toBeCloseTo(1, 9);
    expect(oppAbilities(t, 0)['Lightning Rod']).toBeCloseTo(1, 9);
  });
});
