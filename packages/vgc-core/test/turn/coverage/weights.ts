import usage from '../../../data/usage-regmc.json';
import type {Kind} from './types';

type Share = [string, number];
interface Row {usage: number; moves?: Share[]; items?: Share[]; abilities?: Share[]}
const rows = Object.values((usage as unknown as {species: Record<string, Row>}).species);
const total = rows.reduce((a, r) => a + r.usage, 0);

/** A mon carries four moves. */
export const MOVE_SLOTS = 4;
const field: Record<Kind, 'moves' | 'items' | 'abilities'> = {move: 'moves', item: 'items', ability: 'abilities'};
const cache: Partial<Record<Kind, Map<string, number>>> = {};

/**
 * The share of all Pokemon that carry `e`: weight(e) = sum_s usage_s * carry_{s,e} / sum_s usage_s.
 * Items and abilities hold one slot per mon, so `carry` is the usage share. Moves hold four slots and the usage file
 * normalises each species' move list to sum 1 over them, so a share is a quarter of the carry rate:
 * carry = min(1, 4 * share) (M7c C2).
 */
export function weights(kind: Kind): Map<string, number> {
  const hit = cache[kind];
  if (hit) return hit;
  const out = new Map<string, number>();
  const carry = kind === 'move' ? (share: number) => Math.min(1, MOVE_SLOTS * share) : (share: number) => share;
  for (const r of rows) {
    for (const [id, share] of r[field[kind]] ?? []) out.set(id, (out.get(id) ?? 0) + r.usage * carry(share));
  }
  for (const [k, v] of out) out.set(k, v / total);
  cache[kind] = out;
  return out;
}

/** The share of one species' Pokemon that carry `id` (a move: min(1, 4 x share)); 0 when the species or id is absent. */
export function speciesCarry(kind: Kind, species: string, id: string): number {
  const r = (usage as unknown as {species: Record<string, Row>}).species[species];
  const share = r?.[field[kind]]?.find(([i]) => i === id)?.[1] ?? 0;
  return kind === 'move' ? Math.min(1, MOVE_SLOTS * share) : share;
}

export const weightOf = (kind: Kind, id: string): number => weights(kind).get(id) ?? 0;
export const TOTAL_USAGE = total;
