import {gen, lookupMove, lookupSpecies} from '../dex';
import {toId} from '../format';
import type {BattleEvent} from '../events';
import {findMon} from '../state/reducer';
import type {BattleState} from '../state/types';
import type {UnknownEntity, Warning} from '../types';
import type {PendingHit} from './types';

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

// ---- silent triggers: items that show a message when they work ----

/** Items whose activation always shows a message. A trigger without an ItemRevealed is evidence against them. */
export const SILENT_TRIGGER_ITEMS = [
  'Life Orb', 'Sitrus Berry', 'Weakness Policy', 'Focus Sash', 'White Herb',
  'Electric Seed', 'Grassy Seed', 'Misty Seed', 'Psychic Seed', 'resist berries',
] as const;

const RESIST_BERRY: Record<string, string> = {
  Fire: 'Occa Berry', Water: 'Passho Berry', Electric: 'Wacan Berry', Grass: 'Rindo Berry', Ice: 'Yache Berry',
  Fighting: 'Chople Berry', Poison: 'Kebia Berry', Ground: 'Shuca Berry', Flying: 'Coba Berry', Psychic: 'Payapa Berry',
  Bug: 'Tanga Berry', Rock: 'Charti Berry', Ghost: 'Kasib Berry', Dragon: 'Haban Berry', Dark: 'Colbur Berry',
  Steel: 'Babiri Berry', Fairy: 'Roseli Berry',
};
const TERRAIN_SEED: Record<string, string> = {Electric: 'Electric Seed', Grassy: 'Grassy Seed', Misty: 'Misty Seed', Psychic: 'Psychic Seed'};

/** Type effectiveness of a move type against a defender's types (product of the chart). */
export function typeEffectiveness(moveType: string, defTypes: readonly string[]): number {
  const t = gen.types.get(toId(moveType) as any) as {effectiveness: Record<string, number>} | undefined;
  if (!t) return 1;
  return defTypes.reduce((m, d) => m * (t.effectiveness[d] ?? 1), 1);
}

export interface TriggerInput {before: BattleState; after: BattleState; ev: BattleEvent; pending?: PendingHit}
export interface Triggered {idx: number; item: string}

/**
 * Opponent items that should have shown a message because of `ev`. Only items that always show one:
 * Life Orb (recoil), Sitrus Berry, resist berries, Weakness Policy, White Herb and terrain seeds.
 * Items with no message (Choice, Assault Vest, type boosters) never appear here.
 * Focus Sash is handled separately (it is evidence at once, not after a wait).
 */
export function silentTriggers(i: TriggerInput): Triggered[] {
  const {before, after, ev, pending} = i;
  const out: Triggered[] = [];
  const oppTeam = after.sides.opp.team;
  const alive = (idx: number) => idx >= 0 && !oppTeam[idx].fainted && !oppTeam[idx].revealed.itemConsumed;

  if (ev.type === 'HpChanged') {
    const side = ev.side;
    const idx = findMon(before, side, ev.species);
    if (idx < 0) return out;
    const hp0 = before.sides[side].team[idx].hpPct;
    const drop = ev.hpPct < hp0;
    const hit = pending && !pending.ambiguous && pending.attackerSide !== side && pending.targets.includes(idx) && drop;
    if (side === 'me' && hit && pending!.attackerSide === 'opp' && alive(pending!.attackerIdx)) {
      out.push({idx: pending!.attackerIdx, item: 'Life Orb'});
    }
    if (side === 'opp' && alive(idx)) {
      if (drop && hp0 > 50 && ev.hpPct <= 50 && ev.hpPct > 0) out.push({idx, item: 'Sitrus Berry'});
      if (hit && ev.hpPct > 0) {
        const mv = lookupMove(pending!.move) as {type?: string} | undefined;
        const mon = oppTeam[idx];
        const types = (lookupSpecies(mon.form ?? mon.species) as {types?: string[]} | undefined)?.types ?? [];
        if (mv?.type && typeEffectiveness(mv.type, types) > 1) {
          out.push({idx, item: 'Weakness Policy'});
          const berry = RESIST_BERRY[mv.type];
          if (berry) out.push({idx, item: berry});
        }
      }
    }
  } else if (ev.type === 'StatChanged' && ev.side === 'opp' && ev.delta < 0) {
    const idx = findMon(after, 'opp', ev.species);
    if (alive(idx)) out.push({idx, item: 'White Herb'});
  } else if (ev.type === 'SwitchedIn' && ev.side === 'opp') {
    const idx = findMon(after, 'opp', ev.species);
    const seed = after.field.terrain ? TERRAIN_SEED[after.field.terrain.name] : undefined;
    if (seed && alive(idx)) out.push({idx, item: seed});
  } else if (ev.type === 'FieldChanged' && ev.kind === 'terrain') {
    const seed = after.field.terrain ? TERRAIN_SEED[after.field.terrain.name] : undefined;
    if (seed) for (const idx of after.sides.opp.actives) if (idx !== null && alive(idx)) out.push({idx, item: seed});
  }
  return out;
}

/** Candidate-level exemptions: Magic Guard takes no Life Orb recoil. */
export function triggerApplies(item: string, ability: string | undefined): boolean {
  return !(item === 'Life Orb' && toId(ability ?? '') === 'magicguard');
}
