/**
 * A replay as a battle. The battle file keeps only the replay's name, the side and one entry for each turn reached; the log is read
 * again on load. Nothing here hands out a turn before it is asked for.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseReplay, type ParsedReplay, type Player} from '../replay/parse';
import {currentForme} from '../../packages/vgc-core/src/state/select';
import type {BattleEvent, BattleState, ObservedMine, PokemonSet} from '../../packages/vgc-core/src';
import {startEvents, viewOf} from './replay-common';
import {oppName, plain, sideName} from './names';

export interface ReplayRef {ref: string; side: Player}

const root = resolve(__dirname, '../..');
const FOLDERS = ['fixtures/replays', 'fixtures/replays-fresh'];

/** A replay id from the fixtures, or a path to a log file. */
export function findLog(ref: string): string | undefined {
  if (/^[A-Za-z0-9-]+$/.test(ref)) {
    for (const f of FOLDERS) {
      const p = join(root, f, `${ref}.log`);
      if (existsSync(p)) return p;
    }
  }
  return existsSync(ref) ? resolve(ref) : undefined;
}

export interface OpenReplay {
  sets: PokemonSet[];
  side: Player;
  start: BattleEvent[];
  /** The events of turn `n`, or undefined past the end. */
  turn(n: number): {events: BattleEvent[]; real: [ObservedMine | undefined, ObservedMine | undefined]; complete: 'full' | 'partial' | 'none'; unreliable: boolean} | undefined;
  /** True when `n` is the last turn: only then may the result be told. */
  isLast(n: number): boolean;
  won: boolean | undefined;
}

/** Throws with a message when the log cannot be used. */
export function openReplay({ref, side}: ReplayRef): OpenReplay {
  const path = findLog(ref);
  if (!path) throw new Error(`no replay "${ref}": give an id from fixtures/replays or a path to a .log file`);
  const r: ParsedReplay = parseReplay(readFileSync(path, 'utf8'), {id: ref});
  if (!r.sheets) throw new Error(`replay "${ref}" has no open team sheets, so it cannot be used`);
  const turns = r.turns.filter(t => t.n > 0);
  return {
    sets: r.sheets[side].sets, side, start: startEvents(r, side),
    turn(n) {
      const t = turns.find(x => x.n === n);
      if (!t) return undefined;
      return {events: t.events[viewOf(side)], real: t.observed[side].slots, complete: t.observed[side].complete, unreliable: t.unreliable};
    },
    isLast: n => n >= Math.max(0, ...turns.map(t => t.n)),
    won: r.winner === null ? undefined : r.winner === side,
  };
}

const activeName = (s: BattleState, side: 'me' | 'opp', slot: number): string => {
  const i = s.sides[side].actives[slot];
  return i === null || i === undefined ? '(empty)' : sideName(s, side, currentForme(s.sides[side].team[i]));
};

/** What I really did, on the state before the turn. */
export function realText(s: BattleState, real: readonly (ObservedMine | undefined)[]): string {
  const parts = real.flatMap((o, slot) => {
    if (!o) return [];
    const who = activeName(s, 'me', slot);
    if (o.kind === 'switch') return [`${who}: switch to ${o.to === undefined ? '?' : plain(currentForme(s.sides.me.team[o.to]))}`];
    const t = o.target;
    const at = t?.kind === 'foe' ? ` → ${activeName(s, 'opp', t.slot)}` : t?.kind === 'ally' ? ' → partner' : '';
    return [`${who}: ${o.move}${o.mega ? ' (Mega)' : ''}${at}`];
  });
  return parts.join(' | ') || '(nothing seen)';
}

/** What the opponent really did: their moves and voluntary switches in the turn's events. */
export function opponentText(s: BattleState, events: readonly BattleEvent[]): string {
  const parts = events.flatMap(e => {
    if (e.type === 'MoveUsed' && e.side === 'opp') return [`${oppName(s, e.species)}: ${e.move}${e.target ? ` → ${sideName(s, e.targetAlly ? 'opp' : 'me', e.target)}` : ''}${e.failed ? ' (failed)' : ''}`];
    if (e.type === 'SwitchedIn' && e.side === 'opp') return [`${oppName(s, e.species)} came in${e.replaces ? ` for ${oppName(s, e.replaces)}` : ''}`];
    return [];
  });
  return parts.join(', ') || '(no action seen)';
}
