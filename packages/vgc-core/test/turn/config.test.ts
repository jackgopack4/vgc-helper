import {describe, expect, it} from 'vitest';
import {TURN_CONFIG, TURN_PROFILES, resolveTurnConfig, withTurnConfig} from '../../src/turn/config';
import {LEVELS} from '../../src/turn/types';

describe('turn config (M7 step 3)', () => {
  it('prior sums to 1 and Advanced is not implemented', () => {
    const p = TURN_CONFIG.prior;
    expect(p.beginner + p.intermediate + p.advanced).toBeCloseTo(1, 12);
    expect(TURN_CONFIG.levels.advanced.implemented).toBe(false);
    expect(LEVELS).toEqual(['beginner', 'intermediate', 'advanced']);
  });
  it('withTurnConfig returns the defaults object for no override', () => {
    expect(withTurnConfig().config).toBe(TURN_CONFIG);
  });
  it('merges a deep partial and leaves the defaults unchanged', () => {
    const snap = JSON.stringify(TURN_CONFIG);
    const r = withTurnConfig({levels: {beginner: {temperature: 30, features: {ko: 5}}}, value: {ko: 50}, mode: {kind: 'fixed', level: 'beginner'}});
    expect(r.warnings).toEqual([]);
    expect(r.config.levels.beginner.temperature).toBe(30);
    expect(r.config.levels.beginner.features.ko).toBe(5);
    expect(r.config.levels.beginner.features.damage).toBe(1);
    expect(r.config.value.ko).toBe(50);
    expect(r.config.mode).toEqual({kind: 'fixed', level: 'beginner'});
    expect(JSON.stringify(TURN_CONFIG)).toBe(snap);
  });
  it('rejects a negative weight, a bad type and an unknown key with BadConfig', () => {
    const r = withTurnConfig({value: {ko: -1}, search: {maxPairs: Number.NaN}, view: 'sideways' as never, nope: 1} as never);
    expect(r.config.value.ko).toBe(TURN_CONFIG.value.ko);
    expect(r.config.search.maxPairs).toBe(TURN_CONFIG.search.maxPairs);
    expect(r.config.view).toBe('worst');
    expect(r.warnings.map(w => w.code)).toEqual(['BadConfig', 'BadConfig', 'BadConfig', 'BadConfig']);
  });
  it('no profile gives the cli caps', () => {
    const s = resolveTurnConfig().config.search;
    for (const [k, v] of Object.entries(TURN_PROFILES.cli)) expect((s as unknown as Record<string, number>)[k]).toBe(v);
  });
  it('profile device applies its caps, and an explicit value beats the profile', () => {
    const d = resolveTurnConfig({profile: 'device'}).config.search;
    for (const [k, v] of Object.entries(TURN_PROFILES.device)) expect((d as unknown as Record<string, number>)[k]).toBe(v);
    const e = resolveTurnConfig({profile: 'device', config: {search: {maxPairs: 77}}}).config.search;
    expect(e.maxPairs).toBe(77);
    expect(e.maxMyJoints).toBe(TURN_PROFILES.device.maxMyJoints);
  });
});
