/** Flags, notes and the Markdown report of a battle. */
import {advise, clearCalcCache, type BattleEvent, type BattleState, type ObservedMine, type TurnOptions} from '../../packages/vgc-core/src';
import {findMon} from '../../packages/vgc-core/src/state/reducer';
import {myText} from './reasons';
import {realText} from './replay';
import {rankOf, type UnmatchedReason} from './replay-common';

export interface Comment {
  kind: 'flag' | 'note';
  text: string;
  turn: number;
  /** A flag keeps what was on the board and the first choices then, so a later `undo` or `fix` does not change it. */
  board?: string[];
  top?: string[];
}

export interface Review {
  /** The engine's first choice and its value. */
  top?: string;
  real: string;
  rank?: number;
  of?: number;
  unmatched?: UnmatchedReason;
  /** The rank, or why there is none. */
  verdict: string;
}

type Real = [ObservedMine | undefined, ObservedMine | undefined];
const signed = (x: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;

/** Compare what I really did with the engine's list for the state before the turn. */
export function review(
  state: BattleState, real: Real, how: {complete: 'full' | 'partial' | 'none'; unreliable: boolean; missing?: (string | undefined)[]}, opts: TurnOptions, cold: boolean,
): Review {
  const out: Review = {real: realText(state, real, how.missing), verdict: 'not ranked'};
  if (state.sides.me.actives.every(a => a === null) || state.sides.opp.actives.every(a => a === null)) return out;
  if (cold) clearCalcCache();
  const found = advise(state, {...opts, keepOutcomes: true});
  const top = found.outcomes?.joints.find(j => j.key === found.ranked[0]?.key);
  if (top) out.top = `${myText(state, top)}   EV ${signed(found.ranked[0].ev)}`;
  if (how.unreliable || !found.ranked.length) return out;
  if (how.complete === 'none') return {...out, verdict: 'not ranked: none of your actions was seen'};
  const k = rankOf(state, found, real);
  if ('rank' in k) {
    return {...out, rank: k.rank, of: found.ranked.length, verdict: `rank ${k.rank} of ${found.ranked.length} in the engine's list, EV ${signed(found.ranked[k.rank - 1].ev)}`};
  }
  const why = k.unmatched === 'pruned' ? 'the search limits left it out' : k.unmatched === 'unknown-move' ? 'a move that is not on the sheet' : 'the engine does not allow it here';
  return {...out, unmatched: k.unmatched, verdict: `not in the engine's list: ${why}`};
}

/**
 * My action of each slot, read from one turn's typed events. `before` is the state at the start of the turn: slots and targets are
 * those it had. A switch for a fainted Pokémon is not a choice.
 */
export function observedMine(before: BattleState, events: readonly BattleEvent[]): Real {
  const real: Real = [undefined, undefined];
  const slotOf = (side: 'me' | 'opp', species: string): 0 | 1 | undefined => {
    const i = findMon(before, side, species);
    const s = i < 0 ? -1 : before.sides[side].actives.indexOf(i);
    return s === 0 || s === 1 ? s : undefined;
  };
  for (const e of events) {
    if (e.type === 'MoveUsed' && e.side === 'me') {
      const slot = slotOf('me', e.species);
      if (slot === undefined || real[slot]) continue;
      const foe = e.target && !e.targetAlly ? slotOf('opp', e.target) : undefined;
      const self = findMon(before, 'me', e.species);
      const mega = events.some(x => x.type === 'FormeChanged' && x.side === 'me' && x.forme.includes('-Mega') && findMon(before, 'me', x.species) === self);
      real[slot] = {kind: 'move', move: e.move, ...(foe === undefined ? {} : {target: {kind: 'foe', slot: foe}}), ...(mega ? {mega: true} : {})};
    } else if (e.type === 'SwitchedIn' && e.side === 'me' && e.replaces) {
      const slot = slotOf('me', e.replaces);
      const to = findMon(before, 'me', e.species);
      if (slot === undefined || real[slot] || to < 0 || before.sides.me.team[findMon(before, 'me', e.replaces)].fainted) continue;
      real[slot] = {kind: 'switch', to};
    }
  }
  return real;
}

export interface ReportTurn {turn: number; review: Review; they?: string}

export function reportLines(title: string, turns: readonly ReportTurn[], comments: readonly Comment[], result?: string): string[] {
  const out = [`# ${title}`, '', '## Turns'];
  if (!turns.length) out.push('', 'No turn with actions yet.');
  for (const t of turns) {
    out.push('', `### Turn ${t.turn}`, '', `- engine's first choice: ${t.review.top ?? '(none)'}`, `- played: ${t.review.real}`, `- ${t.review.verdict}`);
    if (t.they) out.push(`- opponent: ${t.they}`);
  }
  if (comments.length) out.push('', '## Flags and notes');
  for (const c of comments) {
    out.push('', `### ${c.kind === 'flag' ? 'Flag' : 'Note'}, turn ${c.turn}: ${c.text}`);
    if (c.board) out.push('', '```', ...c.board, '```');
    if (c.top?.length) out.push('', ...c.top.map((l, i) => `${i + 1}. ${l}`));
  }
  if (result) out.push('', result);
  return out;
}
