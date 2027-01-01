import type {SideId} from '../types';
import type {SpreadArr} from '../data/usage';
import type {CalcMon, FieldState, StatusCondition} from '../calc/types';
import type {BoostId} from '../state/types';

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

export interface TurnMove {
  side: SideId;
  idx: number;
  move: string;
  confidence: number;
  /** Moved out of the order that speed gives (a partner's Round). */
  outOfOrder?: boolean;
  /** Pokémon whose queued move changed after this move (Encore): their order against it says nothing. */
  requeued?: {side: SideId; idx: number}[];
}

/** Live battle values of one Pokémon that the calc needs (the set part comes from a candidate or my paste). */
export interface LiveMon {
  /** Current forme if it differs from the team name. */
  form?: string;
  hpPct: number;
  status: StatusCondition | null;
  boosts: Record<BoostId, number>;
  itemConsumed: boolean;
}

/** The last damaging move, waiting for the HpChanged events of its targets. */
export interface PendingHit {
  attackerSide: SideId;
  attackerIdx: number;
  move: string;
  /** Target team indices on the defending side. */
  targets: number[];
  /** 1 or 2 (spread reduction). */
  targetCount: 1 | 2;
  /** A single-target move with no reported target and two possible targets. Never used as evidence. */
  ambiguous: boolean;
  /** Defender HP% before the move, by team index. */
  hpBefore: Record<number, number>;
  /** Attacker as it was when it moved. */
  attackerLive: LiveMon;
  /** My attacker as the calc sees it (side 'me' only). */
  attackerCalc?: CalcMon;
  field: FieldState;
  /** Targets whose HpChanged was already used. */
  used: number[];
}

/** An item that should have shown a message by now. Resolved at the next MoveUsed or TurnEnded. */
export interface ArmedTrigger {
  idx: number;
  item: string;
  confidence: number;
}

export interface InferenceState {
  /** Index-aligned with state.sides.opp.team. */
  opp: MonInference[];
  turn: {
    n: number;
    moves: TurnMove[];
    /** `side:idx` of the Pokémon below full HP when the first move of the turn happened (Gale Wings). */
    notFull?: string[];
    /** Pokémon that got Helping Hand this turn. */
    helped?: {side: SideId; idx: number}[];
  };
  /** Opponent team index that Mega Evolved; undefined until it happens. */
  megaUsed?: number;
  pending?: PendingHit;
  armed: ArmedTrigger[];
  /** Exact HP points of my Pokémon, by team index, from events that carried `hp`. */
  myHp: Record<number, number>;
}
