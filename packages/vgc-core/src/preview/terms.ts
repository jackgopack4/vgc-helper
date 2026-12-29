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

/** Speed credit from the best Tailwind or Trick Room setter in B. Credit 0 when the control does not help. */
export function controlCredit(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig, kind: 'tailwind' | 'trickRoom'): {credit: number; setter?: number} {
  const field = kind === 'tailwind' ? 'firstTW' : 'firstTR';
  let best = 0, setter: number | undefined;
  for (const s of B) {
    if (!m.roles[s][kind]) continue;
    const others = B.filter(i => i !== s);
    if (!others.length) continue;
    const gain = sum(others.map(i => sum(m.oppWeight.map((w, j) => w * (m.speed[i][j][field] - m.speed[i][j].first))))) / others.length;
    const c = clamp01(2 * gain) * (L.includes(s) ? 1 : cfg.speed.leadFactor);
    if (c > best) { best = c; setter = s; }
  }
  return {credit: best, setter};
}

/** Mean over the lead of P(moves first) against the weighted opponent mons. */
export function speedEdge(m: PreviewMatrix, L: readonly number[]): number {
  const firstOf = (i: number) => sum(m.oppWeight.map((w, j) => w * m.speed[i][j].first));
  return L.length ? sum(L.map(firstOf)) / L.length : 0;
}

/** [0, 1]. Speed edge of the lead plus credit for speed control in B. */
export function speed(m: PreviewMatrix, B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  const tw = controlCredit(m, B, L, cfg, 'tailwind').credit;
  const tr = controlCredit(m, B, L, cfg, 'trickRoom').credit;
  const slowUsers = B.filter(i => m.roles[i].speedDrops > 0).length;
  const slow = Math.min(cfg.speed.slowCap, cfg.speed.slowEach * slowUsers);
  const ctrl = clamp01(Math.max(tw, tr) + slow);
  return clamp01(cfg.speed.edgeShare * speedEdge(m, L) + (1 - cfg.speed.edgeShare) * ctrl);
}

/** What a partner is worth to a lead that supports it (Fake Out, redirection): its damage plus a setter bonus. */
export function partnerValue(m: PreviewMatrix, p: number): number {
  const dmg = sum(m.oppWeight.map((w, j) => w * m.dealt[p][j].pressure));
  const r = m.roles[p];
  return clamp01(0.5 * dmg + 0.5 * (r.tailwind || r.trickRoom || r.setup ? 1 : 0));
}

export interface SynergyParts {
  /** Each component after its config weight. `synergy` is their clamped sum. */
  fakeOut: number; redirect: number; spread: number;
  /** Who supports whom: the supporter, and the partner. */
  fakeOutBy?: [number, number]; redirectBy?: [number, number];
  /** Best spread contribution: the lead, its move, and the partner. */
  spreadBy?: {mon: number; move: string; partner: number};
}

export function synergyParts(m: PreviewMatrix, L: readonly number[], cfg: PreviewConfig): SynergyParts {
  const out: SynergyParts = {fakeOut: 0, redirect: 0, spread: 0};
  if (L.length !== 2) return out;
  const [a, b] = L;
  const support = (has: (i: number) => boolean): {v: number; by?: [number, number]} => {
    let v = 0, by: [number, number] | undefined;
    for (const [x, p] of [[a, b], [b, a]] as [number, number][]) {
      if (!has(x)) continue;
      const pv = partnerValue(m, p);
      if (!by || pv > v) { v = pv; by = [x, p]; }
    }
    return {v, by};
  };
  const fo = support(i => m.roles[i].fakeOut);
  const rd = support(i => m.roles[i].redirect);
  out.fakeOut = cfg.synergy.fakeOut * fo.v; out.fakeOutBy = fo.by;
  out.redirect = cfg.synergy.redirect * rd.v; out.redirectBy = rd.by;
  let sp = 0, bestGain = -Infinity;
  for (const [x, p] of [[a, b], [b, a]] as [number, number][]) {
    const r = m.roles[x];
    if (r.spreadFoes.length) { sp += 1; if (1 > bestGain) { bestGain = 1; out.spreadBy = {mon: x, move: r.spreadFoes[0], partner: p}; } }
    for (const mv of r.spreadAll) {
      if (!m.dealt[x].some(c => c.best === mv)) continue;
      const type = (lookupMove(mv) as {type?: string} | undefined)?.type;
      const g = type && m.immuneTo[p]?.includes(type) ? 1 : m.roles[p].protect ? 0.5 : -1;
      sp += g;
      if (g > bestGain) { bestGain = g; out.spreadBy = {mon: x, move: mv, partner: p}; }
    }
  }
  out.spread = cfg.synergy.spread * clamp(sp / 2, -1, 1);
  return out;
}

/** [-1, 1]. The lead pair only. */
export function synergy(m: PreviewMatrix, _B: readonly number[], L: readonly number[], cfg: PreviewConfig): number {
  const p = synergyParts(m, L, cfg);
  return clamp(p.fakeOut + p.redirect + p.spread, -1, 1);
}

/**
 * The matrix with each holder in `idxs` in base forme (it does not Mega Evolve). Shallow: only the row
 * references change. Returns `m` itself when there is nothing to swap.
 */
export function withBase(m: PreviewMatrix, idxs: readonly number[]): PreviewMatrix {
  const rows = idxs.filter(i => m.base?.[i]);
  if (!m.base || !rows.length) return m;
  const dealt = [...m.dealt], taken = [...m.taken], speed = [...m.speed], immuneTo = [...m.immuneTo];
  for (const i of rows) { const b = m.base[i]; dealt[i] = b.dealt; taken[i] = b.taken; speed[i] = b.speed; immuneTo[i] = b.immuneTo; }
  return {...m, dealt, taken, speed, immuneTo};
}

/**
 * {0, 1, 2}. Only one Mega Evolution per battle, so each holder past the first is a plain mon with a dead item.
 * 0 when `m.base` covers every holder in B: the dead-item cost is then in the base rows themselves.
 */
export function megaClash(m: PreviewMatrix, B: readonly number[]): number {
  const H = B.filter(i => m.roles[i].megaHolder);
  if (H.length <= 1) return 0;
  if (m.base && H.every(h => m.base![h])) return 0;
  return H.length - 1;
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
