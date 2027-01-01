import type {OpponentSheet, SideId} from '../types';

export type EventSource = 'cli' | 'voice' | 'vision' | 'tap' | 'replay';

interface Base {
  source: EventSource;
  /** 0..1 */
  confidence: number;
}

export interface OpponentTeamSeen extends Base { type: 'OpponentTeamSeen'; species: string[] }
export interface OpponentSheetSeen extends Base { type: 'OpponentSheetSeen'; sheets: OpponentSheet[] }
export interface BroughtRevealed extends Base { type: 'BroughtRevealed'; side: SideId; species: string[] }
export interface SwitchedIn extends Base { type: 'SwitchedIn'; side: SideId; species: string; slot?: 0 | 1; replaces?: string }
export interface MoveUsed extends Base {
  type: 'MoveUsed'; side: SideId; species: string; move: string; target?: string;
  /**
   * `target` is on the user's own side (its partner or itself). Set it whenever that is so: with the same species on both
   * teams the name alone does not say which mon was meant.
   */
  targetAlly?: boolean;
  /** The move failed ("But it failed!"). Matters for Protect: a failed Protect resets its chain. */
  failed?: boolean;
  /** Another move pulled this one forward (a partner's Round), so its place in the turn says nothing about speed. */
  outOfOrder?: boolean;
}
export interface HpChanged extends Base {
  type: 'HpChanged'; side: SideId; species: string; hpPct: number;
  /** Exact HP points, when the source shows them (my mons). */
  hp?: number;
  /** The cause, when the change did not come from a move hit (weather, Leech Seed, hazards, an item). Damage evidence and the Disguise check skip it. */
  from?: string;
  /** The hit was a critical hit. Absent: not known. */
  crit?: boolean;
}
export interface StatusChanged extends Base { type: 'StatusChanged'; side: SideId; species: string; status: 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz' | null }
export interface StatChanged extends Base { type: 'StatChanged'; side: SideId; species: string; stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe'; delta: number }
export interface ItemRevealed extends Base { type: 'ItemRevealed'; side: SideId; species: string; item: string; consumed?: boolean; /** The mon holds this item after Trick or Switcheroo (not a reveal of its set item). */ swapped?: boolean }
export interface AbilityRevealed extends Base { type: 'AbilityRevealed'; side: SideId; species: string; ability: string }
export type FieldKind = 'weather' | 'terrain' | 'trickroom' | 'tailwind' | 'reflect' | 'lightscreen' | 'auroraveil' | 'gravity' | 'magicroom' | 'wonderroom'
  | 'stealthrock' | 'spikes' | 'toxicspikes' | 'stickyweb';
export interface FieldChanged extends Base {
  type: 'FieldChanged';
  kind: FieldKind;
  /** weather/terrain name, boolean on/off for the rest, or a layer count for spikes (0 to 3) and toxicspikes (0 to 2); 0 clears (M7c C8). */
  value: string | boolean | number;
  /** Required for tailwind, screens and hazards. A hazard is stored on the side whose mons it hurts. */
  side?: SideId;
  /** The mon that set the weather, terrain or room, when known. Its Rock, Terrain Extender or Light Clay lengthens the field (M7b A12). */
  by?: {side: SideId; species: string};
}
export type VolatileKind = 'taunt' | 'encore' | 'disable' | 'confusion' | 'substitute' | 'perish' | 'leechseed' | 'yawn' | 'throatchop' | 'imprison' | 'torment' | 'twoturn';
/**
 * A volatile condition starts or ends. `value`: `false` ends it. Taunt, perish, yawn and substitute take a number (`true` = the
 * usual start value: taunt 3, perish 3, yawn 2, substitute 25). Encore, disable and twoturn take the move name (twoturn: the mon is
 * charging a two-turn move and uses it next turn; the reducer also sets it from a `MoveUsed` of such a move, M7c C10). Confusion and leechseed take `true`.
 */
export interface VolatileChanged extends Base { type: 'VolatileChanged'; side: SideId; species: string; volatile: VolatileKind; value: boolean | number | string }
/** A mon changes forme outside a switch or a move: a Mega Evolution that was followed by a flinch or a faint before the move. */
export interface FormeChanged extends Base { type: 'FormeChanged'; side: SideId; species: string; forme: string }
export interface Fainted extends Base { type: 'Fainted'; side: SideId; species: string }
/** Revival Blessing: a fainted Pokémon is back on the bench with this HP. An `HpChanged` for a fainted Pokémon stays an error. */
export interface Revived extends Base {
  type: 'Revived'; side: SideId; species: string; hpPct: number;
  /** Exact HP points, when the source shows them (my mons). */
  hp?: number;
}
export interface TurnEnded extends Base { type: 'TurnEnded' }

export type BattleEvent =
  | OpponentTeamSeen | OpponentSheetSeen | BroughtRevealed | SwitchedIn | MoveUsed | HpChanged
  | StatusChanged | StatChanged | VolatileChanged | ItemRevealed | AbilityRevealed | FieldChanged | FormeChanged | Fainted | Revived | TurnEnded;

export type EventType = BattleEvent['type'];
export {validateEvent} from './validate';
