import type {PokemonSet, OpponentSheet, SideId} from '../types';
import type {StatusCondition} from '../calc/types';
import type {InferenceState} from '../infer/types';
import type {LevelTracker} from '../turn/types';

export type BoostId = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type Slot = 0 | 1;

export interface MonState {
  /** Team identity as listed at preview (base forme, e.g. "Charizard"). */
  species: string;
  /** Current forme if it differs (Mega Evolution, Aegislash). */
  form?: string;
  /** My own full set. Present for side 'me'. */
  set?: PokemonSet;
  /** Open team sheet entry for an opponent. Never has stat points. */
  sheet?: OpponentSheet;
  brought: boolean;
  active: boolean;
  slot?: Slot;
  hpPct: number;
  fainted: boolean;
  status: StatusCondition | null;
  boosts: Record<BoostId, number>;
  revealed: {moves: string[]; item?: string; itemConsumed: boolean; ability?: string};
  /** Turns since it last switched in; 0 on the turn it enters (Fake Out works only at 0). */
  turnsActive: number;
  /** Consecutive turns a Protect-family move worked. A Protect that follows succeeds with chance 1/3^n. A failure resets it to 0. */
  protectStreak: number;
  usedProtectThisTurn: boolean;
  /** This turn's Protect-family move failed (the event said so). A Protect that was the turn's last move also fails; `TurnEnded` checks that. */
  protectFailed?: boolean;
  lastMove?: string;
}

export interface SideState {
  team: MonState[];
  actives: [number | null, number | null];
}

export interface Timer {
  /** Turn ends left, including the current turn. The effect is removed when it reaches 0. */
  turnsLeft: number;
}
export interface SideFieldState {
  tailwind?: Timer;
  reflect?: Timer;
  lightScreen?: Timer;
  auroraVeil?: Timer;
}
export interface FieldTracker {
  weather?: Timer & {name: string};
  terrain?: Timer & {name: string};
  trickRoom?: Timer;
  sides: Record<SideId, SideFieldState>;
}

export interface BattleState {
  turn: number;
  sides: Record<SideId, SideState>;
  field: FieldTracker;
  /** The last damaging or status move used this turn (cleared at turn end). Used to tell a hit from other HP changes. */
  lastAction?: {side: SideId; idx: number; move: string};
  /** Opponent set inference. Written only by `step` (infer/step.ts); `apply` leaves it as it was. */
  inference?: InferenceState;
  /** Opponent level posterior. Written only by `observe` (turn/track.ts); `apply` and `step` leave it as it was. */
  levels?: LevelTracker;
  /** Previous state for undo. Linked list, so states stay immutable and cheap. */
  prev?: BattleState;
}

export interface StateIssue {
  code: string;
  message: string;
}
export type ApplyResult =
  | {ok: true; state: BattleState; warnings: StateIssue[]}
  | {ok: false; error: StateIssue};
