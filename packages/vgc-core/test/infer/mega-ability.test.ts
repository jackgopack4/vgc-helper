import {describe, it, expect} from 'vitest';
import {run, fresh, inf, weightOf, mySets, expectedDamage, outspeedProb, itemProbs, initInference, oppAttacker, oppDefender, type BattleState} from './helpers';

const OPP = ['Salamence', 'Staraptor', 'Incineroar', 'Farigiraf', 'Garchomp', 'Kingambit'];
const isMega = (c: {forme: string; baseForme: string}) => c.forme !== c.baseForme;
const out = (species: string) => run(fresh(OPP),
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species}, {type: 'SwitchedIn', side: 'opp', species: 'Farigiraf'});
const reveal = (s: BattleState, species: string, ability: string) => run(s, {type: 'AbilityRevealed', side: 'opp', species, ability});
const kingambit = {side: 'me' as const, idx: mySets.findIndex(s => s.species === 'Kingambit')};

describe.each([['Salamence', 0, 'Salamencite'], ['Staraptor', 1, 'Staraptite']])('%s shows Intimidate (closed sheets)', (species, idx, stone) => {
  const before = out(species), after = reveal(before, species, 'Intimidate');
  const megaW = (s: BattleState) => weightOf(inf(s, idx), isMega);

  it('keeps the Mega share and the stone as the likeliest item', () => {
    expect(megaW(before)).toBeGreaterThan(0.5);
    expect(megaW(after)).toBeGreaterThanOrEqual(megaW(before) - 1e-9);
    const items = Object.entries(itemProbs(after, idx)).sort((a, b) => b[1] - a[1]);
    expect(items[0][0]).toBe(stone);
  });
  it('calculates it with its base ability before anything is revealed', () => {
    const mega = inf(before, idx).candidates.find(isMega)!;
    expect(oppAttacker(before, idx, mega).ability).toBe('Intimidate');
    expect(oppDefender(before, idx, 'Physical', mega).ability).toBe('Intimidate');
  });
  it('calculates it with the revealed ability until it Mega Evolves, for damage and speed', () => {
    const mega = inf(after, idx).candidates.find(isMega)!;
    expect(oppAttacker(after, idx, mega).ability).toBe('Intimidate');
    expect(oppDefender(after, idx, 'Physical', mega).ability).toBe('Intimidate');
    expect(oppAttacker(after, idx, mega, mega.forme).ability).toBe(mega.ability);
    const only = (c: Parameters<typeof weightOf>[1]) => ({...after, inference: {...after.inference!, opp: after.inference!.opp.map((m, i) =>
      i === idx ? {...m, candidates: m.candidates.filter(c).map(x => ({...x, w: x.w / weightOf(m, c)}))} : m)}});
    const megas = only(isMega), opp = {side: 'opp' as const, idx};
    const dmg = expectedDamage(after, opp, 'Double-Edge', kingambit), megaDmg = expectedDamage(megas, opp, 'Double-Edge', kingambit);
    expect(dmg.maxPct).toBeCloseTo(megaDmg.maxPct, 9);
    expect(Math.abs(dmg.meanPct - megaDmg.meanPct)).toBeLessThan(0.1 * megaDmg.meanPct);
    expect(outspeedProb(after, idx, kingambit).oppFirst).toBeCloseTo(outspeedProb(megas, idx, kingambit).oppFirst, 1);
  });
  it('a state that already has the reveal keeps the Mega', () => {
    const fresh0 = initInference({...after, inference: undefined}).inference.opp[idx];
    expect(weightOf(fresh0, isMega)).toBeGreaterThan(0.5);
  });
});

describe('what a revealed ability still rules out', () => {
  it('an ability that neither forme can have removes the candidates', () => {
    const s = reveal(out('Salamence'), 'Salamence', 'Levitate');
    expect(inf(s, 0).flags).toContain('InferenceReset');
    expect(inf(s, 0).candidates.every(c => c.ability === 'Levitate')).toBe(true);
  });
  it("an ability of the Mega forme alone points to the Mega", () => {
    const s = reveal(out('Salamence'), 'Salamence', 'Aerilate');
    expect(inf(s, 0).candidates.every(isMega)).toBe(true);
  });
  it('a revealed item that is not the stone still removes the Mega', () => {
    const s = run(reveal(out('Salamence'), 'Salamence', 'Intimidate'), {type: 'ItemRevealed', side: 'opp', species: 'Salamence', item: 'Lum Berry'});
    expect(inf(s, 0).candidates.some(isMega)).toBe(false);
  });
  it('a rebuild after a contradiction keeps the Mega with its own ability', () => {
    const s = run(reveal(out('Salamence'), 'Salamence', 'Intimidate'), {type: 'ItemRevealed', side: 'opp', species: 'Salamence', item: 'Salamencite'});
    const rebuilt = run(reveal(out('Salamence'), 'Salamence', 'Intimidate'), {type: 'ItemRevealed', side: 'opp', species: 'Salamence', item: 'Mystic Water'});
    expect(inf(s, 0).candidates.every(isMega)).toBe(true);
    expect(inf(rebuilt, 0).candidates.every(c => c.item === 'Mystic Water')).toBe(true);
    const stoned = run(out('Salamence'), {type: 'ItemRevealed', side: 'opp', species: 'Salamence', item: 'Mystic Water'},
      {type: 'AbilityRevealed', side: 'opp', species: 'Salamence', ability: 'Intimidate'},
      {type: 'ItemRevealed', side: 'opp', species: 'Salamence', item: 'Salamencite'});
    const megas = inf(stoned, 0).candidates.filter(isMega);
    expect(megas.length).toBeGreaterThan(0);
    expect(megas.every(c => c.ability === 'Aerilate')).toBe(true);
  });
});
