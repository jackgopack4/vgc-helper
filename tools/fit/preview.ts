/** Preview scoring for S7 group 4: one matrix per side and `usageBlend`, then any other weight is a re-ranking with no calc. */
import {selectPreview, type PreviewConfigOverride, type PreviewMatrix} from '../../packages/vgc-core/src';
import {withPreviewConfig} from '../../packages/vgc-core/src/preview/config';
import {rankWith, scoreAllOptions} from '../../packages/vgc-core/src/preview/rank';
import {parseReplay} from '../replay/parse';
import {revealedBring} from '../cli/eval-replays';
import {logSumExp, type Fixture, type Split} from './lib';

export interface PreviewSide {
  replay: string;
  side: 'p1' | 'p2';
  winner: boolean;
  split: Split;
  matrix: PreviewMatrix;
  /** Team indices that entered the field, and the two leads. */
  bring: number[];
  leads: number[];
}

export function previewSides(fixtures: readonly Fixture[], config?: PreviewConfigOverride): PreviewSide[] {
  return fixtures.flatMap(f => {
    const r = parseReplay(f.log, {id: f.id});
    if (!r.sheets) return [];
    return (['p1', 'p2'] as const).flatMap(side => {
      const foe = r.sheets![side === 'p1' ? 'p2' : 'p1'];
      const {bring, leads} = revealedBring(r, side);
      const {matrix, options} = selectPreview(
        {me: r.sheets![side].sets, opp: foe.sets.map(s => s.species), oppSheets: foe.opp}, config ? {config} : {},
      );
      if (!options.length || !bring.length) return [];
      return [{replay: f.id, side, winner: r.winner === side, split: f.split, matrix, bring, leads}];
    });
  });
}

export interface PreviewScore {
  replay: string;
  side: 'p1' | 'p2';
  winner: boolean;
  split: Split;
  /** Score of every option, and whether its lead pair is the real one. Absent when two leads were not seen. */
  lead?: {scores: number[]; hit: boolean[]};
  overlap: number;
  leadTop1: boolean;
  leadTop3: boolean;
}

export function scorePreview(s: PreviewSide, config?: PreviewConfigOverride): PreviewScore {
  const cfg = withPreviewConfig(config).config;
  const {options} = rankWith(s.matrix, cfg, 3);
  const same = (lead2: readonly number[]) => s.leads.length === 2 && s.leads.every(i => lead2.includes(i));
  const all = s.leads.length === 2 ? scoreAllOptions(s.matrix, cfg) : undefined;
  return {
    replay: s.replay, side: s.side, winner: s.winner, split: s.split,
    ...(all ? {lead: {scores: all.map(o => o.score), hit: all.map(o => same(o.lead2))}} : {}),
    overlap: s.bring.filter(i => options[0].bring4.includes(i)).length / s.bring.length,
    leadTop1: same(options[0].lead2),
    leadTop3: options.some(o => same(o.lead2)),
  };
}

/** log P(the real lead pair) under softmax(option score / tau), summed over every bring-4 with those leads. */
export function leadLogLikelihood(lead: NonNullable<PreviewScore['lead']>, tau: number): number {
  const all = lead.scores.map(x => x / tau);
  return logSumExp(all.filter((_, i) => lead.hit[i])) - logSumExp(all);
}

/** 61 temperatures a constant ratio apart, 0.02 to 20: option scores are a few units. */
export const PREVIEW_TAUS: readonly number[] = Array.from({length: 61}, (_, i) => 0.02 * Math.pow(1000, i / 60));

export function bestPreviewTau(scores: readonly PreviewScore[]): {tau: number; ll: number} {
  const leads = scores.flatMap(s => (s.lead ? [s.lead] : []));
  let best = {tau: PREVIEW_TAUS[0], ll: -Infinity};
  for (const tau of PREVIEW_TAUS) {
    const ll = leads.reduce((a, l) => a + leadLogLikelihood(l, tau), 0) / (leads.length || 1);
    if (ll > best.ll) best = {tau, ll};
  }
  return best;
}
