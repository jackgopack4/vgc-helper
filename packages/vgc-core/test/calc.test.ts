import {describe, it, expect, beforeEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {toRolls} from '../src/calc/damage';
import {calcDamage, calcStats, resetCalcStats, clearCalcCache, CalcInputError, type CalcMon, type FieldState} from '../src';

const garchomp: CalcMon = {species: 'Garchomp', nature: 'Jolly', ability: 'Rough Skin', statPoints: {atk: 32, spe: 32, hp: 2}};
const primarina: CalcMon = {species: 'Primarina', nature: 'Modest', ability: 'Torrent', statPoints: {spa: 32, hp: 32, spe: 2}};
const rillaboom: CalcMon = {species: 'Rillaboom', nature: 'Adamant', ability: 'Grassy Surge', statPoints: {atk: 32, hp: 32, spe: 2}};
const incineroar: CalcMon = {species: 'Incineroar', nature: 'Careful', ability: 'Blaze', statPoints: {hp: 32, spd: 32, def: 2}};

const me = {attackerSide: 'me' as const};
const dmg = (a: CalcMon, mv: string, d: CalcMon, f?: FieldState, o: Partial<Parameters<typeof calcDamage>[4]> = {}) =>
  calcDamage(a, mv, d, f, {...me, ...o});
/** Ratio of max damage with the change to without. Pure relations, independent of absolute numbers. */
const ratio = (a: CalcMon, mv: string, d: CalcMon, f: FieldState | undefined, o?: any, base?: {a?: CalcMon; d?: CalcMon; f?: FieldState; o?: any}) =>
  dmg(a, mv, d, f, o).max / dmg(base?.a ?? a, mv, base?.d ?? d, base?.f, base?.o ?? o).max;

beforeEach(() => { clearCalcCache(); resetCalcStats(); });

describe('calcDamage basics', () => {
  it('returns a sane result', () => {
    const r = dmg(garchomp, 'Dragon Claw', incineroar);
    expect(r.max).toBeGreaterThanOrEqual(r.min);
    expect(r.min).toBeGreaterThan(0);
    expect(r.maxPct).toBeCloseTo((r.max / r.defenderMaxHp) * 100, 0);
    expect(r.desc).toContain('Dragon Claw');
  });
  it('returns 16 ascending rolls that match min and max', () => {
    const r = dmg(garchomp, 'Dragon Claw', incineroar);
    expect(r.rolls).toHaveLength(16);
    expect([...r.rolls].sort((x, y) => x - y)).toEqual(r.rolls);
    expect(r.rolls[0]).toBe(r.min);
    expect(r.rolls[15]).toBe(r.max);
  });
  it('toRolls handles scalar, flat and per-hit input', () => {
    expect(toRolls(7)).toEqual([7]);
    expect(toRolls([1, 2, 3])).toEqual([1, 2, 3]);
    expect(toRolls([[1, 2], [10, 20]])).toEqual([11, 22]);
  });
  it('status moves do no damage', () => {
    expect(dmg(garchomp, 'Protect', incineroar).max).toBe(0);
    expect(dmg(garchomp, 'Protect', incineroar).rolls).toEqual([0]);
  });
  it('throws CalcInputError on unknown names', () => {
    expect(() => dmg({species: 'Missingno'}, 'Dragon Claw', incineroar)).toThrow(CalcInputError);
    expect(() => dmg(garchomp, 'Flarebomb Supreme', incineroar)).toThrow(CalcInputError);
    expect(() => dmg({...garchomp, item: 'Fake Item'}, 'Dragon Claw', incineroar)).toThrow(CalcInputError);
  });
});

describe('doubles modifiers', () => {
  const near = (v: number, target: number, tol = 0.03) => expect(Math.abs(v - target)).toBeLessThanOrEqual(tol);
  it('spread move: 0.75 with two targets, none with one', () => {
    near(ratio(garchomp, 'Rock Slide', incineroar, undefined, {targets: 2}, {o: {targets: 1}}), 0.75);
  });
  it('Reflect halves-ish physical (2732/4096) but not special', () => {
    const f: FieldState = {sides: {opp: {reflect: true}}};
    near(ratio(garchomp, 'Dragon Claw', incineroar, f, undefined, {f: undefined}), 0.667);
    near(ratio(primarina, 'Moonblast', incineroar, f, undefined, {f: undefined}), 1.0, 0.001);
  });
  it('Light Screen cuts special but not physical', () => {
    const f: FieldState = {sides: {opp: {lightScreen: true}}};
    near(ratio(primarina, 'Moonblast', incineroar, f, undefined, {f: undefined}), 0.667);
    near(ratio(garchomp, 'Dragon Claw', incineroar, f, undefined, {f: undefined}), 1.0, 0.001);
  });
  it('Aurora Veil cuts both', () => {
    const f: FieldState = {sides: {opp: {auroraVeil: true}}};
    near(ratio(primarina, 'Moonblast', incineroar, f, undefined, {f: undefined}), 0.667);
    near(ratio(garchomp, 'Dragon Claw', incineroar, f, undefined, {f: undefined}), 0.667);
  });
  it('screens on my own side do not protect the opponent', () => {
    const f: FieldState = {sides: {me: {reflect: true}}};
    near(ratio(garchomp, 'Dragon Claw', incineroar, f, undefined, {f: undefined}), 1.0, 0.001);
  });
  it('the screens follow the side when the opponent attacks', () => {
    const f: FieldState = {sides: {me: {reflect: true}}};
    const withScreen = calcDamage(garchomp, 'Dragon Claw', incineroar, f, {attackerSide: 'opp'}).max;
    const without = calcDamage(garchomp, 'Dragon Claw', incineroar, undefined, {attackerSide: 'opp'}).max;
    near(withScreen / without, 0.667);
  });
  it('Helping Hand is x1.5', () => {
    near(ratio(garchomp, 'Dragon Claw', incineroar, {sides: {me: {helpingHand: true}}}, undefined, {f: undefined}), 1.5);
  });
  it('Friend Guard on the defender side is x0.75', () => {
    near(ratio(garchomp, 'Dragon Claw', incineroar, {sides: {opp: {friendGuard: true}}}, undefined, {f: undefined}), 0.75);
  });
  it('weather: Rain boosts Water x1.5 and Sun halves it', () => {
    near(ratio(primarina, 'Hydro Pump', incineroar, {weather: 'rain'}, undefined, {f: undefined}), 1.5);
    near(ratio(primarina, 'Hydro Pump', incineroar, {weather: 'sun'}, undefined, {f: undefined}), 0.5);
  });
  it('terrain: Grassy boosts a grounded Grass attacker x1.3', () => {
    near(ratio(rillaboom, 'Wood Hammer', incineroar, {terrain: 'grassy'}, undefined, {f: undefined}), 1.3);
  });
  it('burn halves physical damage', () => {
    near(ratio({...garchomp, status: 'brn'}, 'Dragon Claw', incineroar, undefined, undefined, {a: garchomp}), 0.5);
  });
  it('a -1 Attack stage (Intimidate) is about x2/3', () => {
    near(ratio({...garchomp, boosts: {atk: -1}}, 'Dragon Claw', incineroar, undefined, undefined, {a: garchomp}), 0.667);
  });
  it('a critical hit is x1.5', () => {
    near(ratio(garchomp, 'Dragon Claw', incineroar, undefined, {isCrit: true}, {o: {}}), 1.5);
  });
  it('current HP drives the KO chance but not the percent of max HP', () => {
    const full = dmg(garchomp, 'Dragon Claw', incineroar);
    const low = dmg(garchomp, 'Dragon Claw', {...incineroar, hpPct: 10});
    expect(low.maxPct).toBe(full.maxPct);
    expect(low.koChance).toEqual({n: 1, pct: 100});
    expect(full.koChance.n).toBeGreaterThanOrEqual(2);
  });
});

describe('memoization', () => {
  it('computes once for identical inputs and counts hits', () => {
    dmg(garchomp, 'Dragon Claw', incineroar);
    dmg(garchomp, 'Dragon Claw', incineroar);
    dmg({...garchomp}, 'dragon claw', {...incineroar});
    expect(calcStats()).toEqual({calls: 3, hits: 2, computed: 1});
  });
  it('recomputes when the field or state changes', () => {
    dmg(garchomp, 'Dragon Claw', incineroar);
    dmg(garchomp, 'Dragon Claw', incineroar, {weather: 'rain'});
    dmg(garchomp, 'Dragon Claw', {...incineroar, hpPct: 50});
    expect(calcStats().computed).toBe(3);
  });
});

describe('known upstream calc bugs (marked it.fails until fixed upstream)', () => {
  // smogon/damage-calc#877: Flash Fire activation does not change Heat Wave damage.
  it.fails('#877 Flash Fire boost applies when active', () => {
    const heatran: CalcMon = {species: 'Heatran', ability: 'Flash Fire', nature: 'Modest', statPoints: {spa: 32}};
    const off = dmg({...heatran, abilityOn: false}, 'Heat Wave', incineroar).max;
    const on = dmg({...heatran, abilityOn: true}, 'Heat Wave', incineroar).max;
    expect(on).toBeGreaterThan(off);
  });
  // smogon/damage-calc#861: an intact Disguise should stop the hit.
  it.fails('#861 Disguise blocks the first hit', () => {
    const r = dmg(garchomp, 'Earthquake', {species: 'Mimikyu', ability: 'Disguise'}, undefined, {targets: 1});
    expect(r.max).toBe(0);
  });
  // smogon/damage-calc#860: Mimicry should give Fairy typing under Misty Terrain (STAB on Fairy moves).
  it.fails('#860 Mimicry changes type in terrain', () => {
    const stunfisk: CalcMon = {species: 'Stunfisk-Galar', nature: 'Modest', statPoints: {spa: 32}};
    const f: FieldState = {terrain: 'misty'};
    const mimicry = dmg({...stunfisk, ability: 'Mimicry'}, 'Dazzling Gleam', incineroar, f, {targets: 1}).max;
    const plain = dmg({...stunfisk, ability: 'Static'}, 'Dazzling Gleam', incineroar, f, {targets: 1}).max;
    expect(mimicry / plain).toBeGreaterThan(1.4);
  });
  // smogon/damage-calc#859: in-game max for Pyroar-Mega Fire Fang vs Raichu-Alola is 100, the calc gives 102.
  // The report rests on one secondary source, so this may be wrong upstream. Tracks the discrepancy only.
  it.fails('#859 Fire Mane matches the in-game maximum', () => {
    const r = dmg(
      {species: 'Pyroar-Mega', ability: 'Fire Mane', item: 'Pyroarite', nature: 'Hardy'},
      'Fire Fang',
      {species: 'Raichu-Alola', ability: 'Surge Surfer', nature: 'Hardy'},
      undefined, {targets: 1},
    );
    expect(r.max).toBe(100);
  });
});

describe('immunities', () => {
  it('returns zero damage for an immune target', () => {
    const r = dmg(garchomp, 'Earthquake', {species: 'Pelipper', ability: 'Drizzle'}, undefined, {targets: 1});
    expect(r.max).toBe(0);
    expect(r.koChance).toEqual({n: 0, pct: 0});
  });
  it('Flash Fire defender is immune to Fire moves', () => {
    const arcanine: CalcMon = {species: 'Arcanine', ability: 'Flash Fire'};
    expect(dmg({species: 'Charizard', nature: 'Modest', statPoints: {spa: 32}}, 'Flamethrower', arcanine).max).toBe(0);
  });
});

describe('calc regression cases', () => {
  const cases = JSON.parse(readFileSync(resolve(__dirname, '../../../fixtures/calc-cases/cases.json'), 'utf8')) as any[];
  it('has at least 20 cases', () => expect(cases.length).toBeGreaterThanOrEqual(20));
  for (const c of cases) {
    it(c.name, () => {
      const r = calcDamage(c.attacker, c.move, c.defender, c.field, c.opts);
      expect({min: r.min, max: r.max, koChance: r.koChance, defenderMaxHp: r.defenderMaxHp}).toEqual(c.expected);
    });
  }
});
