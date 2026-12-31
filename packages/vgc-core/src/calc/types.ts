import type {SideId, StatPoints} from '../types';

export type Boosts = Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>;
export type StatusCondition = 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';

/** One Pokémon as the calc sees it. Opponent bulk comes from a worst-case spread (see data-build/usage). */
export interface CalcMon {
  species: string;
  level?: number;
  item?: string;
  ability?: string;
  nature?: string;
  statPoints?: Partial<StatPoints>;
  /** 0-100, default 100. */
  hpPct?: number;
  status?: StatusCondition | null;
  /** Stat stages. The tracker applies only what StatChanged events report (an Intimidate drop must arrive as an event). */
  boosts?: Boosts;
  /** Ability is active (Flash Fire boost, Protosynthesis...). */
  abilityOn?: boolean;
  /** Item was used up (turns Unburden on). */
  itemConsumed?: boolean;
  /** Roost this turn: the Flying type is off (a pure Flying type is Normal). Set by the turn resolver (M7c C12e). */
  roosted?: boolean;
  teraType?: string;
  /** Fainted allies of this Pokémon. The calc reads it for Supreme Overlord; Last Respects power is set from it in `makeMove`. */
  alliesFainted?: number;
}

/** Entry hazards on the side whose mons they hurt (M7c C8). The calc ignores them; only the turn resolver reads them. */
export interface Hazards {
  stealthRock?: true;
  spikes?: 1 | 2 | 3;
  toxicSpikes?: 1 | 2;
  stickyWeb?: true;
}
export interface SideEffects {
  hazards?: Hazards;
  reflect?: boolean;
  lightScreen?: boolean;
  auroraVeil?: boolean;
  tailwind?: boolean;
  helpingHand?: boolean;
  friendGuard?: boolean;
}

export interface FieldState {
  /** 'rain' | 'sun' | 'sand' | 'snow' | 'hail' | calc names; null or 'none' clears. */
  weather?: string | null;
  /** 'electric' | 'grassy' | 'misty' | 'psychic' | calc names; null or 'none' clears. */
  terrain?: string | null;
  trickRoom?: boolean;
  /** A Fairy Aura or Dark Aura holder is on the field: all Fairy or Dark moves are 1.33x (M7b A10). */
  fairyAura?: boolean;
  darkAura?: boolean;
  /** Gravity grounds everything; Magic Room turns items off; Wonder Room swaps Defense and Special Defense (M7b A12). */
  gravity?: boolean;
  magicRoom?: boolean;
  wonderRoom?: boolean;
  sides?: Partial<Record<SideId, SideEffects>>;
}

export interface DamageOptions {
  /** Which side the attacker is on. Selects which side's screens and Helping Hand apply. */
  attackerSide: SideId;
  /** Number of targets a spread move will hit (1 or 2). Default 2. With 1, no spread reduction. */
  targets?: 1 | 2;
  isCrit?: boolean;
  /** Fixed hit count for multi-hit moves. */
  hits?: number;
}

export interface DamageResult {
  /** Damage in HP points. */
  min: number;
  max: number;
  /** The 16 damage rolls, ascending, in HP points. Multi-hit moves: per-roll sum across hits. Zero damage: [0]. */
  rolls: number[];
  minPct: number;
  maxPct: number;
  /** Chance to KO in `n` hits: n=0 means it cannot KO at all. */
  koChance: {n: number; pct: number};
  desc: string;
  defenderMaxHp: number;
  /** The attacker's max HP. With `defenderMaxHp` it turns damage dealt into recoil and drain as a share of the attacker's HP. */
  attackerMaxHp: number;
}

export class CalcInputError extends Error {}
