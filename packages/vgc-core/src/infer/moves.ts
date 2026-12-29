import {canonicalName} from '../dex';
import {toId} from '../format';
import {usageFor} from '../data/usage';
import type {Warning} from '../types';
import {itemForbidsMove} from './rules';
import type {Candidate, MonInference} from './types';

/** Expected number of moves a Pokémon knows. */
const MOVE_SLOTS = 4;
/** Probability that a guessed move (no usage data) is real. */
const GUESS_PROB = 0.5;

const memo = new Map<string, Record<string, number>>();
const MEMO_MAX = 4000;

/** Scale `ps` (each at most 1) so they sum to `target`, capping at 1. Two passes. */
function rescale(ps: number[], target: number): number[] {
  let cur = ps;
  for (let i = 0; i < 2; i++) {
    const s = cur.reduce((a, b) => a + b, 0);
    if (s <= 0 || target <= 0) break;
    const f = target / s;
    cur = cur.map(p => Math.min(1, p * f));
  }
  return cur;
}

/**
 * P(the Pokémon has move m) given one candidate. Usage share x 4, moves the item forbids -> 0,
 * revealed moves -> 1, the rest rescaled so the expected count is 4. Depends only on forme and item.
 */
export function candidateMoveProbs(mon: MonInference, cand: Candidate, warnings?: Warning[]): Record<string, number> {
  const revealed = mon.revealedMoves.map(m => canonicalName('move', m) ?? m);
  const out: Record<string, number> = {};
  for (const m of revealed) out[m] = 1;
  if (mon.mode === 'open') {
    for (const m of mon.sheetMoves ?? []) out[m] = 1;
    return out;
  }
  if (mon.mode === 'default') {
    for (const m of mon.guessMoves ?? []) if (out[m] === undefined) out[m] = GUESS_PROB;
    return out;
  }
  const key = `${cand.forme}|${cand.item ?? ''}|${revealed.map(toId).sort().join(',')}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const entry = usageFor(cand.forme);
  const free: [string, number][] = [];
  const have = new Set(revealed.map(toId));
  for (const [m, share] of entry?.moves ?? []) {
    if (have.has(toId(m))) continue;
    if (itemForbidsMove(cand.item, m, warnings)) continue;
    free.push([m, Math.min(1, MOVE_SLOTS * share)]);
  }
  const scaled = rescale(free.map(([, p]) => p), Math.max(0, MOVE_SLOTS - revealed.length));
  free.forEach(([m], i) => { out[m] = scaled[i]; });
  if (memo.size >= MEMO_MAX) memo.clear();
  memo.set(key, out);
  return out;
}

/** Mixture over candidates. Revealed moves are 1. */
export function monMoveProbs(mon: MonInference, warnings?: Warning[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of mon.candidates) {
    for (const [m, p] of Object.entries(candidateMoveProbs(mon, c, warnings))) out[m] = (out[m] ?? 0) + c.w * p;
  }
  for (const m of mon.revealedMoves) out[canonicalName('move', m) ?? m] = 1;
  return out;
}
