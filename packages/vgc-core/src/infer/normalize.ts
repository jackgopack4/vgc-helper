import type {Warning} from '../types';
import type {InferConfig} from './config';
import type {Candidate, MonInference} from './types';

export interface UpdateResult {
  mon: MonInference;
  /** False when the update was refused (it contradicts every candidate). */
  applied: boolean;
  warnings: Warning[];
}
export interface HardResult extends UpdateResult {
  /** True when the hard elimination would remove every candidate. `mon` is then unchanged; the caller rebuilds. */
  allRemoved: boolean;
}

const withCandidates = (mon: MonInference, candidates: Candidate[]): MonInference => ({...mon, candidates});

function normalized(cands: Candidate[]): Candidate[] {
  const total = cands.reduce((a, c) => a + c.w, 0);
  return cands.map(c => ({...c, w: c.w / total}));
}

/** Apply already-tempered factors `t[i]` (one per candidate), then floor and renormalize. */
export function softUpdateTempered(mon: MonInference, t: readonly number[], cfg: InferConfig, index?: number): UpdateResult {
  const cands = mon.candidates;
  const n = cands.length;
  const products = cands.map((c, i) => c.w * (Number.isFinite(t[i]) ? Math.max(0, t[i]) : 1));
  const sum = products.reduce((a, b) => a + b, 0);
  const maxT = t.reduce((a, b) => Math.max(a, Number.isFinite(b) ? b : 1), 0);
  if (!(sum >= cfg.collapseThreshold) || maxT < cfg.contradictionLikelihood) {
    const flags = mon.flags.includes('EvidenceContradictsAll') ? mon.flags : [...mon.flags, 'EvidenceContradictsAll'];
    return {
      mon: {...mon, flags}, applied: false,
      warnings: [{code: 'InferenceContradiction', index, message: `the evidence contradicts every candidate for ${mon.species}; weights were not changed`}],
    };
  }
  const floor = cfg.weightFloor / n;
  const floored = products.map(p => Math.max(p / sum, floor));
  const total = floored.reduce((a, b) => a + b, 0);
  return {mon: withCandidates(mon, cands.map((c, i) => ({...c, w: floored[i] / total}))), applied: true, warnings: []};
}

/** Multiply each weight by L^confidence (tempering), then floor and renormalize. */
export function softUpdate(mon: MonInference, likelihoods: readonly number[], confidence: number, cfg: InferConfig, index?: number): UpdateResult {
  if (!(confidence > 0)) return {mon, applied: true, warnings: []};
  const t = likelihoods.map(l => (l <= 0 ? 0 : Math.pow(l, Math.min(1, confidence))));
  return softUpdateTempered(mon, t, cfg, index);
}

/**
 * Evidence that directly conflicts with some candidates. At confidence >= hardConfidence they are
 * removed (no floor). Below it they are scaled by (1 - confidence), tempered like any soft update.
 */
export function conflictUpdate(mon: MonInference, conflicts: readonly boolean[], confidence: number, cfg: InferConfig, index?: number): HardResult {
  if (!conflicts.some(Boolean)) return {mon, applied: true, warnings: [], allRemoved: false};
  if (confidence >= cfg.hardConfidence) {
    const keep = mon.candidates.filter((_, i) => !conflicts[i]);
    if (!keep.length) return {mon, applied: false, warnings: [], allRemoved: true};
    return {mon: withCandidates(mon, normalized(keep)), applied: true, warnings: [], allRemoved: false};
  }
  const r = softUpdateTempered(mon, conflicts.map(x => (x ? 1 - Math.max(0, Math.min(1, confidence)) : 1)), cfg, index);
  return {...r, allRemoved: false};
}

/** Problems with the candidate-set invariant: at least one candidate, finite weights, sum 1 +- 1e-9. */
export function invariantProblems(mon: MonInference): string[] {
  const out: string[] = [];
  if (mon.candidates.length < 1) out.push('no candidates');
  let sum = 0;
  for (const c of mon.candidates) {
    if (!Number.isFinite(c.w) || c.w < 0) out.push(`bad weight ${c.w} for ${c.key}`);
    sum += c.w;
  }
  if (Math.abs(sum - 1) > 1e-9) out.push(`weights sum to ${sum}`);
  return out;
}
