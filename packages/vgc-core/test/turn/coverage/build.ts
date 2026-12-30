import {suggest} from './classify';
import type {Entry, Kind} from './types';

/** Hand entry shorthand. `milestone` is the plan step that closes a `gap` (A5, A9, ...). */
export const E = (cover: Entry['cover'], note: string, extra: Partial<Entry> = {}): Entry => ({cover, note, ...extra});
export const gap = (step: string, note: string): Entry => ({cover: 'gap', note: `${note} (closed in ${step})`});

/**
 * One entry per id: a hand entry wins over a table-derived entry, which wins over the classifier's suggestion.
 * `auto: true` marks entries nobody has read the Showdown code for.
 */
export function compose(kind: Kind, ids: string[], derived: Record<string, Entry>, hand: Record<string, Entry>): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const id of ids) {
    if (hand[id]) out[id] = hand[id];
    else if (derived[id]) out[id] = derived[id];
    else {
      const s = suggest(kind, id);
      out[id] = {cover: s.cover, note: s.note, auto: true, ...(s.cover === 'gap' ? {milestone: autoMilestone(kind, s.note)} : {})};
    }
  }
  return out;
}

/** The plan step that probably closes an auto-classified gap, from the classifier's note. A guess, labelled as such. */
export function autoMilestone(kind: Kind, note: string): string {
  if (/recoil|self stage change/.test(note)) return 'A5?';
  if (/switch effect/.test(note)) return 'A9?';
  if (kind === 'item') return 'A7?';
  if (kind === 'ability') return 'A10?';
  if (/field effect/.test(note)) return 'A12?';
  return 'A11?';
}
