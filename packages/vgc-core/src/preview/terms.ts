import {lookupMove} from '../dex';
import type {PreviewConfig} from './config';
import type {PreviewMatrix, TermName} from './types';

/** Sign of each term in the score. Fixed in code; configured weights are non-negative. */
export const SIGN: Record<TermName, number> = {coverage: 1, exposure: -1, speed: 1, synergy: 1, megaClash: -1};
export const TERM_NAMES: readonly TermName[] = ['coverage', 'exposure', 'speed', 'synergy', 'megaClash'];

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const clamp01 = (x: number) => clamp(x, 0, 1);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/**
 * All five terms are pure functions of the matrix, a four-set `B` (indices) and a lead pair `L`.
 * They never call the calc. Weights `w_j` are `matrix.oppWeight`.
 * Note on circularity: `w_j` already uses `taken`, and exposure uses `w_j * taken`, so a scary opponent mon
 * counts twice. That is intended (scary mons matter more); the usage part of the weights halves it.
 */

/** [0, 1]. How well B (and the lead) answer their threats. */
export function coverage(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  const cover = (set: readonly number[]) => sum(m.oppWeight.map((w, j) => w * Math.max(0, ...set.map(i => m.dealt[i][j].pressure))));
  const ls = cfg.coverage.leadShare;
  return ls * cover(L) + (1 - ls) * cover(B);
}

/** [0, 1]. How hard their field hits my four. The score subtracts it. */
export function exposure(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  const {firstStrikeDiscount, maxShare} = cfg.exposure;
  const expoOf = (i: number) => sum(m.oppWeight.map((w, j) =>
    w * m.taken[i][j].pressure * (1 - firstStrikeDiscount * m.speed[i][j].first * m.dealt[i][j].koProb)));
  const mw = (i: number) => (L.includes(i) ? cfg.leadWeight : cfg.backWeight);
  const tot = sum(B.map(mw)) || 1;
  const mean = sum(B.map(i => mw(i) * expoOf(i))) / tot;
  const worstLead = Math.max(0, ...L.map(expoOf));
  return (1 - maxShare) * mean + maxShare * worstLead;
}

/** [0, 1]. Speed edge of the lead plus credit for speed control in B. */
export function speed(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  const firstOf = (i: number) => sum(m.oppWeight.map((w, j) => w * m.speed[i][j].first));
  const edge = L.length ? sum(L.map(firstOf)) / L.length : 0;
  const credit = (field: 'firstTW' | 'firstTR', has: (i: number) => boolean): number => {
    let best = 0;
    for (const s of B) {
      if (!has(s)) continue;
      const others = B.filter(i => i !== s);
      if (!others.length) continue;
      const gain = sum(others.map(i => sum(m.oppWeight.map((w, j) => w * (m.speed[i][j][field] - m.speed[i][j].first))))) / others.length;
      best = Math.max(best, clamp01(2 * gain) * (L.includes(s) ? 1 : cfg.speed.leadFactor));
    }
    return best;
  };
  const tw = credit('firstTW', i => m.roles[i].tailwind);
  const tr = credit('firstTR', i => m.roles[i].trickRoom);
  const slowUsers = B.filter(i => m.roles[i].speedDrops > 0).length;
  const slow = Math.min(cfg.speed.slowCap, cfg.speed.slowEach * slowUsers);
  const ctrl = clamp01(Math.max(tw, tr) + slow);
  return clamp01(cfg.speed.edgeShare * edge + (1 - cfg.speed.edgeShare) * ctrl);
}

/** What a partner is worth to a lead that supports it (Fake Out, redirection): its damage plus a setter bonus. */
export function partnerValue(m: PreviewMatrix, p: number): number {
  const dmg = sum(m.oppWeight.map((w, j) => w * m.dealt[p][j].pressure));
  const r = m.roles[p];
  return clamp01(0.5 * dmg + 0.5 * (r.tailwind || r.trickRoom || r.setup ? 1 : 0));
}

/** [-1, 1]. The lead pair only. */
export function synergy(m: PreviewMatrix, _B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  if (L.length !== 2) return 0;
  const [a, b] = L;
  const support = (has: (i: number) => boolean): number => {
    const vals = [[a, b], [b, a]].filter(([x]) => has(x)).map(([, p]) => partnerValue(m, p));
    return vals.length ? Math.max(...vals) : 0;
  };
  const fo = support(i => m.roles[i].fakeOut);
  const rd = support(i => m.roles[i].redirect);
  let sp = 0;
  for (const [x, p] of [[a, b], [b, a]]) {
    const r = m.roles[x];
    if (r.spreadFoes.length) sp += 1;
    for (const mv of r.spreadAll) {
      const used = m.dealt[x].some(c => c.best === mv);
      if (!used) continue;
      const type = (lookupMove(mv) as {type?: string} | undefined)?.type;
      if (type && m.immuneTo[p]?.includes(type)) sp += 1;
      else if (m.roles[p].protect) sp += 0.5;
      else sp -= 1;
    }
  }
  const spread = clamp(sp / 2, -1, 1);
  return clamp(cfg.synergy.fakeOut * fo + cfg.synergy.redirect * rd + cfg.synergy.spread * spread, -1, 1);
}

/** {0, 1, 2}. Only one Mega Evolution per battle, so each holder past the first is a plain mon with a dead item. */
export function megaClash(m: PreviewMatrix, B: readonly number[]): number {
  return Math.max(0, B.filter(i => m.roles[i].megaHolder).length - 1);
}

export function termsOf(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig): Record<TermName, number> {
  return {
    coverage: coverage(m, B, L, cfg),
    exposure: exposure(m, B, L, cfg),
    speed: speed(m, B, L, cfg),
    synergy: synergy(m, B, L, cfg),
    megaClash: megaClash(m, B),
  };
}

export function contributionsOf(terms: Record<TermName, number>, cfg: PreviewConfig): Record<TermName, number> {
  const out = {} as Record<TermName, number>;
  for (const k of TERM_NAMES) out[k] = SIGN[k] * cfg.weights[k] * terms[k];
  return out;
}
export const scoreOf = (contrib: Record<TermName, number>): number => TERM_NAMES.reduce((s, k) => s + contrib[k], 0);
