/**
 * Limit ranking (M8 S6b). For each open limit of the turn engine: on how many replay turns could it matter (exposure), and on
 * how many of those was the top choice close (close-call exposure). This is an upper bound on how often a limit changes the
 * top choice, not a measure of it. Nothing runs `advise`: moves come from the S5 turn records, and items and abilities from
 * the open team sheets and a reducer fold of the log.
 *
 *   npx tsx tools/cli/limit-rank.ts --eval tools/cli/out/eval-<id>.json [--dir fixtures/replays] [--out file.md]
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {applyAll, initBattle, type BattleState, type MonState} from '../../packages/vgc-core/src';
import {allRows} from '../../packages/vgc-core/test/turn/coverage';
import {moveId} from '../../packages/vgc-core/src/turn/movedata';
import {parseReplay, type ParsedReplay, type Player} from '../replay/parse';
import type {TurnRecord} from './eval-replays';
import {bootstrapRate, type Count, type Rate} from './eval-stats';

/** A top-2 EV gap under this is a close call (one eighth of `value.ko`). */
export const CLOSE_GAP = 5;
export const FOLLOW_UP_SHARE = 0.03;
export const OPEN_SHARE = 0.01;

/** What one turn offers: the moves that could be or were used, and what the mons on the field hold at its start. */
export interface Exposure {
  moves: ReadonlySet<string>;
  items: ReadonlySet<string>;
  abilities: ReadonlySet<string>;
}

export interface Limit {
  id: string;
  what: string;
  hit: (e: Exposure) => boolean;
}

const anyMove = (...ids: string[]) => (e: Exposure): boolean => ids.some(m => e.moves.has(m));

/** Paralysis moves are not tagged (the registry calls them `handled`), but the limit's note is about them too. */
const PARALYSIS_MOVES = ['thunderwave', 'nuzzle', 'glare', 'stunspore'];

/** The tagged limits, read from the coverage registry so a tag change reaches the ranking. */
export function taggedLimits(): Limit[] {
  const byTag = new Map<string, string[]>();
  for (const r of allRows()) {
    if (r.kind !== 'move' || !r.entry.limit) continue;
    byTag.set(r.entry.limit, [...(byTag.get(r.entry.limit) ?? []), r.id]);
  }
  return [...byTag].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, ids]) => {
    const moves = id === 'lim:status-this-turn' ? [...ids, ...PARALYSIS_MOVES] : ids;
    return {id, what: `${moves.length} moves`, hit: anyMove(...moves)};
  });
}

const moves = (id: string, ...ids: string[]): Limit => ({id, what: ids.join(', '), hit: anyMove(...ids)});

/** The open limits that have no tag: the S6 list, the below-gate entries of the C12 status, and the C7/C10 "Known limits". */
export const UNTAGGED: readonly Limit[] = [
  moves('pivot-order-50-50', 'uturn', 'voltswitch', 'flipturn', 'partingshot'),
  {
    id: 'sash-two-hits', what: 'a Focus Sash on the field (the resolver applies it only when one single hit can land)',
    hit: e => e.items.has('focussash'),
  },
  {id: 'sash-after-knock-off', what: 'Knock Off with a Focus Sash on the field', hit: e => e.moves.has('knockoff') && e.items.has('focussash')},
  moves('imprison-perish-trap', 'imprison', 'perishsong'),
  {id: 'air-balloon-pop', what: 'Air Balloon on the field', hit: e => e.items.has('airballoon')},
  moves('flat-screen-value', 'reflect', 'lightscreen', 'auroraveil'),
  {
    id: 'charge-boost', what: 'Charge, Electromorphosis, Wind Power',
    hit: e => e.moves.has('charge') || e.abilities.has('electromorphosis') || e.abilities.has('windpower'),
  },
  moves('evasion-moves', 'doubleteam', 'minimize'),
  moves('substitute', 'substitute'),
  {id: 'toxic-corrosion', what: 'Toxic with Corrosion on the field', hit: e => e.moves.has('toxic') && e.abilities.has('corrosion')},
  {
    id: 'random-bench-and-eject', what: 'forced switches, Eject Button',
    hit: e => anyMove('roar', 'whirlwind', 'dragontail', 'circlethrow')(e) || e.items.has('ejectbutton'),
  },
  moves('final-gambit-and-counters', 'finalgambit', 'mirrorcoat', 'metalburst', 'counter'),
  moves('healing-wish', 'healingwish'),
  {id: 'damp', what: 'Damp on the field', hit: e => e.abilities.has('damp')},
  {id: 'trace-doodle', what: 'Trace, Doodle', hit: e => e.abilities.has('trace') || e.moves.has('doodle')},
  moves('ally-switch', 'allyswitch'),
  moves('long-term-weather-terrain', 'raindance', 'sunnyday', 'sandstorm', 'snowscape', 'electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain'),
];

const sheetOf = (m: MonState) => m.set ?? m.sheet;

/** Items and abilities of the live active mons of both sides. */
export function onField(state: BattleState): {items: Set<string>; abilities: Set<string>} {
  const items = new Set<string>(), abilities = new Set<string>();
  for (const side of ['me', 'opp'] as const) {
    for (const i of state.sides[side].actives) {
      const m = i === null || i === undefined ? undefined : state.sides[side].team[i];
      if (!m || m.fainted) continue;
      const item = m.held !== undefined ? m.held : m.revealed.itemConsumed ? null : m.revealed.item ?? sheetOf(m)?.item;
      const ability = m.revealed.ability ?? sheetOf(m)?.ability;
      if (item) items.add(moveId(item));
      if (ability) abilities.add(moveId(ability));
    }
  }
  return {items, abilities};
}

/** The state at the start of every turn of one side, by turn number. Stops where the log stops folding. */
export function turnStates(r: ParsedReplay, side: Player): Map<number, BattleState> {
  const out = new Map<number, BattleState>();
  if (!r.sheets) return out;
  let state = initBattle({me: r.sheets[side].sets});
  const view = side === 'p1' ? 'p1View' : 'p2View';
  for (const t of r.turns) {
    if (t.n > 0) out.set(t.n, state);
    const next = applyAll(state, t.events[view]);
    if (next.error) break;
    state = next.state;
  }
  return out;
}

export function exposureOf(t: TurnRecord, state: BattleState | undefined): Exposure {
  const seen = [...t.real, ...t.observedOpp].flatMap(a => (a && 'move' in a && a.move ? [moveId(a.move)] : []));
  const field = state ? onField(state) : {items: new Set<string>(), abilities: new Set<string>()};
  return {moves: new Set([...t.myLegalMoves, ...t.oppLegalMoves, ...seen]), ...field};
}

export interface RankTurn {replay: string; topGap: number; exposure: Exposure}

export interface RankRow {
  id: string;
  what: string;
  turns: number;
  close: number;
  share: Rate;
  closeShare: Rate;
  verdict: 'follow-up' | 'listed' | 'stays open';
}

export const verdictOf = (closeShare: number): RankRow['verdict'] =>
  closeShare > FOLLOW_UP_SHARE ? 'follow-up' : closeShare >= OPEN_SHARE ? 'listed' : 'stays open';

/** Exposure and close-call exposure per limit, highest close-call share first. Intervals resample whole replays. */
export function rankLimits(turns: readonly RankTurn[], limits: readonly Limit[]): RankRow[] {
  const byReplay = new Map<string, RankTurn[]>();
  for (const t of turns) byReplay.set(t.replay, [...(byReplay.get(t.replay) ?? []), t]);
  const groups = [...byReplay.values()];
  return limits.map(l => {
    const count = (f: (t: RankTurn) => boolean): Count[] => groups.map(g => ({hits: g.filter(f).length, total: g.length}));
    const share = bootstrapRate(count(t => l.hit(t.exposure)));
    const closeShare = bootstrapRate(count(t => l.hit(t.exposure) && t.topGap < CLOSE_GAP));
    return {id: l.id, what: l.what, turns: share.hits, close: closeShare.hits, share, closeShare, verdict: verdictOf(closeShare.rate)};
  }).sort((a, b) => b.close - a.close || b.turns - a.turns || (a.id < b.id ? -1 : 1));
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
const interval = (r: Rate): string => `${pct(r.rate)} [${pct(r.lo)}, ${pct(r.hi)}]`;

export function rankReport(rows: readonly RankRow[], turns: number, closeTurns: number, runId: string): string {
  const table = rows.map(r => `| ${r.id} | ${r.turns} | ${r.close} | ${interval(r.share)} | ${interval(r.closeShare)} | ${r.verdict} |`);
  return [
    `Run \`${runId}\`: ${turns} advised turns, both sides; ${closeTurns} are close calls (top-2 EV gap under ${CLOSE_GAP}).`,
    'Exposure counts a turn where the limited move is in a legal action of either side or was observed, or (for items and abilities)',
    'a holder is on the field. **This is an upper bound on how often a limit could change the top choice, not a measured top-1 change.**',
    'Intervals are 95% seeded bootstrap over replays.',
    '',
    '| limit | turns exposed | close-call turns | share of all turns | close-call share of all turns | verdict |',
    '| --- | --- | --- | --- | --- | --- |',
    ...table,
    '',
  ].join('\n');
}

/** Records of an `eval:replays` JSON joined with the field state of their turns. Turns without a ranking are left out. */
export function rankTurns(sides: readonly {replay: string; side: Player; turns: TurnRecord[]}[], logs: (id: string) => string): RankTurn[] {
  const parsed = new Map<string, ParsedReplay>();
  return sides.flatMap(s => {
    let r = parsed.get(s.replay);
    if (!r) parsed.set(s.replay, r = parseReplay(logs(s.replay), {id: s.replay}));
    const states = turnStates(r, s.side);
    return s.turns.filter(t => t.topGap !== undefined)
      .map(t => ({replay: s.replay, topGap: t.topGap!, exposure: exposureOf(t, states.get(t.turn))}));
  });
}

export function runRank(argv: readonly string[], print: (line: string) => void): number {
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const file = flag('--eval'), dir = flag('--dir') ?? 'fixtures/replays', out = flag('--out');
  if (!file) { print('--eval <eval json> is required'); return 2; }
  const data = JSON.parse(readFileSync(file, 'utf8')) as {runId: string; sides: {replay: string; side: Player; turns: TurnRecord[]}[]};
  const turns = rankTurns(data.sides, id => readFileSync(join(dir, `${id}.log`), 'utf8'));
  const rows = rankLimits(turns, [...taggedLimits(), ...UNTAGGED]);
  const md = rankReport(rows, turns.length, turns.filter(t => t.topGap < CLOSE_GAP).length, data.runId);
  if (out) writeFileSync(out, md);
  print(md);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runRank(process.argv.slice(2), line => console.log(line));
}
