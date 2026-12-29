import {describe, expect, it} from 'vitest';
import {PREVIEW_CONFIG, PREVIEW_PROFILES, withPreviewConfig} from '../../src';

describe('withPreviewConfig', () => {
  it('returns the default object for no override', () => {
    const r = withPreviewConfig();
    expect(r.config).toBe(PREVIEW_CONFIG);
    expect(r.warnings).toEqual([]);
  });
  it('merges a deep partial', () => {
    const r = withPreviewConfig({weights: {coverage: 2}, exposure: {maxShare: 0}});
    expect(r.config.weights).toEqual({...PREVIEW_CONFIG.weights, coverage: 2});
    expect(r.config.exposure).toEqual({...PREVIEW_CONFIG.exposure, maxShare: 0});
    expect(r.config.koBlend).toBe(PREVIEW_CONFIG.koBlend);
    expect(r.warnings).toEqual([]);
    expect(PREVIEW_CONFIG.weights.coverage).toBe(1);
  });
  it('keeps the default and warns for a negative or non-finite number', () => {
    for (const bad of [-1, NaN, Infinity, 'x' as unknown as number]) {
      const r = withPreviewConfig({weights: {synergy: bad}});
      expect(r.config.weights.synergy).toBe(PREVIEW_CONFIG.weights.synergy);
      expect(r.warnings.map(w => w.code)).toEqual(['BadConfig']);
    }
  });
  it('warns on an unknown key and does not throw on junk', () => {
    expect(withPreviewConfig({nope: 1} as never).warnings[0].code).toBe('BadConfig');
    expect(() => withPreviewConfig({weights: 5} as never)).not.toThrow();
    expect(withPreviewConfig({weights: 5} as never).config.weights).toEqual(PREVIEW_CONFIG.weights);
  });
  it('accepts extra reliability entries', () => {
    const r = withPreviewConfig({reliability: {flareblitz: 0.9}});
    expect(r.config.reliability.flareblitz).toBe(0.9);
    expect(r.config.reliability.suckerpunch).toBe(0.8);
    expect(r.warnings).toEqual([]);
  });
});

describe('PREVIEW_PROFILES', () => {
  it('cli equals the default; device is smaller', () => {
    expect(PREVIEW_PROFILES.cli).toEqual({candidateCap: PREVIEW_CONFIG.candidateCap, oppMoves: PREVIEW_CONFIG.oppMoves});
    expect(PREVIEW_PROFILES.device.candidateCap).toBeLessThan(PREVIEW_PROFILES.cli.candidateCap);
    expect(PREVIEW_PROFILES.device.oppMoves).toBeLessThan(PREVIEW_PROFILES.cli.oppMoves);
  });
});
