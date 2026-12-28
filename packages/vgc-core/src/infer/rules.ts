import {lookupMove} from '../dex';
import {toId} from '../format';
import type {UnknownEntity, Warning} from '../types';

export type MoveCategory = 'Physical' | 'Special' | 'Status';

/**
 * Category of a move. The calc's gen 0 data leaves `category` empty on some status moves (Trick Room,
 * Tailwind), so a missing category with base power 0 means Status. A move that is not in gen 0 returns
 * undefined and adds an UnknownEntity warning (when `warnings` is given); callers skip the evidence.
 */
export function moveCategory(name: string, warnings?: Warning[]): MoveCategory | undefined {
  const m = lookupMove(name) as {category?: MoveCategory; basePower?: number; name: string} | undefined;
  if (!m) {
    const w: UnknownEntity = {code: 'UnknownEntity', kind: 'move', name, message: `move "${name}" is not in Champions data; skipping the evidence`};
    warnings?.push(w);
    return undefined;
  }
  if (m.category) return m.category;
  return m.basePower ? undefined : 'Status';
}

/** Items that stop a Pokémon from choosing a Status move. */
const NO_STATUS_ITEMS = new Set(['choiceband', 'choicespecs', 'choicescarf', 'assaultvest']);
const CHOICE_ITEMS = new Set(['choiceband', 'choicespecs', 'choicescarf']);

export const isChoiceItem = (item: string | undefined): boolean => !!item && CHOICE_ITEMS.has(toId(item));

/** Weak item-move link: true when a Pokémon holding `item` cannot have chosen `move`. */
export function itemForbidsMove(item: string | undefined, move: string, warnings?: Warning[]): boolean {
  if (!item || !NO_STATUS_ITEMS.has(toId(item))) return false;
  return moveCategory(move, warnings) === 'Status';
}
