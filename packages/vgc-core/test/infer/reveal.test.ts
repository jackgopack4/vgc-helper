import {describe, it, expect} from 'vitest';
import {run, fresh, inf, sumW, weightOf, step, ev, invariantProblems, usageSources, type BattleState} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Farigiraf', 'Charizard', 'Staraptor', 'Kingambit'];
const G = 0, INC = 1, FARI = 2, CHAR = 3, STAR = 4;
const leads = (s: BattleState, a = 'Garchomp', b = 'Incineroar') => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: a}, {type: 'SwitchedIn', side: 'opp', species: b});

describe('step', () => {
  it('lazily initializes inference and keeps weights valid', () => {
    const s = fresh(OPP);
    expect(s.inference).toBeUndefined();
    const t = run(s, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});
    expect(t.inference!.opp).toHaveLength(6);
    for (const m of t.inference!.opp) expect(invariantProblems(m)).toEqual([]);
  });
  it('returns the reducer error and leaves inference alone', () => {
    const s = leads(fresh(OPP));
    const r = step(s, ev({type: 'MoveUsed', side: 'opp', species: 'Pelipper', move: 'Hurricane'}));
    expect(r.ok).toBe(false);
  });
});

describe('preview events', () => {
  it('OpponentTeamSeen builds closed candidates for the new team', () => {
    const s = run(fresh([]), {type: 'OpponentTeamSeen', species: ['Garchomp', 'Incineroar']});
    expect(s.inference!.opp.map(m => m.mode)).toEqual(['closed', 'closed']);
  });
  it('OpponentSheetSeen makes the sheet mon open, with item, ability and nature fixed', () => {
    const s = run(fresh(OPP), {type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', ability: 'Rough Skin', item: 'Life Orb', moves: ['Earthquake'], nature: 'Jolly'}]});
    expect(inf(s, G).mode).toBe('open');
    expect(inf(s, G).candidates.every(c => c.item === 'Life Orb' && c.nature === 'Jolly')).toBe(true);
    expect(inf(s, INC).mode).toBe('closed');
  });
  it('a reveal that disagrees with an open sheet does not change the sheet candidates', () => {
    const s0 = run(fresh(OPP), {type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', ability: 'Rough Skin', item: 'Life Orb', moves: ['Earthquake'], nature: 'Jolly'}]});
    const s = run(s0, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Sitrus Berry'});
    expect(inf(s, G).candidates.every(c => c.item === 'Life Orb')).toBe(true);
  });
});

describe('item and ability reveals', () => {
  it('ItemRevealed eliminates every other item', () => {
    const s = run(leads(fresh(OPP)), {type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Sitrus Berry'});
    expect(inf(s, INC).candidates.length).toBeGreaterThan(0);
    expect(inf(s, INC).candidates.every(c => c.item === 'Sitrus Berry')).toBe(true);
    expect(sumW(inf(s, INC))).toBeCloseTo(1, 12);
  });
  it('AbilityRevealed eliminates other abilities', () => {
    const s = run(leads(fresh(OPP)), {type: 'AbilityRevealed', side: 'opp', species: 'Garchomp', ability: 'Rough Skin'});
    // Mega Garchomp (Sand Force) stays: Rough Skin is the ability it has before it Mega Evolves.
    expect(inf(s, G).candidates.filter(c => c.forme === c.baseForme).every(c => c.ability === 'Rough Skin')).toBe(true);
    expect(weightOf(inf(s, G), c => c.forme !== c.baseForme)).toBeGreaterThan(0);
  });
  it('an item that is not in any candidate rebuilds the set and warns InferenceReset', () => {
    const r = step(leads(fresh(OPP)), ev({type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Mystic Water'}));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.some(w => w.code === 'InferenceReset')).toBe(true);
    const m = inf(r.state, G);
    expect(m.candidates.every(c => c.item === 'Mystic Water')).toBe(true);
    expect(m.lowConfidence).toBe(true);
    expect(m.flags).toContain('InferenceReset');
    expect(invariantProblems(m)).toEqual([]);
  });
  it('at confidence 0.5 a reveal only down-weights', () => {
    const s0 = leads(fresh(OPP));
    const before = weightOf(inf(s0, G), c => c.item === 'Life Orb');
    const s = run(s0, {type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Life Orb', confidence: 0.5});
    const m = inf(s, G);
    expect(m.candidates.some(c => c.item !== 'Life Orb')).toBe(true);
    expect(weightOf(m, c => c.item === 'Life Orb')).toBeGreaterThan(before);
    expect(weightOf(m, c => c.item === 'Life Orb')).toBeLessThan(1);
  });
  it('item clause: Sitrus revealed on one mon removes Sitrus from the others', () => {
    const s0 = leads(fresh(OPP), 'Incineroar', 'Farigiraf');
    expect(weightOf(inf(s0, FARI), c => c.item === 'Sitrus Berry')).toBeGreaterThan(0);
    const s = run(s0, {type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Sitrus Berry'});
    expect(inf(s, FARI).candidates.some(c => c.item === 'Sitrus Berry')).toBe(false);
    expect(inf(s, G).candidates.some(c => c.item === 'Sitrus Berry')).toBe(false);
    expect(sumW(inf(s, FARI))).toBeCloseTo(1, 12);
  });
});

describe('move evidence', () => {
  it('Protect eliminates Choice items', () => {
    const s0 = leads(fresh(OPP));
    expect(inf(s0, G).candidates.some(c => c.item === 'Choice Scarf')).toBe(true);
    const s = run(s0, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Protect'});
    expect(inf(s, G).candidates.some(c => c.item?.startsWith('Choice'))).toBe(false);
    expect(inf(s, G).revealedMoves).toEqual(['Protect']);
  });
  it('a status move eliminates Assault Vest', () => {
    const s0 = leads(fresh(OPP));
    const m = inf(s0, G);
    const av = {...m.candidates[0], key: 'av', item: 'Assault Vest', w: 0.2};
    const withAv = {...s0, inference: {...s0.inference!, opp: s0.inference!.opp.map((x, i) => (i === G ? {...x, candidates: [...x.candidates.map(c => ({...c, w: c.w * 0.8})), av]} : x))}};
    const s = run(withAv, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Protect'});
    expect(inf(s, G).candidates.some(c => c.item === 'Assault Vest')).toBe(false);
    const t = run(withAv, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'});
    expect(inf(t, G).candidates.some(c => c.item === 'Assault Vest')).toBe(true);
  });
  it('two different moves in one stint eliminate Choice items; a switch resets the stint', () => {
    const s0 = leads(fresh(OPP));
    const one = run(s0, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'});
    expect(inf(one, G).candidates.some(c => c.item === 'Choice Scarf')).toBe(true);
    const two = run(one, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Dragon Claw'});
    expect(inf(two, G).candidates.some(c => c.item?.startsWith('Choice'))).toBe(false);

    const swapped = run(one,
      {type: 'SwitchedIn', side: 'opp', species: 'Kingambit', replaces: 'Garchomp'},
      {type: 'SwitchedIn', side: 'opp', species: 'Garchomp', replaces: 'Kingambit'},
      {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Dragon Claw'});
    expect(inf(swapped, G).stint.movesSinceSwitch).toEqual(['Dragon Claw']);
    expect(inf(swapped, G).candidates.some(c => c.item === 'Choice Scarf')).toBe(true);
  });
  it('the same move twice is not evidence', () => {
    const s = run(leads(fresh(OPP)),
      {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'},
      {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'});
    expect(inf(s, G).candidates.some(c => c.item === 'Choice Scarf')).toBe(true);
  });
});

describe('Mega Evolution', () => {
  const megaMove = (s: BattleState) => run(leads(s, 'Charizard', 'Staraptor'), {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
  it('removes the non-Mega candidates of the mon that evolved and marks the Mega as used', () => {
    const s = megaMove(fresh(OPP));
    expect(inf(s, CHAR).candidates.every(c => c.forme === 'Charizard-Mega-Y')).toBe(true);
    expect(inf(s, CHAR).candidates.every(c => c.item === 'Charizardite Y')).toBe(true);
    expect(s.inference!.megaUsed).toBe(CHAR);
  });
  it('keeps stone-holder candidates on another mon, which the calc still treats as base forme', () => {
    const s = megaMove(fresh(OPP));
    const star = inf(s, STAR);
    expect(star.candidates.some(c => c.forme === 'Staraptor-Mega')).toBe(true);
    for (const c of star.candidates) expect(c.baseForme).toBe('Staraptor');
    expect(s.sides.opp.team[STAR].form).toBeUndefined();
  });
  it('the stone is removed from the other mons by the item clause', () => {
    const s = megaMove(fresh(OPP));
    expect(inf(s, STAR).candidates.some(c => c.item === 'Charizardite Y')).toBe(false);
  });
  it('a turn in base forme with no Mega yet lowers the stone-holder odds by about the delay factor', () => {
    const s0 = leads(fresh(OPP), 'Garchomp', 'Incineroar');
    const m0 = weightOf(inf(s0, G), c => c.forme !== c.baseForme);
    expect(m0).toBeGreaterThan(0.15);
    expect(m0).toBeLessThan(0.7);
    const s = run(s0, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'TurnEnded'});
    const m1 = weightOf(inf(s, G), c => c.forme !== c.baseForme);
    expect(m1).toBeLessThan(m0);
    // The floor keeps tiny weights alive, so the odds ratio is only approximately 0.5.
    expect((m1 / (1 - m1)) / (m0 / (1 - m0))).toBeCloseTo(0.5, 1);
  });
  it('no delay evidence once the opponent has used its Mega', () => {
    const s = megaMove(fresh(OPP));
    const before = weightOf(inf(s, STAR), c => c.forme !== c.baseForme);
    const t = run(s, {type: 'MoveUsed', side: 'opp', species: 'Staraptor', move: 'Brave Bird'}, {type: 'TurnEnded'});
    expect(weightOf(inf(t, STAR), c => c.forme !== c.baseForme)).toBeCloseTo(before, 9);
  });
  it('the Staraptor prior mixes both entries (Mega weight follows usage)', () => {
    const src = usageSources('Staraptor');
    const mega = src.find(x => x.entry.isMega)!.weight;
    const s = fresh(OPP);
    const init = step(s, ev({type: 'BroughtRevealed', side: 'opp', species: ['Staraptor']}));
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    const w = weightOf(inf(init.state, STAR), c => c.forme === 'Staraptor-Mega');
    expect(w).toBeGreaterThan(mega * 0.8);
    expect(w).toBeLessThan(mega * 1.2);
  });
});

describe('missed reveals of items that show a message', () => {
  const hitMe = (s: BattleState) => run(s,
    {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'},
    {type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: 40});
  it('Life Orb: damage dealt and no reveal before the next move lowers it, but does not eliminate it', () => {
    const s0 = leads(fresh(OPP));
    const lo0 = weightOf(inf(s0, G), c => c.item === 'Life Orb');
    const s = run(hitMe(s0), {type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Fake Out'});
    const lo1 = weightOf(inf(s, G), c => c.item === 'Life Orb');
    expect(lo1).toBeGreaterThan(0);
    expect(lo1).toBeCloseTo((0.15 * lo0) / (0.15 * lo0 + (1 - lo0)), 3);
  });
  it('Life Orb: a reveal before the next move cancels the penalty and picks Life Orb', () => {
    const s = run(hitMe(leads(fresh(OPP))), {type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Life Orb'}, {type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Fake Out'});
    expect(inf(s, G).candidates.every(c => c.item === 'Life Orb')).toBe(true);
  });
  it('Life Orb: a Protected target (no HP change) is not evidence', () => {
    const s0 = leads(fresh(OPP));
    const lo0 = weightOf(inf(s0, G), c => c.item === 'Life Orb');
    const s = run(s0, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Fake Out'});
    expect(weightOf(inf(s, G), c => c.item === 'Life Orb')).toBeCloseTo(lo0, 9);
  });
  it('Sitrus Berry: HP falls below half with no reveal -> down-weighted', () => {
    const s0 = leads(fresh(OPP));
    const sit0 = weightOf(inf(s0, INC), c => c.item === 'Sitrus Berry');
    const s = run(s0, {type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Iron Head'}, {type: 'HpChanged', side: 'opp', species: 'Incineroar', hpPct: 40}, {type: 'TurnEnded'});
    const sit1 = weightOf(inf(s, INC), c => c.item === 'Sitrus Berry');
    expect(sit1).toBeGreaterThan(0);
    expect(sit1).toBeLessThan(sit0);
  });
  it('Sitrus Berry: revealed after the drop -> no penalty', () => {
    const s = run(leads(fresh(OPP)),
      {type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Iron Head'}, {type: 'HpChanged', side: 'opp', species: 'Incineroar', hpPct: 40},
      {type: 'ItemRevealed', side: 'opp', species: 'Incineroar', item: 'Sitrus Berry', consumed: true}, {type: 'TurnEnded'});
    expect(inf(s, INC).candidates.every(c => c.item === 'Sitrus Berry')).toBe(true);
  });
  it('Focus Sash: KO from 100% in one hit lowers Focus Sash', () => {
    const s0 = leads(fresh(['Whimsicott', 'Incineroar', 'Farigiraf', 'Charizard', 'Staraptor', 'Kingambit']), 'Whimsicott', 'Incineroar');
    const w0 = weightOf(inf(s0, 0), c => c.item === 'Focus Sash');
    expect(w0).toBeGreaterThan(0.3);
    const s = run(s0, {type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Iron Head', target: 'Whimsicott'}, {type: 'HpChanged', side: 'opp', species: 'Whimsicott', hpPct: 0});
    expect(weightOf(inf(s, 0), c => c.item === 'Focus Sash')).toBeLessThan(w0);
  });
});
