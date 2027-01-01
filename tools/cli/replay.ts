/**
 * A replay as a battle. The battle file keeps only the replay's name, the side and one entry for each turn reached; the log is read
 * again on load. Nothing here hands out a turn before it is asked for.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseReplay, type ParsedReplay, type Player, type SheetMode} from '../replay/parse';
import {currentForme} from '../../packages/vgc-core/src/state/select';
import type {BattleEvent, BattleState, ObservedMine, PokemonSet} from '../../packages/vgc-core/src';
import {startEvents, viewOf} from './replay-common';
import {oppName, plain, sideName} from './names';

/** `sheets` is kept only when closed, so a battle saved before it existed stays open. */
export interface ReplayRef {ref: string; side: Player; sheets?: SheetMode}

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

/** A Pokémon of mine that the log says could not act, with the log's word for why. */
export interface Cant {species: string; reason: string}

export interface OpenReplay {
  sets: PokemonSet[];
  side: Player;
  start: BattleEvent[];
  /** The events of turn `n`, or undefined past the end. */
  turn(n: number): {events: BattleEvent[]; cant: Cant[]; real: [ObservedMine | undefined, ObservedMine | undefined]; complete: 'full' | 'partial' | 'none'; unreliable: boolean} | undefined;
  /** True when `n` is the last turn: only then may the result be told. */
  isLast(n: number): boolean;
  won: boolean | undefined;
}

/** Throws with a message when the log cannot be used. */
export function openReplay({ref, side, sheets}: ReplayRef): OpenReplay {
  const path = findLog(ref);
  if (!path) throw new Error(`no replay "${ref}": give an id from fixtures/replays or a path to a .log file`);
  const r: ParsedReplay = parseReplay(readFileSync(path, 'utf8'), {id: ref, ...(sheets ? {sheets} : {})});
  if (!r.sheets) throw new Error(`replay "${ref}" has no open team sheets, so it cannot be used`);
  const turns = r.turns.filter(t => t.n > 0);
  return {
    sets: r.sheets[side].sets, side, start: startEvents(r, side),
    turn(n) {
      const t = turns.find(x => x.n === n);
      if (!t) return undefined;
      const cant = t.actions[side].flatMap(a => (a.kind === 'cant' && a.reason ? [{species: a.species, reason: a.reason}] : []));
      return {events: t.events[viewOf(side)], cant, real: t.observed[side].slots, complete: t.observed[side].complete, unreliable: t.unreliable};
    },
    isLast: n => n >= Math.max(0, ...turns.map(t => t.n)),
    won: r.winner === null ? undefined : r.winner === side,
  };
}

const activeName = (s: BattleState, side: 'me' | 'opp', slot: number): string => {
  const i = s.sides[side].actives[slot];
  return i === null || i === undefined ? '(empty)' : sideName(s, side, currentForme(s.sides[side].team[i]));
};

const CANT_WORDS: Readonly<Record<string, string>> = {
  par: 'fully paralyzed', flinch: 'flinched', slp: 'asleep', frz: 'frozen', recharge: 'recharging', Disable: 'the move was disabled',
};

/** Why a slot of mine has no action: it fainted before it moved, or the log says what stopped it. */
export function missingWhy(
  s: BattleState, real: readonly (ObservedMine | undefined)[], events: readonly BattleEvent[], cant: readonly Cant[] = [],
): (string | undefined)[] {
  return [0, 1].map(slot => {
    const i = s.sides.me.actives[slot];
    if (real[slot] || i === null || i === undefined) return undefined;
    const is = (species: string): boolean => plain(species) === plain(currentForme(s.sides.me.team[i]));
    if (events.some(e => e.type === 'Fainted' && e.side === 'me' && is(e.species))) return 'fainted before it could act';
    // An `ability:` line names the holder of the ability that stopped a move, not a Pokémon that lost its turn.
    const line = cant.find(c => is(c.species) && !c.reason.startsWith('ability:'));
    return line ? CANT_WORDS[line.reason] ?? `stopped by ${line.reason.replace(/^move: /, '')}` : undefined;
  });
}

/** What I really did, on the state before the turn. `missing` says why a slot has nothing. */
export function realText(s: BattleState, real: readonly (ObservedMine | undefined)[], missing: readonly (string | undefined)[] = []): string {
  const parts = real.flatMap((o, slot) => {
    if (!o) return missing[slot] ? [`${activeName(s, 'me', slot)}: no action (${missing[slot]})`] : [];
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
