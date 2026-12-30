import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {ITEMS} from './items';
import {MOVES} from './moves';
import {SPECIES} from './species';
import {weightOf} from './weights';
import {GAP_GATE, type Entry, type Kind} from './types';

export {ABILITIES, CONDITIONS, ITEMS, MOVES, SPECIES};
export const BY_KIND: Record<Kind, Record<string, Entry>> = {ability: ABILITIES, item: ITEMS, move: MOVES};

export interface Row {kind: Kind | 'condition' | 'species'; id: string; weight: number; entry: Entry}
/** Every entry with its usage weight (0 for conditions and species). */
export function allRows(): Row[] {
  const rows: Row[] = [];
  for (const kind of ['ability', 'item', 'move'] as const) {
    for (const [id, entry] of Object.entries(BY_KIND[kind])) rows.push({kind, id, weight: weightOf(kind, id), entry});
  }
  for (const [id, entry] of Object.entries(CONDITIONS)) rows.push({kind: 'condition', id, weight: 0, entry});
  for (const [id, entry] of Object.entries(SPECIES)) rows.push({kind: 'species', id, weight: 0, entry});
  return rows;
}

/** A `partial` whose note says the effect is "not valued" or "not applied" values nothing (M7c C2). */
export const VALUES_NOTHING = /\bnot (valued|applied)\b/;

/** Why a gated entry fails the gate, or undefined when it passes. */
export function gateFailure(r: Row): string | undefined {
  if (r.weight < GAP_GATE || r.kind === 'condition' || r.kind === 'species') return undefined;
  const {cover, note, agreed} = r.entry;
  if (cover === 'gap') return 'gap';
  if (cover === 'deferred' && !agreed) return 'deferred without agreed';
  if (cover === 'partial' && VALUES_NOTHING.test(note)) return 'partial that values nothing';
  return undefined;
}
