import {withPreviewConfig, type PreviewConfig, type PreviewConfigOverride} from './config';
import {explain} from './reason';
import {contributionsOf, scoreOf, termsOf, withBase} from './terms';
import type {PreviewMatrix, PreviewOption} from './types';

const r9 = (x: number) => Math.round(x * 1e9) / 1e9;
const lex = (a: readonly number[], b: readonly number[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

/**
 * Order: score desc; then exposure term asc; then coverage term desc; then bring4 and lead2 lexicographic.
 * Scores are compared after rounding to 1e-9. Never relies on sort stability.
 */
export function compareOptions(a: PreviewOption, b: PreviewOption): number {
  return r9(b.score) - r9(a.score)
    || r9(a.terms.exposure) - r9(b.terms.exposure)
    || r9(b.terms.coverage) - r9(a.terms.coverage)
    || lex(a.bring4, b.bring4)
    || lex(a.lead2, b.lead2);
}

/** C(n, 4) four-sets of 0..n-1 in lexicographic order. */
function fourSets(n: number): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) out.push([a, b, c, d]);
  return out;
}

/** Holders in B, and the matrix as seen when `mega` is the one that Mega Evolves (the other holders are in base forme). */
export function viewFor(matrix: PreviewMatrix, B: readonly number[], mega: number | undefined): PreviewMatrix {
  if (mega === undefined) return matrix;
  return withBase(matrix, B.filter(i => matrix.roles[i].megaHolder && i !== mega));
}

/** Every option (C(n,4) x 6 lead pairs), scored and sorted. No calc calls. */
export function scoreAllOptions(matrix: PreviewMatrix, cfg: PreviewConfig): PreviewOption[] {
  const out: PreviewOption[] = [];
  const names = matrix.names.me;
  for (const B of fourSets(matrix.n.me)) {
    const H = B.filter(i => matrix.roles[i].megaHolder);
    // With base rows, a bring-4 with two or more holders takes the best choice of which one Mega Evolves.
    const choices: (number | undefined)[] = H.length === 1 ? [H[0]] : H.length >= 2 && matrix.base && H.every(h => matrix.base![h]) ? H : [undefined];
    const views = choices.map(c => viewFor(matrix, B, c));
    for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) {
      const lead2: [number, number] = [B[x], B[y]];
      const rest = B.filter(i => i !== lead2[0] && i !== lead2[1]);
      let best: {terms: PreviewOption['terms']; contributions: PreviewOption['contributions']; score: number; mega?: number} | undefined;
      choices.forEach((c, k) => {
        const terms = termsOf(views[k], B, lead2, cfg);
        const contributions = contributionsOf(terms, cfg);
        const score = scoreOf(contributions);
        if (!best || r9(score) > r9(best.score)) best = {terms, contributions, score, mega: c};
      });
      const b = best!;
      out.push({
        bring4: B, lead2, back2: [rest[0], rest[1]], mega: b.mega, score: b.score,
        reason: `Lead ${names[lead2[0]]} + ${names[lead2[1]]}`, terms: b.terms, contributions: b.contributions,
      });
    }
  }
  return out.sort(compareOptions);
}

/** Keep at most `maxPerBring4` options per four-set; fill from the skipped ones if short. */
function diversify(sorted: PreviewOption[], topN: number, maxPerBring4: number): PreviewOption[] {
  const seen = new Map<string, number>();
  const kept: PreviewOption[] = [], skipped: PreviewOption[] = [];
  for (const o of sorted) {
    const k = o.bring4.join(',');
    const c = seen.get(k) ?? 0;
    if (c < maxPerBring4 && kept.length < topN) { kept.push(o); seen.set(k, c + 1); } else skipped.push(o);
  }
  for (const o of skipped) { if (kept.length >= topN) break; kept.push(o); }
  return kept;
}

export interface Ranked {options: PreviewOption[]; scored: number}

/** Rank with a resolved config. Used by selectPreview. */
export function rankWith(matrix: PreviewMatrix, cfg: PreviewConfig, topN = 3): Ranked {
  if (matrix.n.me < 4 || matrix.n.opp < 1) return {options: [], scored: 0};
  const all = scoreAllOptions(matrix, cfg);
  const n = Math.max(0, Math.floor(Number.isFinite(topN) ? topN : 3));
  const top = diversify(all, n, Math.max(1, Math.floor(cfg.maxPerBring4)));
  return {options: top.map(o => ({...o, reason: explain(o, viewFor(matrix, o.bring4, o.mega), cfg)})), scored: all.length};
}

/**
 * Top options from a finished matrix. Pure data: no calc calls, so a weight change needs no new matrix.
 * `config` is a deep partial of PREVIEW_CONFIG; a bad value keeps its default.
 */
export function rankOptions(matrix: PreviewMatrix, config?: PreviewConfigOverride, topN = 3): PreviewOption[] {
  return rankWith(matrix, withPreviewConfig(config).config, topN).options;
}
