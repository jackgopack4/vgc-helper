import type {InferConfig} from '../infer/config';
import type {OpponentSheet, PokemonSet, Warning} from '../types';
import type {PreviewConfigOverride} from './config';

export interface PreviewInput {
  /** 4..6 sets, in the player's order. Indices in the output refer to this array. */
  me: PokemonSet[];
  /** 1..6 opponent species (preview names). May be empty only when `oppSheets` is given. */
  opp: string[];
  /** Open team sheet. Never has stat points. */
  oppSheets?: OpponentSheet[];
}

export interface PreviewOptions {
  /** Deep partial of PREVIEW_CONFIG. */
  config?: PreviewConfigOverride;
  /** Merged over `{maxCandidates: candidateCap}` and handed to M5's initInference. */
  infer?: Partial<InferConfig>;
  /** Default 3. */
  topN?: number;
  /** Passed to the M5 queries. Default 'worst'. */
  forms?: 'worst' | 'actual';
  /** PREVIEW_PROFILES preset (candidateCap, oppMoves). Default 'cli'. An explicit config wins. */
  profile?: 'cli' | 'device';
}

export type TermName = 'coverage' | 'exposure' | 'speed' | 'synergy' | 'megaClash';

export interface MoveRoles {
  fakeOut: boolean;
  redirect: boolean;
  tailwind: boolean;
  trickRoom: boolean;
  protect: boolean;
  wideGuard: boolean;
  helpingHand: boolean;
  setup: boolean;
  /** Number of speed-dropping moves in the set. */
  speedDrops: number;
  megaHolder: boolean;
  /** Damaging moves whose calc target is allAdjacentFoes / allAdjacent. */
  spreadFoes: string[];
  spreadAll: string[];
}

/** My mon i attacking opponent j. */
export interface DealtCell {
  best?: string;
  meanPct: number;
  koProb: number;
  /** 0..1, after reliability and the low-confidence shrink. */
  pressure: number;
  moves: {move: string; meanPct: number; koProb: number; pressure: number}[];
  /** The best move hits two targets. */
  spread: boolean;
}
/** Opponent j attacking my mon i. */
export interface TakenCell {
  best?: string;
  meanPct: number;
  koProb: number;
  /** E[max] over the opponent's top moves. */
  pressure: number;
  moves: {move: string; p: number; meanPct: number; koProb: number; pressure: number}[];
}
/** P(my mon moves before opponent j) = oppSecond + tie / 2, in three field states. */
export interface SpeedCell { first: number; firstTW: number; firstTR: number }

export interface PreviewMatrix {
  n: {me: number; opp: number};
  /** All three are indexed [myIdx][oppIdx]. */
  dealt: DealtCell[][];
  taken: TakenCell[][];
  speed: SpeedCell[][];
  /** Sums to 1. */
  oppWeight: number[];
  /** 0 = trusted, up to 1 = neutral only. */
  oppShrink: number[];
  oppFlags: string[][];
  roles: MoveRoles[];
  /** Per my mon: move types it takes no damage from (type chart or ability). Used by the spread-move synergy. */
  immuneTo: string[][];
  names: {me: string[]; opp: string[]};
  /**
   * Present when two or more Mega holders are on my team. For each holder, its rows with the holder in base
   * forme (it did not Mega Evolve; base-forme first ability). The normal rows have the holder as its Mega.
   */
  base?: Record<number, BaseRows>;
}
/** One Mega holder's rows in base forme, indexed by opponent. */
export interface BaseRows {dealt: DealtCell[]; taken: TakenCell[]; speed: SpeedCell[]; immuneTo: string[]}

export interface PreviewOption {
  /** Indices into input.me, ascending. */
  bring4: number[];
  lead2: [number, number];
  back2: [number, number];
  /** Index of the holder that Mega Evolves; undefined when no holder is in `bring4`, or when two holders were scored without base rows. */
  mega?: number;
  score: number;
  /** One line, at most 160 chars. */
  reason: string;
  /** Raw term values. */
  terms: Record<TermName, number>;
  /** sign * weight * term. */
  contributions: Record<TermName, number>;
}

export interface PreviewResult {
  options: PreviewOption[];
  matrix: PreviewMatrix;
  warnings: Warning[];
  names: {me: string[]; opp: string[]};
  calcs: {computed: number; hits: number};
  optionsScored: number;
}
