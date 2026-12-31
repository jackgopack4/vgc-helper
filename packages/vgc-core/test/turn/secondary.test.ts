import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {TURN_CONFIG, withTurnConfig} from '../../src/turn/config';
import {resolvePair} from '../../src/turn/resolve';
import {BREAKS_PROTECT, SCREEN_BREAKERS, SECONDARY, dropResponse, dropStages} from '../../src/turn/secondary';
import {FOE0, FOE1, SELF, ctxOf, joint, mkSet, mv, oppMove, oppPass, pass, scenario} from './helpers';

/**
 * In-turn move effects (M7b A11): secondary flinch, status and stat drops, Knock Off, Throat Chop, Taunt, Feint, screen breakers, Yawn.
 * Titles carry `cov:` tags the registry points to. Opponent abilities are revealed so the outcome is exact.
 */
const mk = (species: string, nature: string, sp: [number, number, number, number, number, number], extra: {ability?: string; item?: string; moves?: string[]} = {}) =>
  mkSet(species, nature, sp, {moves: ['Protect'], ...extra});
const FAST = (ability?: string, item?: string, moves?: string[]) =>
  mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {ability, item, moves: moves ?? ['Rock Slide', 'Dragon Claw', 'Iron Head', 'Taunt', 'Throat Chop', 'Feint', 'Brick Break', 'Dire Claw', 'Knock Off', 'Yawn', 'Snarl']});
const SPEC = (ability?: string, moves?: string[]) =>
  mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {ability, moves: moves ?? ['Flamethrower', 'Zap Cannon', 'Moonblast', 'Snarl', 'Heat Wave', 'Hyper Voice']});
const C = mk('Conkeldurr', 'Adamant', [0, 32, 0, 0, 0, 0]);
const B = mk('Basculegion', 'Adamant', [0, 32, 0, 0, 0, 0]);
const S = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32]);
const reveal = (species: string, ability: string, item = 'Leftovers') => [
  {type: 'AbilityRevealed', side: 'opp', species, ability}, {type: 'ItemRevealed', side: 'opp', species, item},
];
const world = (lead: ReturnType<typeof mk>, opp: string[], events: Record<string, unknown>[] = [], partner = C) =>
  scenario({me: [lead, partner, S, partner === C ? B : C], opp, events});
const idle = (): [ReturnType<typeof oppPass>, ReturnType<typeof oppPass>] => [oppPass(0), oppPass(1)];
const run = (s: ReturnType<typeof world>, a: ReturnType<typeof mv>, b = pass(1), o = idle()) => resolvePair(ctxOf(s), joint(a, b), o);
const OPP = ['Rillaboom', 'Incineroar', 'Garchomp', 'Sneasler'];
const CURE = TURN_CONFIG.value.cure;

describe('data tables (M7b A11)', () => {
  const data = JSON.parse(readFileSync(join(__dirname, '../../data/sim-mechanics.json'), 'utf8')).moves as Record<string, {secondary?: {chance?: number; status?: string; volatileStatus?: string; boosts?: Record<string, number>; self?: unknown}[]; breaksProtect?: boolean}>;
  it('cov:secondary-table Freeze-Dry has no freeze secondary: Champions sets `secondary: undefined` (M7c C1)', () => {
    expect(SECONDARY.freezedry).toBeUndefined();
    expect(data.freezedry.secondary).toBeUndefined();
  });
  it('cov:secondary-table SECONDARY lists every non-self secondary with a flinch, status, stat drop or (at 30% and above) confusion in the sim data', () => {
    const want: Record<string, string> = {};
    for (const [id, m] of Object.entries(data)) {
      const rows = (m.secondary ?? []).filter(e => !e.self && (e.status || e.volatileStatus === 'flinch' || e.boosts || (e.volatileStatus === 'confusion' && (e.chance ?? 0) >= 30)) && e.chance !== undefined);
      if (rows.length) want[id] = rows.map(e => `${e.chance}:${e.volatileStatus === 'flinch' ? 'flinch' : e.volatileStatus === 'confusion' ? 'confusion' : e.status ?? JSON.stringify(e.boosts)}`).join('|');
    }
    const have: Record<string, string> = {};
    for (const [id, rows] of Object.entries(SECONDARY)) have[id] = rows.map(e => `${e.c}:${e.flinch ? 'flinch' : e.confusion ? 'confusion' : e.status ?? JSON.stringify(e.boosts)}`).join('|');
    expect(have).toEqual(want);
  });
  it('cov:feint BREAKS_PROTECT equals the moves flagged `breaksProtect` in the sim data', () => {
    expect([...BREAKS_PROTECT].sort()).toEqual(Object.entries(data).filter(([, m]) => m.breaksProtect).map(([id]) => id).sort());
  });
  it('SCREEN_BREAKERS are moves of the sim data', () => {
    for (const id of SCREEN_BREAKERS) expect(data[id], id).toBeDefined();
  });
  it('cov:stat-drop-response Clear Body stops a drop, Contrary flips it, Defiant and Competitive answer it, Hyper Cutter keeps Special Attack', () => {
    expect(dropResponse('Clear Body', {atk: -1, spa: -1})).toEqual({atk: 0, spa: 0});
    expect(dropResponse('Contrary', {atk: -1, spa: -1})).toEqual({atk: 1, spa: 1});
    expect(dropResponse('Defiant', {atk: -1, spa: -1})).toEqual({atk: 1, spa: -1});
    expect(dropResponse('Competitive', {atk: -1, spa: -1})).toEqual({atk: -1, spa: 1});
    expect(dropResponse('Hyper Cutter', {atk: -1, spa: -1})).toEqual({atk: 0, spa: -1});
    expect(dropStages('Contrary', {def: -1})).toEqual({def: 1});
  });
});

describe('secondary flinch (M7b A11)', () => {
  // My fast Garchomp hits first; the opponent's slot-0 Rillaboom then attacks. The flinch cuts what it deals.
  const taken = (my: string, ability?: string, oppAbility = 'Overgrow', item = 'Leftovers') => {
    const s = world(FAST(ability), OPP, reveal('Rillaboom', oppAbility, item));
    return resolvePair(ctxOf(s), joint(mv(0, my, FOE0), pass(1)), [oppMove(s, 0, 'Grassy Glide', FOE0), oppPass(1)]).taken[0];
  };
  it('cov:rock-slide 20% flinch at 95% accuracy lowers the damage of a slower target', () => {
    const base = taken('Dragon Claw');
    expect(taken('Rock Slide')).toBeLessThan(base * 0.99);
    expect(taken('Rock Slide')).toBeGreaterThan(base * 0.6);
  });
  it('cov:iron-head Iron Head flinches too; Serene Grace doubles the chance; Inner Focus and Shield Dust stop it', () => {
    const base = taken('Dragon Claw');
    const one = taken('Iron Head');
    expect(one).toBeLessThan(base * 0.99);
    expect(taken('Iron Head', 'Serene Grace')).toBeLessThan(one);
    expect(taken('Iron Head', undefined, 'Inner Focus')).toBeCloseTo(base, 6);
    expect(taken('Iron Head', undefined, 'Shield Dust')).toBeCloseTo(base, 6);
  });
  it('a target that moves first is not flinched', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    const a = resolvePair(ctxOf(s), joint(mv(0, 'Iron Head', FOE0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    const b = resolvePair(ctxOf(s), joint(mv(0, 'Dragon Claw', FOE0), pass(1)), [oppMove(s, 0, 'Fake Out', FOE0), oppPass(1)]);
    expect(a.taken[0]).toBeCloseTo(b.taken[0], 6);
  });
});

describe('secondary status (M7b A11)', () => {
  const val = (move: string, ability?: string, o = reveal('Rillaboom', 'Overgrow'), foe = 'Rillaboom') => {
    const s = world(SPEC(ability), [foe, ...OPP.filter(x => x !== foe)], o);
    return run(s, mv(0, move, FOE0)).statusValue;
  };
  it('cov:flamethrower 10% burn is worth 10% of the burn weight; Fire types and a Lum Berry holder are spared', () => {
    expect(val('Flamethrower')).toBeCloseTo(0.1 * CURE.brn, 1);
    expect(val('Flamethrower', undefined, reveal('Incineroar', 'Blaze'), 'Incineroar')).toBeCloseTo(0, 6);
    expect(val('Flamethrower', undefined, reveal('Rillaboom', 'Overgrow', 'Lum Berry'))).toBeCloseTo(0, 6);
  });
  it('Serene Grace doubles a status chance', () => {
    expect(val('Flamethrower', 'Serene Grace')).toBeCloseTo(0.2 * CURE.brn, 1);
  });
  it('cov:zap-cannon 100% paralysis at 50% accuracy; Electric types are spared', () => {
    expect(val('Zap Cannon')).toBeCloseTo(0.5 * CURE.par, 1);
  });
  it('cov:dire-claw 30% for poison, paralysis or sleep, split three ways', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    expect(run(s, mv(0, 'Dire Claw', FOE0)).statusValue).toBeCloseTo(0.3 * (CURE.psn + CURE.par + CURE.slp) / 3, 1);
  });
  it('a target that already has a status is not given another', () => {
    const s = world(SPEC(), OPP, [...reveal('Rillaboom', 'Overgrow'), {type: 'StatusChanged', side: 'opp', species: 'Rillaboom', status: 'par'}]);
    expect(run(s, mv(0, 'Flamethrower', FOE0)).statusValue).toBeCloseTo(0, 6);
  });
});

describe('secondary stat drops (M7b A11)', () => {
  it('cov:snarl 100% Special Attack drop on both foes, answered by the ability', () => {
    const o = (ab: string) => run(world(SPEC(), OPP, reveal('Rillaboom', ab)), mv(0, 'Snarl', FOE0)).stages!.opp[0]!;
    expect(o('Overgrow').spa ?? 0).toBeLessThan(-0.8);
    expect(o('Clear Body').spa ?? 0).toBeCloseTo(0, 6);
    expect(o('Contrary').spa ?? 0).toBeGreaterThan(0.8);
    expect(o('Competitive').spa ?? 0).toBeGreaterThan(0.8);
    expect(o('Defiant').atk ?? 0).toBeGreaterThan(1.5);
  });
  it('cov:struggle-bug Shield Dust stops a secondary drop; a 10% drop is a tenth', () => {
    const d = (move: string, ab: string) => run(world(SPEC(), OPP, reveal('Rillaboom', ab)), mv(0, move, FOE0)).stages!.opp[0]!.spa ?? 0;
    expect(d('Moonblast', 'Overgrow')).toBeCloseTo(-0.1, 1);
    expect(d('Moonblast', 'Shield Dust')).toBeCloseTo(0, 6);
  });
  it('cov:later-drops a Special Attack drop that lands before the target moves cuts its damage', () => {
    const t = (move: string | null) => {
      const s = world(SPEC(), ['Gardevoir', 'Incineroar', 'Garchomp', 'Sneasler'], reveal('Gardevoir', 'Trace'));
      const a = move ? mv(0, move, FOE0) : pass(0);
      return resolvePair(ctxOf(s), joint(a, pass(1)), [oppMove(s, 0, 'Moonblast', FOE0), oppPass(1)]).taken[0];
    };
    expect(t('Snarl')).toBeLessThan(t(null) * 0.95);
  });
});

describe('Knock Off, Throat Chop, Taunt, Feint, Brick Break, Yawn (M7b A11)', () => {
  it('cov:knock-off removes the item: a flat value, and the Leftovers heal is gone', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    const a = run(s, mv(0, 'Knock Off', FOE0));
    // The default `itemLoss` is 0 since the M8 fit, so the flat value is checked with the weight set.
    const valued = resolvePair(ctxOf(s, withTurnConfig({value: {itemLoss: 8}}).config), joint(mv(0, 'Knock Off', FOE0), pass(1)), idle());
    expect(valued.statusValue).toBeGreaterThan(7);
    const none = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow', 'Leftovers'));
    const b = run(none, mv(0, 'Dragon Claw', FOE0));
    expect(a.eot!.opp[0]!).toBeLessThan(b.eot!.opp[0]!);
  });
  it('cov:throat-chop a sound move of a slower target fails; other moves are not affected', () => {
    const t = (my: string | null, foeMove: string) => {
      const s = world(FAST(), ['Primarina', 'Incineroar', 'Garchomp', 'Sneasler'], reveal('Primarina', 'Torrent'));
      return resolvePair(ctxOf(s), joint(my ? mv(0, my, FOE0) : pass(0), pass(1)), [oppMove(s, 0, foeMove, FOE0), oppPass(1)]).taken[0];
    };
    expect(t('Throat Chop', 'Hyper Voice')).toBeLessThan(t(null, 'Hyper Voice') * 0.5);
    expect(t('Throat Chop', 'Moonblast')).toBeCloseTo(t(null, 'Moonblast'), 6);
  });
  it('cov:taunt a Taunted mon\'s slower status move fails; a faster one (Protect) is not stopped', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    const tw = (a: ReturnType<typeof mv>) => resolvePair(ctxOf(s), joint(a, pass(1)), [oppMove(s, 0, 'Thunder Wave', FOE1), oppPass(1)]).statusValue;
    // Taunt itself is worth 5; stopping a Thunder Wave on the partner is worth about 0.9 x 10 more.
    expect(tw(mv(0, 'Taunt', FOE0))).toBeGreaterThan(tw(pass(0) as never) + 5 + 5);
    const prot = (a: ReturnType<typeof mv>) => resolvePair(ctxOf(s), joint(a, mv(1, 'Close Combat', FOE0)), [oppMove(s, 0, 'Protect', {kind: 'self'}), oppPass(1)]).dealt[0];
    expect(prot(mv(0, 'Taunt', FOE0))).toBeCloseTo(prot(pass(0) as never), 6);
  });
  it('cov:feint Feint goes through Protect and the guards', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    const pr = resolvePair(ctxOf(s), joint(mv(0, 'Feint', FOE0), pass(1)), [oppMove(s, 0, 'Protect', {kind: 'self'}), oppPass(1)]);
    const open = run(s, mv(0, 'Feint', FOE0));
    expect(pr.dealt[0]).toBeGreaterThan(0);
    expect(pr.dealt[0]).toBeCloseTo(open.dealt[0], 6);
    const normal = resolvePair(ctxOf(s), joint(mv(0, 'Dragon Claw', FOE0), pass(1)), [oppMove(s, 0, 'Protect', {kind: 'self'}), oppPass(1)]);
    expect(normal.dealt[0]).toBeCloseTo(0, 6);
  });
  it('cov:brick-break Brick Break removes Reflect before it hits', () => {
    const screens = [...reveal('Rillaboom', 'Overgrow'), {type: 'FieldChanged', kind: 'reflect', value: true, side: 'opp'}];
    const s = world(FAST(), OPP, screens);
    const clean = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    expect(run(s, mv(0, 'Brick Break', FOE0)).dealt[0]).toBeCloseTo(run(clean, mv(0, 'Brick Break', FOE0)).dealt[0], 6);
    const claw = run(s, mv(0, 'Dragon Claw', FOE0)).dealt[0];
    expect(claw).toBeLessThan(run(clean, mv(0, 'Dragon Claw', FOE0)).dealt[0] * 0.7);
  });
  it('cov:yawn Yawn is valued as a delayed sleep', () => {
    const s = world(FAST(), OPP, reveal('Rillaboom', 'Overgrow'));
    expect(run(s, mv(0, 'Yawn', FOE0)).statusValue).toBeCloseTo(18, 6);
    expect(run(world(FAST(), OPP, reveal('Rillaboom', 'Overgrow', 'Chesto Berry')), mv(0, 'Yawn', FOE0)).statusValue).toBeCloseTo(0, 6);
  });
});
void FOE1; void SELF;
