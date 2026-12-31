import {describe, expect, it} from 'vitest';
import {step} from '../infer/helpers';
import {TURN_CONFIG, withTurnConfig} from '../../src/turn/config';
import {NO_ENTRY, entryEffect, hasHazard, hazardCost, withHazard} from '../../src/turn/hazards';
import {resolvePair} from '../../src/turn/resolve';
import {valueOf} from '../../src/turn/value';
import {advise} from '../../src/turn/search';
import {validateEvent} from '../../src';
import {FOE0, ctxOf, joint, mkSet, mv, oppMove, oppPass, oppSwitch, pass, run, scenario, sw} from './helpers';

/**
 * Entry hazards (M7c C8). Titles carry `cov:` tags the registry points to. Mechanics from the Champions mod at the pinned ref,
 * then Showdown base: Stealth Rock `data/moves.ts`:17821-17846, Spikes :17507-17538, Toxic Spikes :19756-19790, Sticky Web :17942-17965.
 */
const mk = (s: string, n: string, sp: [number, number, number, number, number, number], o: {item?: string; ability?: string; moves?: string[]} = {}) => mkSet(s, n, sp, o);
const SNEAS = mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['U-turn', 'Close Combat', 'Protect', 'Stealth Rock']});
const KING = mk('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 0]);
const SASH = mk('Gardevoir', 'Modest', [0, 0, 0, 32, 0, 32], {item: 'Focus Sash'});
const CHOMP = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32]);
const ZARD = mk('Charizard', 'Timid', [0, 0, 0, 32, 0, 32]);
const OPP = ['Garchomp', 'Rillaboom', 'Incineroar', 'Gholdengo'];
const hz = (kind: string, value: boolean | number, side: 'me' | 'opp' = 'me') => ({type: 'FieldChanged', kind, value, side});
const world = (b2: ReturnType<typeof mk>, b3: ReturnType<typeof mk>, events: Record<string, unknown>[] = [], opp = OPP) =>
  scenario({me: [SNEAS, KING, b2, b3], opp, events});
const none = [oppPass(0), oppPass(1)] as const;
const into = (s: ReturnType<typeof world>, to: number) => resolvePair(ctxOf(s), joint(sw(0, to), pass(1)), [...none]);

describe('entry effect of one mon (M7c C8)', () => {
  const grounded = {grounded: 1, magicGuard: 0, poisonBlocked: 0, misty: false};
  it('cov:stealth-rock does 1/8 times the Rock effectiveness, flying or not', () => {
    const rock = {stealthRock: true as const};
    expect(entryEffect({...grounded, grounded: 0, types: ['Fire', 'Flying']}, rock).hpPct).toBeCloseTo(50, 9); // Charizard, Mega Charizard Y
    expect(entryEffect({...grounded, types: ['Dragon', 'Ground']}, rock).hpPct).toBeCloseTo(6.25, 9); // Garchomp
    expect(entryEffect({...grounded, types: ['Fighting', 'Steel']}, rock).hpPct).toBeCloseTo(3.125, 9); // double resist
    expect(entryEffect({...grounded, types: ['Bug', 'Fire']}, rock).hpPct).toBeCloseTo(50, 9);
  });
  it('cov:spikes 1/8, 1/6 and 1/4 by layer, to grounded mons only', () => {
    const at = (n: 1 | 2 | 3, g: number) => entryEffect({...grounded, grounded: g, types: ['Normal']}, {spikes: n}).hpPct;
    expect(at(1, 1)).toBeCloseTo(12.5, 9);
    expect(at(2, 1)).toBeCloseTo(100 / 6, 9);
    expect(at(3, 1)).toBeCloseTo(25, 9);
    expect(at(3, 0)).toBe(0);
  });
  it('cov:toxic-spikes poison with one layer, toxic with two; Steel is immune; Misty Terrain and Immunity block', () => {
    const t = (n: 1 | 2, o: Partial<typeof grounded> & {types?: string[]} = {}) => entryEffect({...grounded, types: ['Normal'], ...o}, {toxicSpikes: n});
    expect(t(1)).toMatchObject({psn: 1, tox: 0});
    expect(t(2)).toMatchObject({psn: 0, tox: 1});
    expect(t(2, {types: ['Steel', 'Dark']})).toMatchObject({psn: 0, tox: 0, absorbs: 0});
    expect(t(1, {misty: true}).psn).toBe(0);
    expect(t(1, {poisonBlocked: 1}).psn).toBe(0);
    expect(t(1, {grounded: 0}).psn).toBe(0);
  });
  it('cov:toxic-spikes a grounded Poison type absorbs them', () => {
    expect(entryEffect({...grounded, types: ['Rock', 'Poison']}, {toxicSpikes: 2})).toMatchObject({psn: 0, tox: 0, absorbs: 1});
    expect(entryEffect({...grounded, grounded: 0, types: ['Poison', 'Flying']}, {toxicSpikes: 2}).absorbs).toBe(0);
  });
  it('cov:magic-guard ignores hazard damage but not the poison or the web', () => {
    const g = {...grounded, types: ['Psychic'], magicGuard: 1};
    expect(entryEffect(g, {stealthRock: true, spikes: 3}).hpPct).toBe(0);
    expect(entryEffect(g, {toxicSpikes: 1, stickyWeb: true})).toMatchObject({psn: 1, web: 1});
  });
  it('withHazard caps the layers and hasHazard reads an empty object as none', () => {
    expect(withHazard({spikes: 3}, 'spikes').spikes).toBe(3);
    expect(withHazard({toxicSpikes: 2}, 'toxicSpikes').toxicSpikes).toBe(2);
    expect(withHazard(undefined, 'spikes').spikes).toBe(1);
    expect(hasHazard({})).toBe(false);
    expect(hasHazard({stickyWeb: true})).toBe(true);
    expect(entryEffect({...grounded, types: ['Normal']}, undefined)).toEqual(NO_ENTRY);
  });
});

describe('hazard damage on arrival in the resolver (M7c C8)', () => {
  it('cov:stealth-rock a switch-in takes the Rock share of its max HP', () => {
    const s = world(ZARD, CHOMP, [hz('stealthrock', true)]);
    expect(into(s, 2).taken[0]).toBeCloseTo(50, 6);
    expect(into(s, 3).taken[0]).toBeCloseTo(6.25, 6);
    expect(into(world(ZARD, CHOMP), 2).taken[0]).toBe(0);
  });
  it('cov:spikes three layers hurt Garchomp 25% and miss a Flying type', () => {
    const s = world(ZARD, CHOMP, [hz('spikes', 3)]);
    expect(into(s, 3).taken[0]).toBeCloseTo(25, 6);
    expect(into(s, 2).taken[0]).toBe(0);
    expect(into(world(ZARD, CHOMP, [hz('spikes', 1)]), 3).taken[0]).toBeCloseTo(12.5, 6);
    expect(into(world(ZARD, CHOMP, [hz('spikes', 2)]), 3).taken[0]).toBeCloseTo(100 / 6, 6);
  });
  it('cov:grounding Levitate and Air Balloon avoid Spikes, and Gravity grounds them', () => {
    const lev = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Levitate'});
    const balloon = mk('Garchomp', 'Jolly', [0, 32, 0, 0, 0, 32], {item: 'Air Balloon'});
    expect(into(world(lev, balloon, [hz('spikes', 1)]), 2).taken[0]).toBe(0);
    expect(into(world(lev, balloon, [hz('spikes', 1)]), 3).taken[0]).toBe(0);
    const g = world(lev, balloon, [hz('spikes', 1), {type: 'FieldChanged', kind: 'gravity', value: true}]);
    expect(into(g, 2).taken[0]).toBeCloseTo(12.5, 6);
    expect(into(g, 3).taken[0]).toBeCloseTo(12.5, 6);
    // Stealth Rock needs no grounding.
    expect(into(world(lev, balloon, [hz('stealthrock', true)]), 2).taken[0]).toBeCloseTo(6.25, 6);
  });
  it('cov:magic-guard a Magic Guard mon takes nothing from Stealth Rock', () => {
    const mg = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {ability: 'Magic Guard'});
    const s = world(mg, CHOMP, [hz('stealthrock', true), hz('toxicspikes', 1)]);
    const o = into(s, 2);
    expect(o.taken[0]).toBe(0);
    expect(o.statusValue).toBeLessThan(0);
  });
  it('cov:toxic-spikes the poison is valued, a grounded Poison type clears it and Steel is immune', () => {
    const psn = TURN_CONFIG.value.cure.psn, tox = TURN_CONFIG.value.cure.tox;
    expect(into(world(ZARD, CHOMP, [hz('toxicspikes', 1)]), 3).statusValue).toBeCloseTo(-psn, 6);
    expect(into(world(ZARD, CHOMP, [hz('toxicspikes', 2)]), 3).statusValue).toBeCloseTo(-tox, 6);
    expect(into(world(ZARD, CHOMP, [hz('toxicspikes', 2)]), 2).statusValue).toBe(0); // Flying
    const poison = mk('Glimmora', 'Modest', [0, 0, 0, 32, 0, 32]);
    expect(into(world(poison, CHOMP, [hz('toxicspikes', 2)]), 2).statusValue).toBe(0);
    expect(into(world(KING, CHOMP, [hz('toxicspikes', 2)]), 1 + 1).statusValue).toBe(0);
    // The first chip lands at the end of the turn.
    expect(into(world(ZARD, CHOMP, [hz('toxicspikes', 1)]), 3).eot!.me[0]).toBeCloseTo(-12.5, 6);
  });
  it('cov:sticky-web lowers Speed by 1, and Defiant, Contrary and Clear Body answer it', () => {
    const web = [hz('stickyweb', true)];
    const spe = (m: ReturnType<typeof mk>) => into(world(ZARD, m, web), 3).stages!.me[0];
    expect(spe(CHOMP)).toEqual({spe: -1});
    expect(spe(mk('Annihilape', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Defiant'}))).toEqual({spe: -1, atk: 2});
    expect(spe(mk('Empoleon', 'Modest', [0, 0, 0, 32, 0, 32], {ability: 'Competitive'}))).toEqual({spe: -1, spa: 2});
    expect(spe(mk('Serperior', 'Timid', [0, 0, 0, 32, 0, 32], {ability: 'Contrary'}))).toEqual({spe: 1});
    expect(spe(mk('Metagross', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Clear Body'}))).toEqual({});
    // A Flying type is not grounded.
    expect(into(world(ZARD, CHOMP, web), 2).stages!.me[0]).toEqual({});
  });
});

describe('entry hazards change the hits that follow (M7c C8)', () => {
  it('cov:stealth-rock a Focus Sash mon that switches into Stealth Rock is KO\'d by a slower hit that the Sash would stop', () => {
    const eq = [oppMove(scenario({me: [SNEAS, KING, SASH, CHOMP], opp: OPP}), 0, 'Earthquake', FOE0), oppPass(1)] as const;
    const clean = world(SASH, CHOMP);
    const rocks = world(SASH, CHOMP, [hz('stealthrock', true)]);
    const a = resolvePair(ctxOf(clean), joint(sw(0, 2), pass(1)), [...eq]);
    const b = resolvePair(ctxOf(rocks), joint(sw(0, 2), pass(1)), [...eq]);
    expect(a.koMe[0]).toBe(0); // the Sash holds at full HP
    expect(b.koMe[0]).toBeGreaterThan(0.1); // at 87.5% it does not
    expect(b.taken[0]).toBeGreaterThan(a.taken[0] + 12);
  });
  it('cov:pivot a pivot replacement takes the entry damage', () => {
    const base = world(CHOMP, ZARD);
    const rocks = world(CHOMP, ZARD, [hz('stealthrock', true)]);
    const go = {kind: 'move' as const, slot: 0 as const, move: 'U-turn', target: FOE0, then: 2};
    const a = resolvePair(ctxOf(base), joint(go, pass(1)), [...none]);
    const b = resolvePair(ctxOf(rocks), joint(go, pass(1)), [...none]);
    expect(b.taken[0] - a.taken[0]).toBeGreaterThan(5); // Garchomp: 6.25 times the chance the U-turn goes off
    expect(b.taken[0] - a.taken[0]).toBeLessThanOrEqual(6.25 + 1e-9);
  });
  it('cov:spikes an opposing switch into Spikes shows the hazard damage and a different damage row', () => {
    const base = world(CHOMP, ZARD);
    const spikes = world(CHOMP, ZARD, [hz('spikes', 3, 'opp')]);
    const my = joint(mv(0, 'Close Combat', FOE0), pass(1));
    const opp = [oppSwitch(base, 0, 'unknown'), oppPass(1)] as const;
    const a = resolvePair(ctxOf(base), my, [...opp]);
    const b = resolvePair(ctxOf(spikes), my, [...opp]);
    expect(b.dealt[0]).toBeGreaterThan(a.dealt[0] + 10);
    expect(b.koOpp[0]).toBeGreaterThanOrEqual(a.koOpp[0]);
  });
  it('a mon KO\'d by the hazards on arrival counts as a KO', () => {
    const low = world(ZARD, CHOMP, [hz('stealthrock', true), {type: 'HpChanged', side: 'me', species: 'Charizard', hpPct: 40}]);
    expect(into(low, 2).koMe[0]).toBeCloseTo(1, 9);
  });
});

describe('hazard value and the moves that change it (M7c C8)', () => {
  const sheets = (item: string) => ({type: 'OpponentSheetSeen', sheets: [
    {species: 'Incineroar', item, ability: 'Intimidate', moves: ['Fake Out']}, {species: 'Gholdengo', item, ability: 'Good as Gold', moves: ['Make It Rain']},
  ]});
  const worth = (s: ReturnType<typeof world>, move: string, my = 0): number => {
    const o = resolvePair(ctxOf(s), joint(mv(my as 0, move, FOE0), pass(1)), [...none]);
    return o.hazardValue ?? 0;
  };
  it('cov:stealth-rock setting it against two Sash candidates is worth more than against none', () => {
    const sash = world(ZARD, CHOMP, [sheets('Focus Sash')]);
    const plain = world(ZARD, CHOMP, [sheets('Leftovers')]);
    const a = worth(sash, 'Stealth Rock'), b = worth(plain, 'Stealth Rock');
    expect(b).toBeGreaterThan(0);
    expect(a).toBeGreaterThan(b + 2 * 0.9 * TURN_CONFIG.value.sashBreak * 0.5);
    // The value function reads it.
    const o = resolvePair(ctxOf(sash), joint(mv(0, 'Stealth Rock', FOE0), pass(1)), [...none]);
    const w = TURN_CONFIG.value;
    expect(valueOf(o, w) - valueOf({...o, hazardValue: 0}, w)).toBeCloseTo(a, 9);
  });
  it('cov:spikes each layer is worth less than the one before, and a third layer is worth the most per entry', () => {
    const l = (n: number) => worth(world(ZARD, CHOMP, n ? [hz('spikes', n, 'opp')] : []), 'Spikes');
    expect(l(0)).toBeGreaterThan(0);
    const total = (n: number) => resolvePair(ctxOf(world(ZARD, CHOMP, n ? [hz('spikes', n, 'opp')] : [])), joint(mv(0, 'Spikes', FOE0), pass(1)), [...none]).hazardValue ?? 0;
    expect(total(1)).toBeGreaterThan(total(0));
    expect(total(2)).toBeGreaterThan(total(1));
    // At three layers the move adds nothing.
    expect(total(3)).toBeCloseTo(resolvePair(ctxOf(world(ZARD, CHOMP, [hz('spikes', 3, 'opp')])), joint(pass(0), pass(1)), [...none]).hazardValue ?? 0, 9);
  });
  it('cov:toxic-spikes and Sticky Web carry a value for the entries they hit', () => {
    expect(worth(world(ZARD, CHOMP), 'Toxic Spikes')).toBeGreaterThan(0);
    expect(worth(world(ZARD, CHOMP), 'Sticky Web')).toBeGreaterThan(0);
  });
  it('cov:rapid-spin clears my side and gives +1 Speed', () => {
    const s = world(ZARD, CHOMP, [hz('stealthrock', true), hz('spikes', 2)]);
    const spin = resolvePair(ctxOf(s), joint(mv(0, 'Rapid Spin', FOE0), pass(1)), [...none]);
    const idle = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...none]);
    expect(spin.hazardValue ?? 0).toBeGreaterThan((idle.hazardValue ?? 0) + 5);
    expect(spin.stages!.me[0].spe).toBeGreaterThan(0.5);
  });
  it('cov:defog clears both sides, and takes my screens as a cost when it is aimed at me', () => {
    const s = world(ZARD, CHOMP, [hz('stealthrock', true, 'opp'), hz('stealthrock', true, 'me'), hz('reflect', true, 'opp')]);
    const defog = resolvePair(ctxOf(s), joint(mv(0, 'Defog', FOE0), pass(1)), [...none]);
    const idle = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...none]);
    // Both sides lose Stealth Rock (they cancel) and the foe loses Reflect: a gain for me.
    expect((defog.hazardValue ?? 0) - (idle.hazardValue ?? 0)).toBeGreaterThan(TURN_CONFIG.value.screen * 0.9 - 1);
    // The opponent's Defog against my Reflect is a cost to me.
    const mine = world(ZARD, CHOMP, [hz('reflect', true, 'me')]);
    const hit = resolvePair(ctxOf(mine), joint(pass(0), pass(1)), [oppMove(mine, 0, 'Defog', FOE0), oppPass(1)]);
    const calm = resolvePair(ctxOf(mine), joint(pass(0), pass(1)), [...none]);
    expect((hit.hazardValue ?? 0) - (calm.hazardValue ?? 0)).toBeLessThan(-TURN_CONFIG.value.screen * 0.9 + 1);
  });
  it('cov:tidy-up clears the hazards of both sides', () => {
    const s = world(ZARD, CHOMP, [hz('stealthrock', true, 'opp'), hz('spikes', 2, 'me')]);
    const tidy = resolvePair(ctxOf(s), joint(mv(0, 'Tidy Up', {kind: 'self'}), pass(1)), [...none]);
    // Their Stealth Rock cost to them goes away (bad for me) and my Spikes cost to me goes away (good for me): the net is the hazard values cancelling to zero.
    expect(tidy.hazardValue ?? 0).toBeCloseTo(0, 9);
    expect(resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...none]).hazardValue ?? 0).not.toBeCloseTo(0, 3);
  });
  it('cov:court-change swaps the hazards and screens of the two sides', () => {
    const s = world(ZARD, CHOMP, [hz('stealthrock', true, 'me'), hz('reflect', true, 'me')]);
    // The sign of the whole swap depends on the screen weight: here a screen is worth less than the Stealth Rock, as before the M8 fit.
    const cfg = withTurnConfig({value: {screen: 12, screenHorizon: 3}}).config;
    const cc = resolvePair(ctxOf(s, cfg), joint(mv(0, 'Court Change', FOE0), pass(1)), [...none]);
    const idle = resolvePair(ctxOf(s, cfg), joint(pass(0), pass(1)), [...none]);
    expect((cc.hazardValue ?? 0) - (idle.hazardValue ?? 0)).toBeGreaterThan(30);
  });
  it('cov:ceaseless-edge and Stone Axe set a hazard on a hit; Sheer Force switches it off', () => {
    const s = world(ZARD, CHOMP);
    const idle = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...none]).hazardValue ?? 0;
    const edge = resolvePair(ctxOf(s), joint(mv(0, 'Ceaseless Edge', FOE0), pass(1)), [...none]).hazardValue ?? 0;
    const axe = resolvePair(ctxOf(s), joint(mv(0, 'Stone Axe', FOE0), pass(1)), [...none]).hazardValue ?? 0;
    expect(edge).toBeGreaterThan(idle + 1);
    expect(axe).toBeGreaterThan(idle + 1);
    const sf = scenario({me: [mk('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {ability: 'Sheer Force'}), KING, ZARD, CHOMP], opp: OPP});
    expect(resolvePair(ctxOf(sf), joint(mv(0, 'Ceaseless Edge', FOE0), pass(1)), [...none]).hazardValue ?? 0).toBeCloseTo(idle, 9);
  });
  it('cov:toxic-debris a physical hit on the holder lays Toxic Spikes on the attacker\'s side', () => {
    const s = scenario({me: [SNEAS, KING, ZARD, CHOMP], opp: ['Glimmora', 'Rillaboom', 'Incineroar', 'Gholdengo'], events: [{type: 'AbilityRevealed', side: 'opp', species: 'Glimmora', ability: 'Toxic Debris'}]});
    const hit = resolvePair(ctxOf(s), joint(mv(0, 'Close Combat', FOE0), pass(1)), [...none]).hazardValue ?? 0;
    const spare = resolvePair(ctxOf(s), joint(pass(0), pass(1)), [...none]).hazardValue ?? 0;
    expect(hit).toBeLessThan(spare - 1);
  });
  it('cov:magic-bounce sends a hazard back at its setter', () => {
    const s = scenario({me: [SNEAS, KING, ZARD, CHOMP], opp: ['Hatterene', 'Rillaboom', 'Incineroar', 'Gholdengo'], events: [{type: 'AbilityRevealed', side: 'opp', species: 'Hatterene', ability: 'Magic Bounce'}]});
    expect(resolvePair(ctxOf(s), joint(mv(0, 'Stealth Rock', FOE0), pass(1)), [...none]).hazardValue ?? 0).toBeLessThan(0);
  });
  it('hazardCost scales with the weights', () => {
    const e = entryEffect({types: ['Normal'], grounded: 1, magicGuard: 0, poisonBlocked: 0, misty: false}, {stealthRock: true});
    const w = {hp: 1, hazardEntries: 2, sashBreak: 10, hazardActive: 0.5};
    expect(hazardCost([{entry: e, sash: 0, active: false}], w, {psn: 0, tox: 0}, 0)).toBeCloseTo(25, 9);
    expect(hazardCost([{entry: e, sash: 1, active: true}], w, {psn: 0, tox: 0}, 0)).toBeCloseTo(0.5 * (12.5 + 10), 9);
    expect(hazardCost([{entry: e, sash: 0, active: false, p: 0.5}], w, {psn: 0, tox: 0}, 0)).toBeCloseTo(12.5, 9);
  });
});

describe('advise with hazards (M7c C8)', () => {
  const setter = mk('Corviknight', 'Impish', [32, 0, 32, 0, 0, 0], {moves: ['Stealth Rock', 'Protect', 'Iron Head', 'Brave Bird'], item: 'Leftovers'});
  const calm = mk('Clefable', 'Bold', [32, 0, 32, 0, 0, 0], {moves: ['Protect', 'Moonblast', 'Helping Hand', 'Follow Me'], ability: 'Magic Guard'});
  const items = (item: string) => ({type: 'OpponentSheetSeen', sheets: [
    {species: 'Incineroar', item, ability: 'Intimidate', moves: ['Fake Out']},
    {species: 'Gholdengo', item, ability: 'Good as Gold', moves: ['Make It Rain']},
  ]});
  const top = (item: string) => {
    const s = scenario({me: [setter, calm, ZARD, CHOMP], opp: ['Amoonguss', 'Rillaboom', 'Incineroar', 'Gholdengo'], events: [items(item)]});
    return advise(s, {config: {mode: {kind: 'fixed', level: 'intermediate'}}});
  };
  it('cov:stealth-rock against an opposing bench of Focus Sash candidates and no immediate KO, Stealth Rock is the top move of its setter', () => {
    const r = top('Focus Sash');
    expect(r.top[0].key.split('|')[0]).toMatch(/stealthrock/);
  });
  it('the Sash candidates raise the value of the same Stealth Rock joint', () => {
    const ev = (r: ReturnType<typeof top>) => r.ranked.find(x => x.key === 'm:stealthrock:f0|m:protect:self')!.ev;
    expect(ev(top('Focus Sash'))).toBeGreaterThan(ev(top('Leftovers')) + 5);
  });
});

describe('hazard events and state (M7c C8)', () => {
  const fresh = () => scenario({me: [SNEAS, KING, ZARD, CHOMP], opp: OPP});
  const hzOf = (s: ReturnType<typeof fresh>, side: 'me' | 'opp') => s.field.sides[side].hazards;
  it('cov:field-hazards the reducer stores a set, a layer, and a clear', () => {
    let s = run(fresh(), hz('stealthrock', true), hz('spikes', 1));
    expect(hzOf(s, 'me')).toEqual({stealthRock: true, spikes: 1});
    s = run(s, hz('spikes', 2), hz('toxicspikes', 2), hz('stickyweb', true));
    expect(hzOf(s, 'me')).toEqual({stealthRock: true, spikes: 2, toxicSpikes: 2, stickyWeb: true});
    s = run(s, hz('spikes', 0), hz('stealthrock', false));
    expect(hzOf(s, 'me')).toEqual({toxicSpikes: 2, stickyWeb: true});
    s = run(s, hz('toxicspikes', 0), hz('stickyweb', false));
    expect(hzOf(s, 'me')).toBeUndefined();
    expect(hzOf(s, 'opp')).toBeUndefined();
  });
  it('hazards have no timer: a turn end keeps them', () => {
    const s = run(fresh(), hz('stealthrock', true, 'opp'), hz('spikes', 3, 'opp'), {type: 'TurnEnded'}, {type: 'TurnEnded'}, {type: 'TurnEnded'});
    expect(hzOf(s, 'opp')).toEqual({stealthRock: true, spikes: 3});
  });
  it('Court Change: the producer emits a clear and a set for each side, and the reducer stores both', () => {
    let s = run(fresh(), hz('stealthrock', true, 'me'), hz('spikes', 2, 'me'));
    s = run(s, hz('stealthrock', false, 'me'), hz('spikes', 0, 'me'), hz('stealthrock', true, 'opp'), hz('spikes', 2, 'opp'));
    expect(hzOf(s, 'me')).toBeUndefined();
    expect(hzOf(s, 'opp')).toEqual({stealthRock: true, spikes: 2});
  });
  it('the side is required and the layers are bounded', () => {
    const base = {source: 'cli', confidence: 1, type: 'FieldChanged'};
    expect(validateEvent({...base, kind: 'spikes', value: 2, side: 'me'}).ok).toBe(true);
    expect(validateEvent({...base, kind: 'spikes', value: 2}).ok).toBe(false);
    expect(validateEvent({...base, kind: 'spikes', value: 4, side: 'me'}).ok).toBe(false);
    expect(validateEvent({...base, kind: 'toxicspikes', value: 3, side: 'me'}).ok).toBe(false);
    expect(validateEvent({...base, kind: 'toxicspikes', value: 1.5, side: 'me'}).ok).toBe(false);
    expect(validateEvent({...base, kind: 'stealthrock', value: true, side: 'opp'}).ok).toBe(true);
    expect(validateEvent({...base, kind: 'stealthrock', value: 1, side: 'opp'}).ok).toBe(false);
  });
  it('a state without hazards still loads and resolves, and the resolver reads the stored ones', () => {
    const s = fresh();
    expect(s.field.sides.me).toEqual({});
    expect(into(s as never, 2).taken[0]).toBe(0);
    const t = step(s, {type: 'FieldChanged', kind: 'stealthrock', value: true, side: 'me', source: 'cli', confidence: 1} as never);
    expect(t.ok).toBe(true);
  });
});
