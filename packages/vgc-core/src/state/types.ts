import type {PokemonSet, OpponentSheet, SideId} from '../types';
import type {Hazards, StatusCondition} from '../calc/types';
import type {InferenceState} from '../infer/types';
import type {LevelTracker} from '../turn/types';

export type BoostId = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type Slot = 0 | 1;

/**
 * Volatile conditions the tracker keeps (M7b A4). All clear when the mon leaves the field or faints.
 * Counters that say "turns" count the turns still to come, including the current one, unless noted.
 */
export interface Volatiles {
  /** Taunt turns left (3 when applied). While > 0 the mon cannot pick a status move. */
  taunt?: number;
  /** Encore: the locked move and the turns left (3 when applied). */
  encore?: {move: string; turns: number};
  /** Throat Chop: turns left (2 when applied, data/moves.ts:19396). While > 0 the mon cannot use sound moves (M7c C6). */
  throatChop?: number;
  /** Imprison on this mon: foes cannot use moves it knows (data/moves.ts:9494). Lasts while it stays in (M7c C6). */
  imprison?: boolean;
  /** Torment: the mon cannot use the move it used last (data/moves.ts:19708). Lasts while it stays in (M7c C6). */
  torment?: boolean;
  /**
   * A two-turn move the mon charged and has yet to use (Fly, Dig, Dive, Bounce, Phantom Force, Solar Beam...): `turns` 2 on the charge turn,
   * 1 on the turn it strikes. While set the mon's only action is that move, and Fly, Dig, Dive, Bounce and Phantom Force make it
   * semi-invulnerable until it strikes (`data/conditions.ts:287`, M7c C10). `target`: the foe slot the move was aimed at.
   */
  charging?: {move: string; turns: number; target?: Slot};
  /** Disable: the blocked move and the turns left (4 when applied). */
  disable?: {move: string; turns: number};
  /** Confusion: turns the mon has already spent confused while on the field (0 when applied). */
  confusion?: number;
  /** Substitute HP, as a share of the holder's max HP. */
  substitute?: number;
  /** Perish count as the game shows it (3, 2, 1; 0 = faints at the end of this turn). */
  perish?: number;
  /** Internal: the count was reported this turn, so the turn end does not tick it. */
  perishFresh?: boolean;
  leechSeed?: boolean;
  /** Team index (on the other side) of the mon that planted the seed, from the move that came just before the event. Absent when unknown (M7c C3). */
  leechSeedBy?: number;
  /** Yawn: turns left before sleep (2 when applied). */
  yawn?: number;
  /** Turns the mon has been asleep while on the field. 0 when it fell asleep. Survives a switch-out, as the game's counter does. */
  sleepTurns?: number;
  /** Turns the mon has been frozen while on the field. */
  freezeTurns?: number;
  /** Toxic turns completed while on the field. The next chip is (toxicTurns + 1)/16. */
  toxicTurns?: number;
}

export interface MonState {
  /** Team identity as listed at preview (base forme, e.g. "Charizard"). */
  species: string;
  /** Current forme if it differs (Mega Evolution, Aegislash). */
  form?: string;
  /** The item my mon holds after a swap (Trick, Switcheroo): a name, or null for none. Absent: the item of its set (M7c C6). */
  held?: string | null;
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
  /** Switched in for a mon that was still on the field (switch, pivot, drag): it has had no move action, so this turn does not count. */
  enteredMidTurn?: boolean;
  /** Consecutive turns a Protect-family move worked. A Protect that follows succeeds with chance 1/3^n. A failure resets it to 0. */
  protectStreak: number;
  /** Consecutive turns the mon used Ally Switch, 1 after the first use (M7c C7: success chance is 1/3 per earlier use in a row). */
  allySwitchStreak?: number;
  usedProtectThisTurn: boolean;
  /** The mon has used a move this turn. Taunt lasts one turn longer on a mon that already moved (M7c C4). Cleared at the turn end. */
  movedThisTurn?: boolean;
  /** This turn's Protect-family move failed (the event said so). A Protect that was the turn's last move also fails; `TurnEnded` checks that. */
  protectFailed?: boolean;
  lastMove?: string;
  /** The foe slot that the last move aimed at, when it aimed at one foe (M7c C12d: an Encore repeats the move at this slot). */
  lastTarget?: 0 | 1;
  volatiles?: Volatiles;
}

export interface SideState {
  team: MonState[];
  actives: [number | null, number | null];
  /** Faints that a revival undid. The game's count of fainted allies does not go down when one is revived. */
  revived?: number;
}

export interface Timer {
  /** Turn ends left, including the current turn. The effect is removed when it reaches 0. */
  turnsLeft: number;
  /** The mon that set the field, when the event named it. Only this mon's item extends the field, and only in the turn it was set (M7c C4). */
  setBy?: {side: SideId; species: string};
}
export interface SideFieldState {
  /** Entry hazards against this side's mons. They have no timer. Absent when there are none (M7c C8). */
  hazards?: Hazards;
  tailwind?: Timer;
  reflect?: Timer;
  lightScreen?: Timer;
  auroraVeil?: Timer;
}
export interface FieldTracker {
  weather?: Timer & {name: string};
  terrain?: Timer & {name: string};
  trickRoom?: Timer;
  /** Gravity, Magic Room and Wonder Room (M7b A12). */
  gravity?: Timer;
  magicRoom?: Timer;
  wonderRoom?: Timer;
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
