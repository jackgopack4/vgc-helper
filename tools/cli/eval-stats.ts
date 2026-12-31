/** Summary numbers for `eval:replays` (M8 S5). Pure: the bootstrap PRNG is seeded, so a report can be reproduced. */

/** mulberry32: a small seeded PRNG in [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One replay's share of a pooled rate. */
export interface Count {hits: number; total: number}
export interface Rate {rate: number; lo: number; hi: number; hits: number; total: number}

const pool = (xs: readonly Count[]): Count => xs.reduce((a, b) => ({hits: a.hits + b.hits, total: a.total + b.total}), {hits: 0, total: 0});

/** Pooled rate with a 95% interval from resampling whole replays. Undefined rates (no turns) are 0 with a 0..0 interval. */
export function bootstrapRate(byReplay: readonly Count[], samples = 2000, seed = 1): Rate {
  const all = pool(byReplay);
  if (!all.total) return {rate: 0, lo: 0, hi: 0, hits: 0, total: 0};
  const rnd = prng(seed);
  const rates: number[] = [];
  for (let s = 0; s < samples; s++) {
    const c = pool(byReplay.map(() => byReplay[Math.floor(rnd() * byReplay.length)]));
    if (c.total) rates.push(c.hits / c.total);
  }
  rates.sort((a, b) => a - b);
  const at = (q: number) => rates[Math.min(rates.length - 1, Math.floor(q * rates.length))];
  return {rate: all.hits / all.total, lo: at(0.025), hi: at(0.975), ...all};
}

export const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const median = (xs: readonly number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
