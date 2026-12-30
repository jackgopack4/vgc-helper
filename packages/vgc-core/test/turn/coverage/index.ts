import {ABILITIES} from './abilities';
import {CONDITIONS} from './conditions';
import {ITEMS} from './items';
import {MOVES} from './moves';
import {SPECIES} from './species';
import {weightOf} from './weights';
import type {Entry, Kind} from './types';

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
