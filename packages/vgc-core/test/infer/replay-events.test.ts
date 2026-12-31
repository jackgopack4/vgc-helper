import {describe, it, expect} from 'vitest';
import {initBattle, run, inf, mySets, validateEvent, step, ev, type BattleState} from './helpers';

const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const leads = (s: BattleState) => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'});
const s0 = leads(initBattle({me: mySets, opp: OPP}));
const base = {source: 'replay', confidence: 1};

describe('FormeChanged (M8 S0)', () => {
  const s = run(initBattle({me: mySets, opp: OPP}),
    {type: 'SwitchedIn', side: 'opp', species: 'Charizard'}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});
  it('a Mega Evolution with no move after it still makes the mon a Mega', () => {
    const r = run(s, {...base, type: 'FormeChanged', side: 'opp', species: 'Charizard', forme: 'Charizard-Mega-Y'});
    expect(r.sides.opp.team[3].form ?? r.sides.opp.team.find(m => m.species === 'Charizard')!.form).toBe('Charizard-Mega-Y');
    expect(r.inference!.megaUsed).toBe(r.sides.opp.team.findIndex(m => m.species === 'Charizard'));
  });
  it('an unknown mon is a reducer error, not a throw', () => {
    const r = step(s, ev({...base, type: 'FormeChanged', side: 'opp', species: 'Pikachu', forme: 'Pikachu-Mega'}));
    expect(r.ok).toBe(false);
  });
  it('the validator accepts it and rejects a missing forme', () => {
    expect(validateEvent({...base, type: 'FormeChanged', side: 'opp', species: 'Charizard', forme: 'Charizard-Mega-Y'}).ok).toBe(true);
    const bad = validateEvent({...base, type: 'FormeChanged', side: 'opp', species: 'Charizard'});
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(' ')).toContain('forme');
  });
});

describe("source 'replay'", () => {
  it('the validator accepts it', () => {
    expect(validateEvent({...base, type: 'TurnEnded'}).ok).toBe(true);
  });
});

describe('HpChanged.from (M8 S0)', () => {
  const hit = {type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Stone Edge', target: 'Whimsicott'};
  const hurt = (pct: number, extra: Record<string, unknown> = {}) => ({type: 'HpChanged', side: 'me', species: 'Whimsicott', hpPct: pct, ...extra});
  const HIT = 40; // a drop big enough to separate the candidates
  it('the validator accepts a cause and rejects an empty one', () => {
    expect(validateEvent({...base, ...hurt(90, {from: 'Sandstorm'})}).ok).toBe(true);
    expect(validateEvent({...base, ...hurt(90, {from: ''})}).ok).toBe(false);
  });
  it('a residual drop after a missed move gives no damage evidence', () => {
    const missed = run(s0, hit, hurt(HIT, {from: 'Sandstorm', source: 'cli'}));
    expect(inf(missed, 0).candidates).toEqual(inf(s0, 0).candidates);
  });
  it('the same drop without a cause is read as the hit (the old behavior)', () => {
    const read = run(s0, hit, hurt(HIT, {source: 'cli'}));
    expect(inf(read, 0).candidates).not.toEqual(inf(s0, 0).candidates);
  });
  it('a residual drop does not use up the real hit', () => {
    const real = run(s0, hit, hurt(HIT, {source: 'cli'}));
    const both = run(s0, hit, hurt(HIT + 4, {from: 'Sandstorm', source: 'cli'}), hurt(HIT, {source: 'cli'}));
    expect(inf(both, 0).candidates).toEqual(inf(real, 0).candidates);
  });
  it('a residual drop does not break Mimikyu Disguise', () => {
    const s = leads(initBattle({me: mySets, opp: ['Mimikyu', ...OPP.slice(0, 5)]}));
    const live = run(initBattle({me: mySets, opp: ['Mimikyu', ...OPP.slice(0, 5)]}),
      {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Mimikyu'}, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'});
    expect(s).toBeDefined();
    const mv = {type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast', target: 'Mimikyu'};
    const chip = run(live, mv, {type: 'HpChanged', side: 'opp', species: 'Mimikyu', hpPct: 94, from: 'Leech Seed'});
    expect(chip.sides.opp.team[0].form).toBeUndefined();
    const hitIt = run(live, mv, {type: 'HpChanged', side: 'opp', species: 'Mimikyu', hpPct: 87});
    expect(hitIt.sides.opp.team[0].form).toBe('Mimikyu-Busted');
  });
});
