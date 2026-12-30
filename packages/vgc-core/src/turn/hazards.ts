/**
 * Entry hazards (M7c C8). Mechanics from the Champions mod at the pinned ref, then Showdown base (`data/moves.ts`):
 * Stealth Rock :17821-17846, Spikes :17507-17538, Toxic Spikes :19756-19790, Sticky Web :17942-17965,
 * Rapid Spin :14699-14745, Mortal Spin :12324-12370, Defog :3450-3478, Tidy Up :19632-19660, Court Change :3035-3060,
 * Ceaseless Edge :2223-2246, Stone Axe :18076-18100; Toxic Debris `data/abilities.ts`:5115-5123.
 * The module is pure: the resolver passes in the probabilities that depend on the mon.
 */
import {typeEffectiveness} from '../infer/rules';
import type {Hazards} from '../calc/types';

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

/** Spikes damage as a share of max HP by layer: 1/8, 1/6, 1/4. */
export const SPIKES_SHARE: readonly number[] = [0, 1 / 8, 1 / 6, 1 / 4];
/** Stealth Rock: 1/8 of max HP times the effectiveness of Rock against the mon's types. */
export const ROCK_SHARE = 1 / 8;
export const MAX_SPIKES = 3;
export const MAX_TOXIC_SPIKES = 2;

/** Abilities that stop a status from Toxic Spikes (Immunity, Purifying Salt; Pastel Veil and Comatose have no legal holder). */
export const POISON_BLOCKERS = set('Immunity', 'Purifying Salt');
/** Toxic Debris: a physical hit on the holder adds a Toxic Spikes layer to the attacker's side. */
export const TOXIC_DEBRIS = set('Toxic Debris');
/** Sheer Force removes the hazard of Ceaseless Edge and Stone Axe, as it does any secondary effect. */
export const SHEER_FORCE = set('Sheer Force');

/** Moves that add a hazard to the target's side. Ceaseless Edge and Stone Axe do it on hit. */
export const HAZARD_SETTERS: Readonly<Record<string, 'stealthRock' | 'spikes' | 'toxicSpikes' | 'stickyWeb'>> = {
  stealthrock: 'stealthRock', spikes: 'spikes', toxicspikes: 'toxicSpikes', stickyweb: 'stickyWeb',
  ceaselessedge: 'spikes', stoneaxe: 'stealthRock',
};
/** The setters that are attacks: the hazard lands only if the hit lands, and Sheer Force turns it off. */
export const HAZARD_ON_HIT = set('ceaselessedge', 'stoneaxe');
/** Rapid Spin and Mortal Spin clear the user's own side. */
export const SPIN_CLEARS = set('rapidspin', 'mortalspin');
/** Defog and Tidy Up clear hazards on both sides. Defog also clears the target side's screens and the terrain. */
export const SWEEP_BOTH = set('defog', 'tidyup');

export interface EntryInput {
  types: readonly string[];
  /** P(the mon touches the ground): 0 for Flying, Levitate and Air Balloon; Gravity makes it 1. */
  grounded: number;
  /** P(Magic Guard): no hazard damage. Toxic Spikes poison and Sticky Web still apply. */
  magicGuard: number;
  /** P(the mon cannot be poisoned on entry): a status already, Safeguard, Immunity, Purifying Salt. */
  poisonBlocked: number;
  /** Misty Terrain is up: a grounded mon takes no status. */
  misty: boolean;
}

/** What one entry costs the mon, as expectations. */
export interface EntryEffect {
  /** HP lost, in % of max HP. */
  hpPct: number;
  /** P(poisoned) and P(badly poisoned) by the entry. */
  psn: number;
  tox: number;
  /** P(Sticky Web lowers its Speed by 1). Abilities answer later, in `dropStages`. */
  web: number;
  /** P(the entry absorbs the Toxic Spikes: a grounded Poison type). */
  absorbs: number;
}

export const NO_ENTRY: EntryEffect = {hpPct: 0, psn: 0, tox: 0, web: 0, absorbs: 0};

/** Entry effect of the hazards on one mon. */
export function entryEffect(i: EntryInput, hz: Hazards | undefined): EntryEffect {
  if (!hz) return NO_ENTRY;
  let hp = 0;
  if (hz.stealthRock) hp += ROCK_SHARE * 100 * typeEffectiveness('Rock', i.types);
  if (hz.spikes) hp += SPIKES_SHARE[hz.spikes] * 100 * i.grounded;
  hp *= 1 - i.magicGuard;
  let psn = 0, tox = 0, absorbs = 0, web = 0;
  if (hz.toxicSpikes) {
    const poison = i.types.includes('Poison');
    absorbs = poison ? i.grounded : 0;
    const open = i.grounded * (poison || i.types.includes('Steel') ? 0 : 1) * (i.misty ? 0 : 1) * (1 - i.poisonBlocked);
    if (hz.toxicSpikes >= 2) tox = open; else psn = open;
  }
  if (hz.stickyWeb) web = i.grounded;
  return {hpPct: hp, psn, tox, web, absorbs};
}

/** The hazards after a setter lands on a side: one more layer, capped. */
export function withHazard(hz: Hazards | undefined, kind: 'stealthRock' | 'spikes' | 'toxicSpikes' | 'stickyWeb'): Hazards {
  const h: Hazards = {...hz};
  if (kind === 'stealthRock') h.stealthRock = true;
  else if (kind === 'stickyWeb') h.stickyWeb = true;
  else if (kind === 'spikes') h.spikes = Math.min(MAX_SPIKES, (h.spikes ?? 0) + 1) as 1 | 2 | 3;
  else h.toxicSpikes = Math.min(MAX_TOXIC_SPIKES, (h.toxicSpikes ?? 0) + 1) as 1 | 2;
  return h;
}

export const hasHazard = (hz: Hazards | undefined): boolean => !!hz && !!(hz.stealthRock || hz.spikes || hz.toxicSpikes || hz.stickyWeb);

/** One live mon that will enter later, for the future-cost term. */
export interface FutureEntry {
  entry: EntryEffect;
  /** P(it holds Focus Sash): hazard damage takes it off full HP, so the Sash no longer saves it. */
  sash: number;
  /** An active mon (it only re-enters after a switch), weighted by `hazardActive`. */
  active: boolean;
  /** P(this mon is among the ones that will enter): below 1 for an unseen opposing species. Default 1. */
  p?: number;
}

export interface HazardWeights {
  /** HP points per HP% point (`ValueWeights.hp`). */
  hp: number;
  /** Expected future entries per bench mon. M8 fits this. */
  hazardEntries: number;
  /** What breaking a Focus Sash is worth, in HP points. M8 fits this. */
  sashBreak: number;
  /** Weight of an active mon's later switch-out and back in. M8 fits this. */
  hazardActive: number;
}

/**
 * Expected future cost of the hazards to the side, in value points: entry damage per mon,
 * a Sash-break bonus, and the poison and Speed terms, which the caller passes already in value points.
 */
export function hazardCost(list: readonly FutureEntry[], w: HazardWeights, poison: {psn: number; tox: number}, spe: number): number {
  let t = 0;
  for (const f of list) {
    const k = (f.active ? w.hazardActive : w.hazardEntries) * (f.p ?? 1);
    const e = f.entry;
    t += k * (w.hp * e.hpPct + (e.hpPct > 0 ? f.sash * w.sashBreak : 0) + e.psn * poison.psn + e.tox * poison.tox + e.web * spe);
  }
  return t;
}
