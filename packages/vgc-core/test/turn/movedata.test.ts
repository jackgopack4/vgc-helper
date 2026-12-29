import {describe, expect, it} from 'vitest';
import {lookupAbility, lookupItem, lookupMove} from '../../src/dex';
import * as T from '../../src/turn/movedata';

const ids = (s: ReadonlySet<string> | Record<string, unknown>): string[] => (s instanceof Set ? [...s] : Object.keys(s));
const moveTables: Record<string, string[]> = {
  SELF_MOVES: ids(T.SELF_MOVES), SIDE_MOVES: ids(T.SIDE_MOVES), FIELD_MOVES: ids(T.FIELD_MOVES), ALLY_ONLY: ids(T.ALLY_ONLY),
  ALLY_OPTIONAL: ids(T.ALLY_OPTIONAL), REDIRECT: ids(T.REDIRECT), GUARDS: ids(T.GUARDS), SPEED_CONTROL: ids(T.SPEED_CONTROL),
  CHARGE_MOVES: ids(T.CHARGE_MOVES), ACCURACY: ids(T.ACCURACY), STATUS_VALUE: ids(T.STATUS_VALUE), STALL_MOVES: ids(T.STALL_MOVES),
  IGNORE_REDIRECT_MOVES: ids(T.IGNORE_REDIRECT_MOVES),
};
const abilityTables: Record<string, string[]> = {
  FLINCH_IMMUNE: ids(T.FLINCH_IMMUNE), PRIORITY_BLOCKERS: ids(T.PRIORITY_BLOCKERS), REDIRECT_IMMUNE: ids(T.REDIRECT_IMMUNE),
  POWDER_IMMUNE: ids(T.POWDER_IMMUNE), BYPASS_PROTECT: ids(T.BYPASS_PROTECT), BYPASS_QUICK_GUARD: ids(T.BYPASS_QUICK_GUARD),
  MEGA_WEATHER: ids(T.MEGA_WEATHER),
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
    for (const [k, v] of Object.entries(T.ACCURACY)) expect(v > 0 && v <= 1, k).toBe(true);
    expect(T.accuracyOf('Thunder')).toBe(0.7);
    expect(T.accuracyOf('Moonblast')).toBe(1);
  });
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
