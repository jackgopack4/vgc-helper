import type {SearchOutcomes} from './rescore';
import type {Warning} from '../types';
import type {BattleState, Slot} from '../state/types';
import type {InferConfig} from '../infer/config';

export type Level = 'beginner' | 'intermediate' | 'advanced';
export const LEVELS: readonly Level[] = ['beginner', 'intermediate', 'advanced'];

/** Where a move goes. Foe and ally slots are field slots, not team indices. */
export type TargetRef =
  | {kind: 'foe'; slot: Slot}
  | {kind: 'ally'}
  | {kind: 'spreadFoes'}
  | {kind: 'spreadAll'}
  | {kind: 'self'} | {kind: 'side'} | {kind: 'field'};

export type Action =
  /** `then`: the bench mon a pivot move (U-turn, Parting Shot, ...) switches to; absent with an empty bench (M7b A9). */
  | {kind: 'move'; slot: Slot; move: string; target: TargetRef; mega?: true; then?: number}
  | {kind: 'switch'; slot: Slot; to: number}
  | {kind: 'pass'; slot: Slot};

export interface JointAction {actions: [Action, Action]; key: string}

/** Opponent action. `to: 'unknown'` is a switch to a brought mon not yet seen. */
export type OppAction =
  | {kind: 'move'; slot: Slot; idx: number; move: string; target: TargetRef}
  | {kind: 'switch'; slot: Slot; idx: number; to: number | 'unknown'}
  | {kind: 'pass'; slot: Slot};
export interface OppJoint {actions: [OppAction, OppAction]; key: string}
export interface OppJointProb {joint: OppJoint; p: number}

export interface LevelFeatures {
  /** Per HP% of expected damage, capped at the target's HP. */
  damage: number;
  /** Per unit of KO probability. */
  ko: number;
  /** Per log2 of the move's type effectiveness on the target. */
  typeEff: number;
  /** Adds protectThreat * (my best KO prob on this mon) to P(Protect). */
  protectThreat: number;
  /** Adds switchThreat * (my best KO prob on this mon) to P(switch). 0 = threat does not matter. */
  switchThreat: number;
  /** Multiplies the speed-control value of Tailwind, Trick Room, Icy Wind, Electroweb, Thunder Wave. */
  speedControl: number;
  /** Multiplies the flinch value of Fake Out (0: Fake Out is only its damage). */
  fakeOut: number;
  /** Flat score of a status move with no other feature. */
  statusBase: number;
  /** Joint: bonus when both hit one target and only the pair KOs. */
  focusFire: number;
  /** Joint: penalty when both hit one target and one alone KOs. */
  overkill: number;
  /** Joint: penalty when both Protect. */
  doubleProtect: number;
}

export interface LevelConfig {
  implemented: boolean;
  /** Softmax temperature in score units (HP% points). */
  temperature: number;
  /** P(Protect) per mon before situational terms, times P(has a Protect move). */
  protectBase: number;
  protectMax: number;
  /** P(voluntary switch) per mon when a bench mon exists. 0 = never. */
  switchRate: number;
  /** The most that `switchThreat` can raise P(switch) to. A `switchRate` above it stands. */
  switchMax: number;
  features: LevelFeatures;
  /** What the policy can see. */
  aware: {myMega: boolean; terrain: boolean; abilities: boolean};
  /** Advanced only. Kept for Phase 2+, not read in Phase 1. */
  depth?: number; beamWidth?: number; predictSwitchIns?: boolean; partnerProtectOnSwitch?: boolean;
}

export type Posterior = Record<Level, number>;
export type LevelMode = {kind: 'posterior'} | {kind: 'fixed'; level: Level} | {kind: 'worstCase'};

export type StageStat = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type StageDelta = Partial<Record<StageStat, number>>;
export type CureStatus = 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz';

export interface ValueWeights {
  hp: number; ko: number; field: number; tailwind: number; trickRoom: number; status: number;
  /** HP points per stat stage. A negative stage on my side, or a positive one on theirs, counts against me. M8 fits this. */
  stage: Record<StageStat, number>;
  /** What curing a status is worth, in the same points as `STATUS_VALUE` (Natural Cure on switch-out). M8 fits this. */
  cure: Record<CureStatus, number>;
  /** What knocking off a held item is worth, in HP points (Knock Off). M8 fits this. */
  itemLoss: number;
  /** Expected future entries per bench mon, for the entry-hazard cost (M7c C8). 1 = each live bench mon enters once. M8 fits this. */
  hazardEntries: number;
  /** What breaking a Focus Sash is worth, in HP points: hazard damage takes it off full HP (M7c C8). M8 fits this. */
  sashBreak: number;
  /** Weight of an active mon's later switch-out and back in against the hazards (M7c C8). M8 fits this. */
  hazardActive: number;
  /** What one screen on the field is worth, in HP points, when it is removed or swapped (Defog, Court Change; M7c C8). M8 fits this. */
  screen: number;
  /** Turns of a new screen's benefit beyond this one that count when a screen is set (M7c C5). The turn it is set is in the damage. M8 fits this. */
  screenHorizon: number;
  /** What a Choice lock on the target is worth, in HP points (Trick, Switcheroo; M7c C6). M8 fits this. */
  choiceLock: number;
  /** What a mon that cannot leave before its Perish count ends is worth losing, in HP points (M7c C6). M8 fits this. */
  perish: number;
  /** What one forced switch costs, in HP points: the loss of a mon that can leave before its count ends (Perish Song; M7c C6). M8 fits this. */
  perishSwitchCost: number;
  /** What confusion on the target is worth, in HP points (Hurricane and the other confusion secondaries; M7c C6). M8 fits this. */
  confusion: number;
  /** An accuracy stage drop on the target counts as this share of an Attack and of a Special Attack drop (M7c C6). M8 fits this. */
  accDropEquiv: number;
  /** HP points of value when Leech Seed lands on a target with no seed (M7c C10). */
  leechSeed: number;
  /** Below this chance that Knock Off took the item first, the extra calc for the item-less hit is skipped (M7c C12c). M8 fits this. */
  itemGoneMin: number;
  /** Weight of a heal that comes next turn (Wish) against one that comes now (M7c C5). M8 fits this. */
  delayed: number;
}

export interface SearchCaps {
  maxMyJoints: number;
  maxPairs: number;
  oppTopK: number;
  maxOppMoves: number;
  minOppMoveProb: number;
  candidateMass: number;
  maxCandidates: number;
  maxUnknownBench: number;
  /** Skip moves that always fail (Fake Out after the first turn). Stored as 0 or 1 so the config stays numeric. */
  pruneFailing: boolean;
  allowAllyAttacks: boolean;
}

export interface TurnConfig {
  levels: Record<Level, LevelConfig>;
  prior: Posterior;
  mode: LevelMode;
  posterior: {likelihoodFloor: number; levelFloor: number};
  value: ValueWeights;
  search: SearchCaps;
  /** Passed to expectedDamage and outspeedProb as `forms`. */
  view: 'worst' | 'actual';
}

export type TurnConfigOverride = {
  [K in keyof TurnConfig]?: TurnConfig[K] extends object ? DeepPartial<TurnConfig[K]> : TurnConfig[K];
};
export type DeepPartial<T> = T extends readonly unknown[] ? T : T extends object ? {[K in keyof T]?: DeepPartial<T[K]>} : T;

export type TurnProfile = 'cli' | 'device';

export interface TurnOptions {
  profile?: TurnProfile;
  config?: TurnConfigOverride;
  infer?: Partial<InferConfig>;
  /** Keep the pair outcomes in `result.outcomes` for `rescore` (M8 S7a). */
  keepOutcomes?: boolean;
}

export type TurnWarning = Warning;

export type ObservedOpp =
  | {kind: 'move'; move: string; targetIdx?: number; /** Where the move went, from the opponent's view, when it resolved to a single mon. */ target?: TargetRef}
  | {kind: 'switch'; to: number; /** The mon had not been seen at the decision point. */ unseen?: true};

export interface LevelTracker {
  posterior: Posterior;
  pending?: {
    turn: number;
    /** Opponent slot to team index at the decision point. */
    actives: [number | null, number | null];
    /** Full (untruncated) joint policy per implemented level, computed on the decision state. */
    dists: Partial<Record<Level, OppJointProb[]>>;
    obs: [ObservedOpp | undefined, ObservedOpp | undefined];
    /** Min confidence of the events that filled obs. */
    conf: number;
    /** Slots whose action was outside the enumerated list. */
    unmodeled: number;
  };
  history: {turn: number; likelihood: Partial<Record<Level, number>>; posterior: Posterior; unmodeled: number}[];
}

export interface RecommendationPart {
  slot: Slot;
  species: string;
  action: Action;
  /** "Heat Wave (Mega)", "Switch to Kingambit", "Protect". */
  label: string;
  /** Species, or 'both foes'. */
  target?: string;
  /** Min and max percent over the candidate mixture, from the table. */
  dmgPct?: [number, number];
  /** [after blocks and order, if it lands] whole percent. */
  koPct?: [number, number];
}

export interface RiskNote {code: string; text: string; evLoss: number}

export interface Recommendation {
  joint: JointAction;
  key: string;
  ev: number;
  evByLevel: Partial<Record<Level, number>>;
  parts: [RecommendationPart, RecommendationPart];
  risk?: RiskNote;
}

export interface SearchStats {
  myJoints: number; oppJoints: number; pairs: number; truncated: boolean;
  tableEntries: number; calcCalls: number; calcComputed: number;
}

export interface SearchResult {
  /** At most 3, ev desc then key asc. */
  top: Recommendation[];
  /** Every evaluated joint, for M8 rank lookups. */
  ranked: {key: string; ev: number}[];
  opponent: {posterior: Posterior; mode: LevelMode; byLevel: Partial<Record<Level, OppJointProb[]>>};
  stats: SearchStats;
  warnings: TurnWarning[];
  /** Present only with `TurnOptions.keepOutcomes`. */
  outcomes?: SearchOutcomes;
  /** A first answer from a smaller search. The full answer of the same job replaces it. */
  provisional?: true;
}

/** Caps that may differ for the first answer. Every other cap equals the full search, so the two share pairs. */
export interface FirstCaps {maxMyJoints?: number; oppTopK?: number; maxPairs?: number}

export interface TurnJobOptions extends TurnOptions {
  /** Absent: no provisional answer; the job gives only the full result. */
  first?: FirstCaps;
}

export type TurnJobPhase = 'setup' | 'policy' | 'joints' | 'firstPairs' | 'firstAnswer' | 'fullPairs' | 'fullAnswer' | 'done';

export interface TurnJobProgress {
  /** The phase of the next unit. */
  phase: TurnJobPhase;
  /** Units run so far. */
  units: number;
  provisionalReady: boolean;
  done: boolean;
  /** Known after `joints`; 0 before. Unique pairs of the full search. */
  pairsTotal: number;
  pairsDone: number;
}

export interface TurnJob {
  /** The input state, by reference. A shown answer is stale when the current state is a different object. */
  readonly state: BattleState;
  /** Run at most `maxUnits` units. `Infinity` runs to the end. NaN, negative or 0 runs nothing. Never throws on game input. */
  step(maxUnits: number): TurnJobProgress;
  progress(): TurnJobProgress;
  /** The first answer, with `provisional: true`, or undefined before it is ready or when `first` is absent. */
  provisional(): SearchResult | undefined;
  /** The full answer, or undefined before `done`. */
  result(): SearchResult | undefined;
}
