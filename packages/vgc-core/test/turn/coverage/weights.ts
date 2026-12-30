import usage from '../../../data/usage-regmc.json';
import type {Kind} from './types';

type Share = [string, number];
interface Row {usage: number; moves?: Share[]; items?: Share[]; abilities?: Share[]}
const rows = Object.values((usage as unknown as {species: Record<string, Row>}).species);
const total = rows.reduce((a, r) => a + r.usage, 0);

const field: Record<Kind, 'moves' | 'items' | 'abilities'> = {move: 'moves', item: 'items', ability: 'abilities'};
const cache: Partial<Record<Kind, Map<string, number>>> = {};

/** weight(e) = sum_s usage_s * share_{s,e} / sum_s usage_s: the share of all Pokemon that carry `e`. */
export function weights(kind: Kind): Map<string, number> {
  const hit = cache[kind];
  if (hit) return hit;
  const out = new Map<string, number>();
  for (const r of rows) {
    for (const [id, share] of r[field[kind]] ?? []) out.set(id, (out.get(id) ?? 0) + r.usage * share);
  }
  for (const [k, v] of out) out.set(k, v / total);
  cache[kind] = out;
  return out;
}

export const weightOf = (kind: Kind, id: string): number => weights(kind).get(id) ?? 0;
export const TOTAL_USAGE = total;
