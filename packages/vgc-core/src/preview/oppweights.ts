import {usageSources} from '../data/usage';
import {toId} from '../format';
import type {PreviewConfig} from './config';

/**
 * Pair affinity between preview species from the Reg M-C usage teammate lists (data month: see `usageSource()`;
 * re-check the W-6 test when the file is rebuilt). A species is read through its most-used entry (the base
 * forme or its main Mega); a teammate name matches any entry of the other species (base or Mega formes).
 * aff(j,k) is the larger of the two directions. The exact meaning of a teammate share (joint or conditional)
 * is not confirmed; taking the larger direction and normalizing gives the same weights under either reading.
 * A missing pair is 0. The matrix is symmetric with a zero diagonal.
 */
export function usageAffinity(species: readonly string[]): number[][] {
  const info = species.map(s => {
    const src = usageSources(s);
    if (!src.length) return undefined;
    const primary = src.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.entry.species < a.entry.species) ? b : a));
    return {ids: new Set(src.map(x => toId(x.entry.species))), team: primary.entry.teammates};
  });
  const share = (a: number, b: number): number => {
    const from = info[a], to = info[b];
    if (!from || !to) return 0;
    return from.team.reduce((m, [name, v]) => (to.ids.has(toId(name)) && v > m ? v : m), 0);
  };
  return species.map((_, j) => species.map((__, k) => (j === k ? 0 : Math.max(share(j, k), share(k, j)))));
}

/**
 * Opponent weights, summing to 1. Two signals, each normalized, then blended per mon.
 * `threat[j]` is the raw threat (mean of the top two `taken` pressures); `aff` is `usageAffinity`.
 * A mon with no teammate link to any other opponent mon uses its threat share alone.
 * Note: the threat part is circular with the exposure term (a scary mon counts twice). That is intended;
 * the usage part halves it at the default blend.
 */
export function oppWeights(threat: readonly number[], aff: readonly (readonly number[])[], cfg: PreviewConfig['oppWeights']): number[] {
  const n = threat.length;
  if (!n) return [];
  const tRaw = threat.map(x => x + cfg.threatFloor);
  const tSum = tRaw.reduce((s, x) => s + x, 0) || 1;
  const t = tRaw.map(x => x / tSum);
  const linked = threat.map((_, j) => aff[j]?.some((v, k) => k !== j && v > 0) ?? false);
  const uRaw = threat.map((_, j) => (linked[j] ? cfg.affinityFloor + (aff[j] ?? []).reduce((s, v, k) => (k === j ? s : s + v), 0) : 0));
  const uSum = uRaw.reduce((s, x) => s + x, 0);
  const raw = t.map((tj, j) => {
    const alpha = linked[j] && uSum > 0 ? cfg.usageBlend : 0;
    return (1 - alpha) * tj + alpha * (uSum > 0 ? uRaw[j] / uSum : 0);
  });
  const sum = raw.reduce((s, x) => s + x, 0) || 1;
  return raw.map(x => x / sum);
}
