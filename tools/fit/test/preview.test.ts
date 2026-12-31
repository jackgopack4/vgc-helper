import {describe, expect, it} from 'vitest';
import {PREVIEW_CONFIG} from '../../../packages/vgc-core/src';
import {bestPreviewTau, leadLogLikelihood, type PreviewScore} from '../preview';
import {GROUP4_START, previewConfigOfPoint} from '../search';

describe('S7 preview scoring', () => {
  it('sums the softmax probability of every option with the real lead pair', () => {
    expect(leadLogLikelihood({scores: [1, 1, 1, 1], hit: [true, true, false, false]}, 1)).toBeCloseTo(Math.log(0.5), 12);
    expect(leadLogLikelihood({scores: [1, 0], hit: [false, true]}, 1)).toBeCloseTo(-Math.log(1 + Math.E), 12);
  });

  it('skips a side without two leads when it fits the temperature', () => {
    const side = (lead?: PreviewScore['lead']): PreviewScore =>
      ({replay: 'a', side: 'p1', winner: true, split: 'fit', ...(lead ? {lead} : {}), overlap: 1, leadTop1: false, leadTop3: false});
    const r = bestPreviewTau([side({scores: [3, 0], hit: [true, false]}), side()]);
    expect(r.tau).toBeCloseTo(0.02, 9);
  });

  it('gives the default config at the start point', () => {
    const c = previewConfigOfPoint(GROUP4_START);
    expect(c.weights).toEqual(PREVIEW_CONFIG.weights);
    expect(c.oppWeights).toEqual({usageBlend: PREVIEW_CONFIG.oppWeights.usageBlend});
    expect([c.leadWeight, c.backWeight]).toEqual([PREVIEW_CONFIG.leadWeight, PREVIEW_CONFIG.backWeight]);
  });
});
