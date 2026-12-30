import {describe, expect, it} from 'vitest';
import {lookupAbility, lookupItem, lookupMove} from '../../src/dex';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ACCURACY_PCT} from '../../src/turn/accuracy.gen';
import * as T from '../../src/turn/movedata';

const ids = (s: ReadonlySet<string> | Record<string, unknown>): string[] => (s instanceof Set ? [...s] : Object.keys(s));
const moveTables: Record<string, string[]> = {
  SELF_MOVES: ids(T.SELF_MOVES), SIDE_MOVES: ids(T.SIDE_MOVES), FIELD_MOVES: ids(T.FIELD_MOVES), ALLY_ONLY: ids(T.ALLY_ONLY),
  ALLY_OPTIONAL: ids(T.ALLY_OPTIONAL), REDIRECT: ids(T.REDIRECT), GUARDS: ids(T.GUARDS), SPEED_CONTROL: ids(T.SPEED_CONTROL),
  CHARGE_MOVES: ids(T.CHARGE_MOVES), STATUS_VALUE: ids(T.STATUS_VALUE), STALL_MOVES: ids(T.STALL_MOVES),
  IGNORE_REDIRECT_MOVES: ids(T.IGNORE_REDIRECT_MOVES),
};
const abilityTables: Record<string, string[]> = {
  FLINCH_IMMUNE: ids(T.FLINCH_IMMUNE), PRIORITY_BLOCKERS: ids(T.PRIORITY_BLOCKERS), REDIRECT_IMMUNE: ids(T.REDIRECT_IMMUNE),
  POWDER_IMMUNE: ids(T.POWDER_IMMUNE), BYPASS_PROTECT: ids(T.BYPASS_PROTECT),
  FIELD_SETTERS: ids(T.FIELD_SETTERS), MEGA_SOL: ids(T.MEGA_SOL),
};

describe('move tables (M7 step 3)', () => {
  for (const [name, keys] of Object.entries(moveTables)) {
    it(`every ${name} key is in gen 0 or in MISSING_IN_GEN0.moves`, () => {
      const unknown = keys.filter(k => !lookupMove(k) && !T.MISSING_IN_GEN0.moves.includes(k));
      expect(unknown).toEqual([]);
    });
  }
  for (const [name, keys] of Object.entries(abilityTables)) {
    it(`every ${name} key is in gen 0 or in MISSING_IN_GEN0.abilities`, () => {
      const unknown = keys.filter(k => !lookupAbility(k) && !T.MISSING_IN_GEN0.abilities.map(a => a).includes(k.toLowerCase().replace(/[^a-z]/g, '')));
      expect(unknown).toEqual([]);
    });
  }
  it('every MISSING_IN_GEN0 name is really absent from gen 0', () => {
    expect(T.MISSING_IN_GEN0.moves.filter(m => lookupMove(m))).toEqual([]);
    expect(T.MISSING_IN_GEN0.abilities.filter(a => lookupAbility(a))).toEqual([]);
    expect(T.MISSING_IN_GEN0.items.filter(i => lookupItem(i))).toEqual([]);
  });
  it('Piercing Drill is an ability in gen 0', () => {
    expect(lookupAbility('Piercing Drill')).toBeTruthy();
  });
  it('accuracy values are fractions below 1, and unlisted moves count 1', () => {
    for (const [k, v] of Object.entries(ACCURACY_PCT)) expect(v > 0 && v < 100, k).toBe(true);
    expect(T.accuracyOf('Thunder')).toBe(0.7);
    expect(T.accuracyOf('Moonblast')).toBe(1);
  });
});

describe('accuracy from the data (M7c C1)', () => {
  const sim = JSON.parse(readFileSync(join(__dirname, '../../data/sim-mechanics.json'), 'utf8')).moves as Record<string, {accuracy?: number | true; hooks?: string[]}>;
  it('cov:accuracy every move accuracy equals the data (Champions values first)', () => {
    const wrong: string[] = [];
    for (const [id, m] of Object.entries(sim)) {
      const want = typeof m.accuracy === 'number' ? m.accuracy / 100 : 1;
      if (T.accuracyOf(id) !== want) wrong.push(`${id}: ${T.accuracyOf(id)} != ${want}`);
    }
    expect(wrong).toEqual([]);
  });
  it('cov:accuracy Rock Slide is 95% in Champions (Showdown base is 90), and the moves the hand table lacked are in', () => {
    expect(T.accuracyOf('Rock Slide')).toBe(0.95);
    for (const [m, a] of [['Draco Meteor', 0.9], ['Blizzard', 0.7], ['Rock Tomb', 0.95], ['Make It Rain', 0.95], ['Dragon Tail', 0.9], ['Poltergeist', 0.9], ['High Horsepower', 0.95], ['Fly', 0.95]] as const) {
      expect(T.accuracyOf(m), m).toBe(a);
    }
  });
  it('cov:accuracy-weather Thunder and Hurricane: 1 in rain, 0.5 in sun, 0.7 otherwise; Blizzard 1 in snow', () => {
    for (const m of ['Thunder', 'Hurricane']) {
      expect(T.accuracyOf(m, {weather: 'Rain'}), m).toBe(1);
      expect(T.accuracyOf(m, {weather: 'Heavy Rain'}), m).toBe(1);
      expect(T.accuracyOf(m, {weather: 'Sun'}), m).toBe(0.5);
      expect(T.accuracyOf(m, {weather: 'Harsh Sunshine'}), m).toBe(0.5);
      expect(T.accuracyOf(m, {weather: 'Sand'}), m).toBe(0.7);
      expect(T.accuracyOf(m), m).toBe(0.7);
    }
    expect(T.accuracyOf('Blizzard', {weather: 'Snow'})).toBe(1);
    expect(T.accuracyOf('Blizzard', {weather: 'Rain'})).toBe(0.7);
  });
  it('every weather-accuracy move has an onModifyMove hook in the data', () => {
    for (const id of Object.keys(T.WEATHER_ACCURACY)) expect(sim[id].hooks, id).toContain('onModifyMove');
  });
  it('cov:accuracy-weather `accuracy: true` moves return 1 (No Guard is a resolver rule)', () => {
    expect(T.accuracyOf('Swift')).toBe(1);
    expect(T.accuracyOf('Aerial Ace')).toBe(1);
  });
});

describe('move tables, targets', () => {
  it('targetClass for sample moves', () => {
    const c = T.targetClass;
    expect(c('Heat Wave')).toBe('spreadFoes');
    expect(c('Earthquake')).toBe('spreadAll');
    expect(c('Tailwind')).toBe('side');
    expect(c('Trick Room')).toBe('field');
    expect(c('Helping Hand')).toBe('ally');
    expect(c('Pollen Puff')).toBe('allyOptional');
    expect(c('Moonblast')).toBe('foe');
    expect(c('Protect')).toBe('self');
    expect(c('Follow Me')).toBe('self');
    expect(c('Wide Guard')).toBe('side');
    expect(c('Will-O-Wisp')).toBe('foe');
    expect(c('Not A Real Move')).toBe('foe');
  });
});
