import {describe, it, expect} from 'vitest';
import {initBattle, run, inf, mySets, candidatesOf, expectedDamage, outspeedProb, usageFor, bulkFor, canonicalName, initInference, usageSources} from './helpers';

const leads = (s: ReturnType<typeof initBattle>, a: string, b: string) => run(s,
  {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
  {type: 'SwitchedIn', side: 'opp', species: a}, {type: 'SwitchedIn', side: 'opp', species: b});
const A = {side: 'opp', idx: 0} as const;
const ME0 = {side: 'me', idx: 0} as const;
const KING = {side: 'me', idx: 2} as const;

describe('worst-case Mega formes in queries', () => {
  const s = initBattle({me: mySets, opp: ['Garchomp', 'Charizard', 'Staraptor', 'Incineroar', 'Dragonite', 'Kingambit']});
  it('an attacker that can still Mega Evolve is calculated in whichever forme hits harder', () => {
    const worst = expectedDamage(s, A, 'Earthquake', KING);
    const actual = expectedDamage(s, A, 'Earthquake', KING, {forms: 'actual'});
    expect(worst.meanPct).toBeGreaterThan(actual.meanPct);
    expect(worst.maxPct).toBeGreaterThanOrEqual(actual.maxPct);
  });
  it('a defender that can still Mega Evolve is calculated in whichever forme is bulkier', () => {
    const worst = expectedDamage(s, ME0, 'Moonblast', {side: 'opp', idx: 1});
    const actual = expectedDamage(s, ME0, 'Moonblast', {side: 'opp', idx: 1}, {forms: 'actual'});
    expect(worst.meanPct).toBeLessThan(actual.meanPct);
  });
  it('speed counts the forme that moves first (Trick Room favors the slower Mega)', () => {
    const tr = run(s, {type: 'FieldChanged', kind: 'trickroom', value: true});
    for (const st of [s, tr]) {
      const w = outspeedProb(st, 0, ME0);
      const a = outspeedProb(st, 0, ME0, {forms: 'actual'});
      expect(w.oppFirst).toBeGreaterThanOrEqual(a.oppFirst - 1e-12);
      expect(w.oppFirst + w.tie + w.oppSecond).toBeCloseTo(1, 9);
    }
  });
  it('once another opponent Pokémon has Mega Evolved, the rest are base forme only', () => {
    const live = run(leads(s, 'Charizard', 'Garchomp'), {type: 'MoveUsed', side: 'opp', species: 'Charizard-Mega-Y', move: 'Heat Wave'});
    const worst = expectedDamage(live, {side: 'opp', idx: 0}, 'Earthquake', KING);
    const actual = expectedDamage(live, {side: 'opp', idx: 0}, 'Earthquake', KING, {forms: 'actual'});
    expect(worst.meanPct).toBeCloseTo(actual.meanPct, 9);
  });
  it('inference itself does not use the worst case: candidates are scored in the forme that acted', () => {
    const live = leads(s, 'Garchomp', 'Incineroar');
    expect(inf(live, 0).candidates.every(c => c.baseForme === 'Garchomp')).toBe(true);
  });
});

describe('Aegislash', () => {
  const s = initBattle({me: mySets, opp: ['Aegislash', 'Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Kingambit']});
  it('the preview name resolves to the entering forme and has usage data', () => {
    expect(canonicalName('species', 'Aegislash')).toBe('Aegislash-Shield');
    expect(candidatesOf(s, 0).length).toBeGreaterThan(3);
    const r = initInference(s);
    expect(r.inference.opp[0].mode).toBe('closed');
    expect(r.warnings.filter(w => w.index === 0)).toEqual([]);
    expect(usageFor('Aegislash-Blade')).toBeDefined();
    expect(bulkFor('Aegislash-Blade', undefined, 'Physical').lowConfidence).toBe(false);
  });
  it('an attacking move turns it into Blade and King\'s Shield turns it back', () => {
    const live = leads(s, 'Aegislash', 'Garchomp');
    expect(live.sides.opp.team[0].form).toBeUndefined();
    const hit = run(live, {type: 'MoveUsed', side: 'opp', species: 'Aegislash', move: 'Iron Head', target: 'Kingambit'});
    expect(hit.sides.opp.team[0].form).toBe('Aegislash-Blade');
    const shield = run(hit, {type: 'TurnEnded'}, {type: 'MoveUsed', side: 'opp', species: 'Aegislash', move: "King's Shield"});
    expect(shield.sides.opp.team[0].form).toBeUndefined();
  });
  it('an event that names a forme is trusted', () => {
    const live = leads(s, 'Aegislash', 'Garchomp');
    const r = run(live, {type: 'MoveUsed', side: 'opp', species: 'Aegislash-Blade', move: 'Shadow Ball'});
    expect(r.sides.opp.team[0].form).toBe('Aegislash-Blade');
  });
  it('switching out resets it to Shield', () => {
    const hit = run(leads(s, 'Aegislash', 'Garchomp'), {type: 'MoveUsed', side: 'opp', species: 'Aegislash', move: 'Iron Head', target: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Aegislash'});
    expect(hit.sides.opp.team[0].form).toBeUndefined();
  });
  it('queries expect Blade offense from a Shield-forme Aegislash, and Shield bulk', () => {
    const live = leads(s, 'Aegislash', 'Garchomp');
    const worst = expectedDamage(live, A, 'Iron Head', KING);
    const actual = expectedDamage(live, A, 'Iron Head', KING, {forms: 'actual'});
    expect(worst.meanPct).toBeGreaterThan(actual.meanPct * 1.5);
    const def = expectedDamage(live, ME0, 'Moonblast', A);
    const blade = run(live, {type: 'MoveUsed', side: 'opp', species: 'Aegislash', move: 'Iron Head', target: 'Kingambit'});
    expect(expectedDamage(blade, ME0, 'Moonblast', A).meanPct).toBeGreaterThan(def.meanPct);
  });
});

describe('Palafin', () => {
  const s = initBattle({me: mySets, opp: ['Palafin', 'Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Kingambit']});
  it('becomes Hero after it leaves the field and stays Hero when it returns', () => {
    const out = run(leads(s, 'Palafin', 'Garchomp'), {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Palafin'});
    expect(out.sides.opp.team[0].form).toBe('Palafin-Hero');
    const back = run(out, {type: 'SwitchedIn', side: 'opp', species: 'Palafin', replaces: 'Garchomp'});
    expect(back.sides.opp.team[0].form).toBe('Palafin-Hero');
    expect(usageFor('Palafin-Hero')).toBeDefined();
    expect(bulkFor('Palafin-Hero', undefined, 'Physical').lowConfidence).toBe(false);
  });
  it('Hero hits much harder than Zero', () => {
    const out = run(leads(s, 'Palafin', 'Garchomp'), {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Palafin'});
    const zero = expectedDamage(s, A, 'Wave Crash', KING);
    const hero = expectedDamage(out, A, 'Wave Crash', KING);
    expect(hero.meanPct).toBeGreaterThan(zero.meanPct);
  });
});

describe('unknown species', () => {
  const s = initBattle({me: mySets, opp: ['Zzzmon', 'Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Kingambit']});
  it('falls back to default mode with flags and a warning', () => {
    const r = initInference(s);
    const m = r.inference.opp[0];
    expect(m.mode).toBe('default');
    expect(m.flags).toContain('UnknownSpecies');
    expect(m.candidates.length).toBe(3);
    expect(r.warnings.some(w => w.code === 'UnknownEntity' && w.index === 0)).toBe(true);
  });
  it('queries about it never throw and return zeros or warnings', () => {
    const a = expectedDamage(s, A, 'Earthquake', KING);
    const d = expectedDamage(s, ME0, 'Moonblast', A);
    const o = outspeedProb(s, 0, ME0);
    for (const x of [a, d]) expect(Number.isFinite(x.meanPct)).toBe(true);
    expect(o.oppFirst + o.tie + o.oppSecond).toBeCloseTo(1, 9);
    expect(candidatesOf(s, 0).length).toBe(3);
  });
});

const OPP6 = (a: string) => [a, 'Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Kingambit'];

describe('Mimikyu Disguise', () => {
  const s0 = initBattle({me: mySets, opp: OPP6('Mimikyu')});
  const live = leads(s0, 'Mimikyu', 'Garchomp');
  const hit = [{type: 'MoveUsed', side: 'me', species: 'Whimsicott', move: 'Moonblast', target: 'Mimikyu'}, {type: 'HpChanged', side: 'opp', species: 'Mimikyu', hpPct: 87}];
  it('an intact Disguise absorbs the first hit: a 1/8 chip and a warning', () => {
    const q = expectedDamage(live, ME0, 'Moonblast', A);
    expect(q.meanPct).toBe(12.5);
    expect(q.koProb).toBe(0);
    expect(q.warnings[0].code).toBe('DisguiseIntact');
  });
  it('the first damaging hit breaks it, and damage evidence ignores that chip', () => {
    const before = initInference(live).inference.opp[0].candidates;
    const s = run(live, ...hit);
    expect(s.sides.opp.team[0].form).toBe('Mimikyu-Busted');
    expect(inf(s, 0).candidates).toEqual(before);
    const q = expectedDamage(s, ME0, 'Moonblast', A);
    expect(q.warnings).toEqual([]);
    expect(q.meanPct).toBeGreaterThan(12.5);
  });
  it('an HP drop with no hit behind it does not break it', () => {
    const s = run(live, {type: 'TurnEnded'}, {type: 'HpChanged', side: 'opp', species: 'Mimikyu', hpPct: 90});
    expect(s.sides.opp.team[0].form).toBeUndefined();
  });
  it('a broken Disguise stays broken after a switch', () => {
    const s = run(live, ...hit, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Mimikyu'}, {type: 'SwitchedIn', side: 'opp', species: 'Mimikyu', replaces: 'Garchomp'});
    expect(s.sides.opp.team[0].form).toBe('Mimikyu-Busted');
  });
});

describe('Morpeko Hunger Switch', () => {
  const live = leads(initBattle({me: mySets, opp: OPP6('Morpeko')}), 'Morpeko', 'Garchomp');
  it('flips every turn end and resets when it leaves the field', () => {
    const t1 = run(live, {type: 'TurnEnded'});
    expect(t1.sides.opp.team[0].form).toBe('Morpeko-Hangry');
    expect(run(t1, {type: 'TurnEnded'}).sides.opp.team[0].form).toBeUndefined();
    const out = run(t1, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', replaces: 'Morpeko'});
    expect(out.sides.opp.team[0].form).toBeUndefined();
  });
  it('Aura Wheel is calculated as whichever Morpeko type hits harder', () => {
    const t = {side: 'me', idx: 3} as const; // Sneasler: Dark is resisted, Electric is not
    const fullBelly = expectedDamage(live, A, 'Aura Wheel', t, {forms: 'actual'});
    const hangry = expectedDamage(run(live, {type: 'TurnEnded'}), A, 'Aura Wheel', t, {forms: 'actual'});
    expect(fullBelly.meanPct).not.toBeCloseTo(hangry.meanPct, 3);
    expect(expectedDamage(live, A, 'Aura Wheel', t).meanPct).toBeGreaterThanOrEqual(Math.max(fullBelly.meanPct, hangry.meanPct) - 1e-9);
  });
});

describe('Castform Forecast', () => {
  const live = leads(initBattle({me: mySets, opp: OPP6('Castform')}), 'Castform', 'Garchomp');
  it('follows the weather and returns to normal when it ends', () => {
    const sun = run(live, {type: 'FieldChanged', kind: 'weather', value: 'sun'});
    expect(sun.sides.opp.team[0].form).toBe('Castform-Sunny');
    const rain = run(sun, {type: 'FieldChanged', kind: 'weather', value: 'rain'});
    expect(rain.sides.opp.team[0].form).toBe('Castform-Rainy');
    let end = rain;
    for (let i = 0; i < 8; i++) end = run(end, {type: 'TurnEnded'});
    expect(end.sides.opp.team[0].form).toBeUndefined();
  });
  it('enters in the weather forme and reverts on switch-out', () => {
    const sun = run(initBattle({me: mySets, opp: OPP6('Castform')}), {type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit'},
      {type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar'},
      {type: 'FieldChanged', kind: 'weather', value: 'sun'}, {type: 'SwitchedIn', side: 'opp', species: 'Castform', replaces: 'Garchomp'});
    expect(sun.sides.opp.team[0].form).toBe('Castform-Sunny');
    const out = run(sun, {type: 'SwitchedIn', side: 'opp', species: 'Garchomp', replaces: 'Castform'});
    expect(out.sides.opp.team[0].form).toBeUndefined();
  });
});

describe('cosmetic formes, Illusion and gendered Megas', () => {
  it('cosmetic formes use the base species usage', () => {
    for (const [f, b] of [['Vivillon-Fancy', 'Vivillon'], ['Squawkabilly-Blue', 'Squawkabilly'], ['Maushold-Four', 'Maushold'], ['Polteageist-Antique', 'Polteageist'], ['Sinistcha-Masterpiece', 'Sinistcha']]) {
      expect(usageFor(f)).toBeDefined();
      expect(usageFor(f)).toBe(usageFor(b));
    }
  });
  it('Zoroark is flagged IllusionPossible', () => {
    const s = initBattle({me: mySets, opp: OPP6('Zoroark-Hisui')});
    expect(initInference(s).inference.opp[0].flags).toContain('IllusionPossible');
    expect(initInference(s).inference.opp[1].flags).not.toContain('IllusionPossible');
  });
  it('the female Meowstic has its own Mega source, and Aegislash-Both resolves', () => {
    expect(usageSources('Meowstic-F').some(x => (x.entry as unknown as {species: string}).species === 'Meowstic-F-Mega')).toBe(true);
    expect(usageFor('Aegislash-Both')).toBeDefined();
  });
});
