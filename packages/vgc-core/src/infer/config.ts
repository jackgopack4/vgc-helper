import type {EventSource} from '../events';

export type HpRounding = 'unknown' | 'floor' | 'ceil' | 'round';

export interface InferConfig {
  /** Candidates kept per Pokémon (K). */
  maxCandidates: number;
  /** Events at or above this confidence may hard-eliminate a candidate. */
  hardConfidence: number;
  /** Likelihood of a turn order that disagrees with a candidate's speed. */
  orderEpsilon: number;
  /** Lower bound of a damage likelihood. */
  damageFloor: number;
  critRate: number;
  /** After a soft update every weight is at least weightFloor / n. */
  weightFloor: number;
  /** A soft update whose unfloored weights sum below this is refused. */
  collapseThreshold: number;
  /**
   * A soft update is also refused when no candidate reaches this tempered likelihood: the evidence
   * contradicts every candidate. (Likelihoods are floored above collapseThreshold, so the sum test
   * alone never fires.) Low-confidence evidence is tempered toward 1 and so never trips it.
   */
  contradictionLikelihood: number;
  /** Items, abilities and top spreads with at least this share always get a candidate. */
  guaranteeShare: number;
  /** Prior multiplier for Choice Scarf with a Speed-lowering nature or 0 Speed points. */
  scarfSlowPenalty: number;
  /** Per-turn likelihood of a stone holder that stays in base forme while it could Mega Evolve. */
  megaDelayLikelihood: number;
  /** Likelihood of an item that should have shown a message but did not. */
  missedRevealLikelihood: number;
  /** Extra slack, in HP% points, by event source (see hpInterval). */
  hpTolerance: Record<EventSource, number>;
  /**
   * How the game rounds the opponent's HP% on screen. Unconfirmed, so the default 'unknown' keeps
   * an interval of +-1 point that contains every candidate rule.
   */
  hpRounding: HpRounding;
  /** Prior shares kept per field from the usage data. */
  topSpreads: number;
  topItems: number;
  topAbilities: number;
}

export const INFER_CONFIG: InferConfig = {
  maxCandidates: 24,
  hardConfidence: 0.9,
  orderEpsilon: 0.02,
  damageFloor: 0.01,
  critRate: 1 / 24,
  weightFloor: 0.01,
  collapseThreshold: 1e-6,
  contradictionLikelihood: 0.05,
  guaranteeShare: 0.03,
  scarfSlowPenalty: 0.1,
  megaDelayLikelihood: 0.5,
  missedRevealLikelihood: 0.15,
  hpTolerance: {cli: 1, voice: 2, tap: 2, vision: 0.5, replay: 0.5},
  hpRounding: 'unknown',
  topSpreads: 6,
  topItems: 4,
  topAbilities: 3,
};

export const withConfig = (c?: Partial<InferConfig>): InferConfig => (c ? {...INFER_CONFIG, ...c} : INFER_CONFIG);
