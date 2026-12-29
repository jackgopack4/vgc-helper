import type {SideId} from '../types';
import type {SpreadArr} from '../data/usage';
import type {CalcMon, FieldState} from '../calc/types';

/** One hypothesis for an opponent Pokémon's hidden set. Moves are not part of a candidate (see moveProbs). */
export interface Candidate {
  /** Stable id: forme|nature|sp|item|ability. */
  key: string;
  /** Usage entry forme (the base species or a Mega forme). */
  forme: string;
  /** Forme the calc uses until this Pokémon Mega Evolves. */
  baseForme: string;
  nature: string;
  /** hp atk def spa spd spe, in stat points. */
  sp: SpreadArr;
  item?: string;
  ability?: string;
  /** Normalized weight. The weights of one Pokémon sum to 1. */
  w: number;
  /** From a residual or fallback archetype rather than a usage spread. */
  generic?: true;
}

export type InferMode = 'closed' | 'open' | 'default';

export interface MonInference {
  /** Team identity (the preview name). */
  species: string;
  mode: InferMode;
  candidates: Candidate[];
  revealedMoves: string[];
  /** Moves shown since this Pokémon last switched in (choice-lock evidence). */
  stint: {movesSinceSwitch: string[]};
  /** Moves listed on an open sheet (canonical names). Present in open mode only. */
  sheetMoves?: string[];
  /** Guessed moves for a species with no usage data. Present in default mode only. */
  guessMoves?: string[];
  lowConfidence: boolean;
  /** 'NatureNotInUsage', 'NoUsageData', 'EvidenceContradictsAll', 'UnknownSpecies', ... */
  flags: string[];
}

export interface TurnMove {side: SideId; idx: number; move: string}

/** The last damaging move of one side, waiting for the HpChanged events of its targets. */
export interface PendingHit {
  attackerSide: SideId;
  attackerIdx: number;
  move: string;
  /** Target team indices (alive defenders at the time of the move). */
  targets: number[];
  /** 1 or 2 (spread reduction). */
  targetCount: 1 | 2;
  /** Defender HP% before the move, by team index. */
  hpBefore: Record<number, number>;
  /** Attacker as the calc saw it when it moved (live HP, boosts, status). */
  attacker: CalcMon;
  field: FieldState;
  /** Targets whose HpChanged was already used as evidence. */
  used: number[];
}

export interface InferenceState {
  /** Index-aligned with state.sides.opp.team. */
  opp: MonInference[];
  turn: {n: number; moves: TurnMove[]};
  /** Opponent team index that Mega Evolved; undefined until it happens. */
  megaUsed?: number;
  pending?: PendingHit;
  /** Exact HP points of my Pokémon, by team index, from events that carried `hp`. */
  myHp: Record<number, number>;
}
