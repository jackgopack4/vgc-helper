import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {
  parsePaste, initBattle, apply, applyAll, undo, activeMons, toFieldState, toMyCalcMon, calcDamage,
  type BattleEvent, type BattleState,
} from '../src';

const paste = readFileSync(resolve(__dirname, '../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const mySets = parsePaste(paste).sets; // Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago
const OPP = ['Incineroar', 'Garchomp', 'Rillaboom', 'Pelipper', 'Kingambit', 'Sneasler'];

const ev = (e: Record<string, unknown>) => ({source: 'cli', confidence: 1, ...e}) as BattleEvent;
const fresh = () => initBattle({me: mySets, opp: OPP});
const ok = (s: BattleState, e: BattleEvent) => {
  const r = apply(s, e);
  if (!r.ok) throw new Error(`${e.type}: ${r.error.code} ${r.error.message}`);
  return r.state;
};
const run = (s: BattleState, ...es: Record<string, unknown>[]) => es.reduce((st, e) => ok(st, ev(e)), s);
const strip = (s: BattleState): unknown => JSON.parse(JSON.stringify({...s, prev: undefined}));

const leads = (s: BattleState) => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});

describe('init and preview', () => {
  it('starts at turn 1 with the six on each side', () => {
    const s = fresh();
    expect(s.turn).toBe(1);
    expect(s.sides.me.team).toHaveLength(6);
    expect(s.sides.opp.team.map(m => m.species)).toEqual(OPP);
    expect(s.sides.me.team[0].set?.species).toBe('Whimsicott');
  });
  it('OpponentTeamSeen sets the opponent six and resolves names', () => {
    const s = ok(initBattle({me: mySets}), ev({type: 'OpponentTeamSeen', species: ['incineroar', 'garchomp']}));
    expect(s.sides.opp.team.map(m => m.species)).toEqual(['Incineroar', 'Garchomp']);
  });
  it('open sheet attaches to the matching team member and has no stat points', () => {
    const s = ok(fresh(), ev({type: 'OpponentSheetSeen', sheets: [{species: 'Garchomp', ability: 'Rough Skin', item: 'Life Orb', moves: ['Earthquake'], nature: 'Jolly'}]}));
    const g = s.sides.opp.team[1];
    expect(g.sheet?.item).toBe('Life Orb');
    expect('statPoints' in (g.sheet as object)).toBe(false);
  });
  it('rejects a sheet for a species not on the team', () => {
    const r = apply(fresh(), ev({type: 'OpponentSheetSeen', sheets: [{species: 'Pikachu', moves: []}]}));
    expect(r.ok).toBe(false);
  });
  it('BroughtRevealed caps at four per side', () => {
    const r = apply(fresh(), ev({type: 'BroughtRevealed', side: 'opp', species: OPP.slice(0, 5)}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('TooManyBrought');
  });
});

describe('switching and fainting', () => {
  it('leads fill both slots and mark brought', () => {
    const s = leads(fresh());
    expect(activeMons(s, 'me').map(m => m.species)).toEqual(['Whimsicott', 'Kingambit']);
    expect(activeMons(s, 'opp').map(m => m.species)).toEqual(['Incineroar', 'Garchomp']);
    expect(s.sides.me.team.filter(m => m.brought)).toHaveLength(2);
  });
  it('a third active without saying what it replaces is an error', () => {
    const r = apply(leads(fresh()), ev({type: 'SwitchedIn', side: 'opp', species: 'Rillaboom'}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('NoFreeSlot');
  });
  it('switching replaces the mon, resets its boosts and keeps its status', () => {
    let s = leads(fresh());
    s = run(s,
      {type: 'StatChanged', side: 'opp', species: 'Garchomp', stat: 'atk', delta: 2},
      {type: 'StatusChanged', side: 'opp', species: 'Garchomp', status: 'brn'},
      {type: 'SwitchedIn', side: 'opp', species: 'Rillaboom', replaces: 'Garchomp'});
    const garchomp = s.sides.opp.team[1];
    expect(garchomp.active).toBe(false);
    expect(garchomp.boosts.atk).toBe(0);
    expect(garchomp.status).toBe('brn');
    expect(activeMons(s, 'opp').map(m => m.species)).toEqual(['Incineroar', 'Rillaboom']);
  });
  it('fainting frees the slot for the next mon', () => {
    let s = run(leads(fresh()), {type: 'Fainted', side: 'opp', species: 'Garchomp'});
    expect(activeMons(s, 'opp').map(m => m.species)).toEqual(['Incineroar']);
    s = run(s, {type: 'SwitchedIn', side: 'opp', species: 'Pelipper'});
    expect(activeMons(s, 'opp').map(m => m.species).sort()).toEqual(['Incineroar', 'Pelipper']);
  });
  it('HP 0 faints, and a following Fainted event is harmless', () => {
    let s = run(leads(fresh()), {type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 0});
    expect(s.sides.opp.team[1].fainted).toBe(true);
    s = run(s, {type: 'Fainted', side: 'opp', species: 'Garchomp'});
    expect(s.sides.opp.team[1].fainted).toBe(true);
  });
  it('a fainted Pokémon cannot act', () => {
    const s = run(leads(fresh()), {type: 'Fainted', side: 'opp', species: 'Garchomp'});
    const r = apply(s, ev({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('ActorFainted');
  });
  it('a bench Pokémon cannot use a move', () => {
    const r = apply(leads(fresh()), ev({type: 'MoveUsed', side: 'opp', species: 'Pelipper', move: 'Hurricane'}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('NotActive');
  });
  it('Mega Evolution keeps the team identity and records the forme', () => {
    let s = run(fresh(), {type: 'SwitchedIn', side: 'me', species: 'Charizard'}, {type: 'MoveUsed', side: 'me', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    const c = s.sides.me.team[1];
    expect(c.species).toBe('Charizard-Mega-Y'); // the paste lists the Mega directly
    expect(c.form).toBeUndefined(); // it started in base forme and the Mega move above evolved it
    s = run(initBattle({me: mySets, opp: ['Charizard']}), {type: 'SwitchedIn', side: 'opp', species: 'Charizard'}, {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    expect(s.sides.opp.team[0].species).toBe('Charizard');
    expect(s.sides.opp.team[0].form).toBe('Charizard-Mega-Y');
  });
});

describe('reveals and tracking', () => {
  it('records revealed moves and warns about unlisted ones for my own team', () => {
    const r = apply(leads(fresh()), ev({type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Hurricane'}));
    expect(r.ok && r.warnings.map(w => w.code)).toContain('MoveNotInSet');
  });
  it('a fifth distinct move for a mon with no sheet is an error', () => {
    let s = leads(fresh());
    for (const m of ['Earthquake', 'Rock Slide', 'Protect', 'Dragon Claw']) s = run(s, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: m});
    expect(s.sides.opp.team[1].revealed.moves).toHaveLength(4);
    s = run(s, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'earthquake'}); // repeat is fine
    const r = apply(s, ev({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Stone Edge'}));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('TooManyMoves');
  });
  it('tracks item and ability reveals and mismatches against my own set', () => {
    let s = run(leads(fresh()), {type: 'ItemRevealed', side: 'opp', species: 'Garchomp', item: 'Choice Scarf'}, {type: 'AbilityRevealed', side: 'opp', species: 'Incineroar', ability: 'Intimidate'});
    expect(s.sides.opp.team[1].revealed.item).toBe('Choice Scarf');
    expect(s.sides.opp.team[0].revealed.ability).toBe('Intimidate');
    const r = apply(s, ev({type: 'ItemRevealed', side: 'me', species: 'Whimsicott', item: 'Leftovers'}));
    expect(r.ok && r.warnings.map(w => w.code)).toContain('ItemMismatch');
  });
  it('stat stages clamp at +/-6', () => {
    let s = leads(fresh());
    for (let i = 0; i < 4; i++) s = run(s, {type: 'StatChanged', side: 'opp', species: 'Garchomp', stat: 'atk', delta: 2});
    expect(s.sides.opp.team[1].boosts.atk).toBe(6);
  });
  it('Protect streak counts consecutive turns and resets', () => {
    // Someone must act after the Protect (M7 step 1b): a Protect that is the turn's last move fails.
    const after = {type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Iron Head'};
    let s = leads(fresh());
    s = run(s, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Protect'}, after, {type: 'TurnEnded'});
    expect(s.sides.opp.team[1].protectStreak).toBe(1);
    s = run(s, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Protect'}, after, {type: 'TurnEnded'});
    expect(s.sides.opp.team[1].protectStreak).toBe(2);
    s = run(s, {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}, {type: 'TurnEnded'});
    expect(s.sides.opp.team[1].protectStreak).toBe(0);
  });
  it('turnsActive is 0 on entry and counts up (Fake Out only works at 0)', () => {
    let s = leads(fresh());
    expect(s.sides.opp.team[0].turnsActive).toBe(0);
    s = run(s, {type: 'TurnEnded'});
    expect(s.sides.opp.team[0].turnsActive).toBe(1);
    expect(s.turn).toBe(2);
  });
});

describe('field timers', () => {
  it('Tailwind lasts four turns including the turn it was set', () => {
    let s = run(leads(fresh()), {type: 'FieldChanged', kind: 'tailwind', value: true, side: 'me'});
    const seen: boolean[] = [];
    for (let i = 0; i < 5; i++) { seen.push(!!s.field.sides.me.tailwind); s = run(s, {type: 'TurnEnded'}); }
    expect(seen).toEqual([true, true, true, true, false]);
  });
  it('weather, terrain, Trick Room and screens run five turns', () => {
    let s = run(leads(fresh()),
      {type: 'FieldChanged', kind: 'weather', value: 'rain'}, {type: 'FieldChanged', kind: 'terrain', value: 'grassy'},
      {type: 'FieldChanged', kind: 'trickroom', value: true}, {type: 'FieldChanged', kind: 'reflect', value: true, side: 'opp'});
    for (let i = 0; i < 4; i++) s = run(s, {type: 'TurnEnded'});
    expect(!!s.field.weather && !!s.field.terrain && !!s.field.trickRoom && !!s.field.sides.opp.reflect).toBe(true);
    s = run(s, {type: 'TurnEnded'});
    expect(s.field.weather).toBeUndefined();
    expect(s.field.terrain).toBeUndefined();
    expect(s.field.trickRoom).toBeUndefined();
    expect(s.field.sides.opp.reflect).toBeUndefined();
  });
  it('explicit off clears an effect, and "none" clears weather', () => {
    let s = run(fresh(), {type: 'FieldChanged', kind: 'weather', value: 'sun'}, {type: 'FieldChanged', kind: 'trickroom', value: true});
    s = run(s, {type: 'FieldChanged', kind: 'weather', value: 'none'}, {type: 'FieldChanged', kind: 'trickroom', value: false});
    expect(s.field.weather).toBeUndefined();
    expect(s.field.trickRoom).toBeUndefined();
  });
  it('maps to the calc field state', () => {
    const s = run(fresh(), {type: 'FieldChanged', kind: 'weather', value: 'rain'}, {type: 'FieldChanged', kind: 'tailwind', value: true, side: 'me'}, {type: 'FieldChanged', kind: 'reflect', value: true, side: 'opp'});
    const f = toFieldState(s);
    expect(f.weather).toBe('Rain');
    expect(f.sides?.me?.tailwind).toBe(true);
    expect(f.sides?.opp?.reflect).toBe(true);
  });
});

describe('undo and immutability', () => {
  it('undo returns the previous state exactly', () => {
    const a = leads(fresh());
    const b = run(a, {type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 40});
    const r = undo(b);
    expect(r.ok).toBe(true);
    if (r.ok) expect(strip(r.state)).toEqual(strip(a));
  });
  it('can undo several steps in a row', () => {
    const a = fresh();
    let s = run(a, {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'FieldChanged', kind: 'weather', value: 'sun'}, {type: 'TurnEnded'});
    for (let i = 0; i < 3; i++) { const r = undo(s); if (!r.ok) throw new Error('undo failed'); s = r.state; }
    expect(strip(s)).toEqual(strip(a));
  });
  it('nothing to undo at the start', () => {
    const r = undo(fresh());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('NothingToUndo');
  });
  it('apply never mutates its input, and a rejected event leaves state unchanged', () => {
    const s = leads(fresh());
    const before = JSON.stringify(s);
    apply(s, ev({type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 10}));
    apply(s, ev({type: 'MoveUsed', side: 'opp', species: 'Pelipper', move: 'Hurricane'}));
    expect(JSON.stringify(s)).toBe(before);
  });
  it('applyAll stops at the first error and reports its index', () => {
    const r = applyAll(fresh(), [
      ev({type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}),
      ev({type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake'}),
      ev({type: 'TurnEnded'}),
    ]);
    expect(r.error?.index).toBe(1);
    expect(r.state.turn).toBe(1);
  });
});

describe('calc bridge', () => {
  it('builds a calc mon from my live state and damage reflects HP, boosts and status', () => {
    let s = leads(fresh());
    s = run(s, {type: 'StatChanged', side: 'me', species: 'Kingambit', stat: 'atk', delta: 1});
    const king = toMyCalcMon(activeMons(s, 'me')[1]);
    expect(king.boosts?.atk).toBe(1);
    expect(king.statPoints?.hp).toBe(32);
    const target = {species: 'Incineroar', nature: 'Careful', ability: 'Blaze', statPoints: {hp: 32, spd: 32}};
    const boosted = calcDamage(king, 'Iron Head', target, toFieldState(s), {attackerSide: 'me'}).max;
    const plain = calcDamage({...king, boosts: {}}, 'Iron Head', target, toFieldState(s), {attackerSide: 'me'}).max;
    expect(boosted / plain).toBeGreaterThan(1.4);
  });
});

describe('Protect streak (M7 step 1b)', () => {
  const WHIM = 0;
  const streak = (s: BattleState) => s.sides.me.team[WHIM].protectStreak;
  const turn = (s: BattleState, ...es: Record<string, unknown>[]) => run(s, ...es, {type: 'TurnEnded'});
  const mine = (move: string, extra: Record<string, unknown> = {}) => ({type: 'MoveUsed', side: 'me', species: 'Whimsicott', move, ...extra});
  const partner = {type: 'MoveUsed', side: 'me', species: 'Kingambit', move: 'Iron Head'};
  const foe = {type: 'MoveUsed', side: 'opp', species: 'Incineroar', move: 'Flare Blitz'};

  it('three successful Protects give streak 1, 2, 3', () => {
    let s = leads(fresh());
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) { s = turn(s, mine('Protect'), foe); seen.push(streak(s)); }
    expect(seen).toEqual([1, 2, 3]);
  });
  it('a Protect that the event marks as failed resets the streak to 0', () => {
    let s = turn(leads(fresh()), mine('Protect'), foe);
    expect(streak(s)).toBe(1);
    s = turn(s, mine('Protect', {failed: true}), foe);
    expect(streak(s)).toBe(0);
  });
  it('a Protect followed only by my partner counts as having someone act after it', () => {
    expect(streak(turn(leads(fresh()), mine('Protect'), partner))).toBe(1);
  });
  it('a Protect that is the last move of the turn fails and resets the streak', () => {
    let s = turn(leads(fresh()), mine('Protect'), foe);
    s = turn(s, foe, mine('Protect'));
    expect(streak(s)).toBe(0);
    expect(streak(turn(leads(fresh()), foe, partner, mine('Protect')))).toBe(0);
  });
  it('a turn without a Protect resets the streak', () => {
    let s = turn(leads(fresh()), mine('Protect'), foe);
    s = turn(s, mine('Moonblast'), foe);
    expect(streak(s)).toBe(0);
  });
  it('Wide Guard on two turns gives streak 1, then 2', () => {
    let s = turn(leads(fresh()), mine('Wide Guard'), foe);
    expect(streak(s)).toBe(1);
    s = turn(s, mine('Wide Guard'), foe);
    expect(streak(s)).toBe(2);
  });
  it('Wide Guard then Protect: the guard advanced the streak, so the Protect starts from 1', () => {
    let s = turn(leads(fresh()), mine('Wide Guard'), foe);
    expect(streak(s)).toBe(1); // the Protect on the next turn succeeds with chance 1/3 (order.ts, step 5)
    s = turn(s, mine('Protect'), foe);
    expect(streak(s)).toBe(2);
  });
  it('a Wide Guard or Quick Guard that is the last move of the turn gives 0', () => {
    expect(streak(turn(leads(fresh()), foe, mine('Wide Guard')))).toBe(0);
    expect(streak(turn(leads(fresh()), foe, mine('Quick Guard')))).toBe(0);
  });
  it('switching out clears the failure flag and the streak', () => {
    let s = run(leads(fresh()), mine('Protect', {failed: true}));
    expect(s.sides.me.team[WHIM].protectFailed).toBe(true);
    s = run(s, {type: 'SwitchedIn', side: 'me', species: 'Sneasler', replaces: 'Whimsicott'});
    expect(s.sides.me.team[WHIM].protectFailed).toBeUndefined();
    expect(streak(s)).toBe(0);
  });
});
