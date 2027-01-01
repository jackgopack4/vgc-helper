/**
 * `set` commands: edits of the board itself, for made-up positions and corrections. An edit is not evidence about the opponent, so it
 * is not a `BattleEvent`; the CLI applies it outside `observe`.
 */
import type {StatusCondition} from '../calc/types';
import type {BoostId} from '../state/types';
import type {SideId} from '../types';

export type SideCondition = 'tailwind' | 'reflect' | 'lightScreen' | 'auroraVeil';
export type Room = 'trickRoom' | 'gravity' | 'magicRoom' | 'wonderRoom';

/** `turns` counts the turns left, including this one; 0 ends the condition. `species` is the name on the team. */
export type Edit =
  | {what: 'turn'; turn: number}
  | {what: 'side'; side: SideId; condition: SideCondition; turns: number}
  | {what: 'room'; room: Room; turns: number}
  | {what: 'weather' | 'terrain'; name: string | null; turns: number}
  | {what: 'hp'; side: SideId; species: string; hpPct: number}
  | {what: 'boost'; side: SideId; species: string; stat: BoostId; stage: number}
  | {what: 'status'; side: SideId; species: string; status: StatusCondition | null}
  | {what: 'item'; side: SideId; species: string; item: string | null}
  | {what: 'presence'; side: SideId; species: string; fresh: boolean}
  /** The Pokémon on the field, by slot. */
  | {what: 'field'; me: string[]; opp: string[]};
