/**
 * Replay evaluation (M8 S5). Each replay is scored from both sides: at every turn the engine advises from the events before that
 * turn, and the report says where the player's real joint action ranks and how well each opponent level explains the other player.
 *
 *   npm run eval:replays -- --run-id <id> [--dir fixtures/replays] [--out tools/cli/out] [--limit n] [--sensitivity 5]
 *     [--report file.md] [--machine "text"] [--no-cache]
 *
 * The clock is read only for timings; every file name comes from `--run-id`.
 */
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  advise, clearCalcCache, initBattle, legalActions, matchJoint, observe, oppPolicy, selectPreview, TURN_CONFIG,
  type BattleEvent, type BattleState, type JointAction, type Level, type ObservedMine, type PokemonSet, type TurnOptions,
} from '../../packages/vgc-core/src';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {LEVELS, type LevelTracker, type OppJointProb, type SearchResult} from '../../packages/vgc-core/src/turn/types';
import {levelLikelihood, obsMatches, observedInList} from '../../packages/vgc-core/src/turn/levels';
import {STALL_MOVES, moveId} from '../../packages/vgc-core/src/turn/movedata';
import {parseReplay, warningCounts, type ParsedReplay, type Player} from '../replay/parse';
import type {SpRule} from '../replay/statpoints';
import {bootstrapRate, mean, median, type Count, type Rate} from './eval-stats';

export const OPTS: TurnOptions = {infer: {hpRounding: 'floor'}};
const PLAYERS: readonly Player[] = ['p1', 'p2'];
const other = (p: Player): Player => (p === 'p1' ? 'p2' : 'p1');
const plain = (s: string): string => s.replace(/-Mega(-[XYZ])?$/, '');
/** A replay with more than this share of unreliable turns is left out of the S7 fit. */
const UNRELIABLE_LIMIT = 0.05;

/** `unknown-move`: not in the sheet. `illegal-in-engine`: no legal action of that slot agrees. `pruned`: legal, but not evaluated. */
export type UnmatchedReason = 'unknown-move' | 'illegal-in-engine' | 'pruned';

export interface LevelScore {logLikelihood: number; top1: boolean}

export interface TurnRecord {
  replay: string; side: Player; turn: number;
  completeness: 'full' | 'partial' | 'none';
  /** Why the turn has no ranking. */
  skipped?: 'unreliable' | 'no-action' | 'no-decision';
  real: [ObservedMine | null, ObservedMine | null];
  /** 1 = the engine's first choice agrees. */
  rank?: number;
  unmatched?: UnmatchedReason;
  topGap?: number;
  topKey?: string;
  doubleProtect?: boolean;
  /** Move ids in a legal action of my side, and in the opponent policy of any level. */
  myLegalMoves: string[];
  oppLegalMoves: string[];
  observedOpp: ({move: string} | {switchTo: number} | null)[];
  levels: Partial<Record<Level, LevelScore>>;
  adviseMs?: number;
  calcs?: number;
  truncated?: boolean;
}

export interface PreviewRecord {
  /** Share of the revealed bring that the top option holds. */
  overlap: number;
  /** Only when all four were revealed. */
  exact?: boolean;
  leadTop1: boolean;
  leadTop3: boolean;
}

export interface SideRecord {
  replay: string; side: Player; winner: boolean; split?: string;
  preview?: PreviewRecord;
  turns: TurnRecord[];
  posterior?: LevelTracker['posterior'];
  foldError?: string;
  warnings: Record<string, number>;
}

export interface EvalHooks {
  now?: () => number;
  /** Receives each advised turn's kept outcomes (the S7 and S6b cache). */
  keep?: (rec: TurnRecord, outcomes: NonNullable<SearchResult['outcomes']>, state: BattleState) => void;
}

/** The index in `sets` of a species from a switch line, which may name a Mega or another forme. */
function setIndex(sets: readonly PokemonSet[], species: string): number {
  const exact = sets.findIndex(s => s.species === species);
  if (exact >= 0) return exact;
  const base = (s: string) => plain(s).split('-')[0];
  return sets.findIndex(s => base(s.species) === base(species));
}

/** The mons of `side` that entered the field, as team indices, and the two leads. */
export function revealedBring(r: ParsedReplay, side: Player): {bring: number[]; leads: number[]} {
  const sets = r.sheets![side].sets;
  const bring: number[] = [];
  for (const t of r.turns) {
    for (const a of t.actions[side]) {
      if (a.kind !== 'switch') continue;
      const i = setIndex(sets, a.species);
      if (i >= 0 && !bring.includes(i)) bring.push(i);
    }
  }
  return {bring, leads: r.leads[side].filter(Boolean).map(s => setIndex(sets, s)).filter(i => i >= 0)};
}

function previewRecord(r: ParsedReplay, side: Player): PreviewRecord | undefined {
  const me = r.sheets![side].sets, foe = r.sheets![other(side)];
  const {bring, leads} = revealedBring(r, side);
  const {options} = selectPreview({me, opp: foe.sets.map(s => s.species), oppSheets: foe.opp});
  if (!options.length || !bring.length) return undefined;
  const top = options[0];
  const sameLead = (lead2: readonly number[]) => leads.length === 2 && leads.every(i => lead2.includes(i));
  return {
    overlap: bring.filter(i => top.bring4.includes(i)).length / bring.length,
    ...(bring.length === 4 ? {exact: bring.every(i => top.bring4.includes(i))} : {}),
    leadTop1: sameLead(top.lead2),
    leadTop3: options.slice(0, 3).some(o => sameLead(o.lead2)),
  };
}

/** The rank of the real joint among the evaluated joints, or why it has none. */
export function rankOf(
  state: BattleState, result: SearchResult, real: readonly [ObservedMine | undefined, ObservedMine | undefined],
): {rank: number} | {unmatched: UnmatchedReason} {
  const joints = new Map((result.outcomes?.joints ?? []).map(j => [j.key, j]));
  const i = result.ranked.findIndex(x => matchJoint(real, joints.get(x.key) as JointAction));
  if (i >= 0) return {rank: i + 1};
  for (const slot of [0, 1] as const) {
    const o = real[slot];
    if (!o) continue;
    const alone: [ObservedMine | undefined, ObservedMine | undefined] = slot === 0 ? [o, undefined] : [undefined, o];
    const fits = legalActions(state, slot).some(a => matchJoint(alone, {actions: slot === 0 ? [a, a] : [a, a], key: ''}));
    if (fits) continue;
    const mi = state.sides.me.actives[slot];
    const set = mi === null || mi === undefined ? undefined : state.sides.me.team[mi].set;
    const known = o.kind !== 'move' || !set || set.moves.some(m => moveId(m) === moveId(o.move));
    return {unmatched: known ? 'illegal-in-engine' : 'unknown-move'};
  }
  return {unmatched: 'pruned'};
}

/** Likelihood and top-1 of each level for the opponent's observed actions, from the policies `observe` built at the decision. */
export function levelScores(pending: LevelTracker['pending']): Partial<Record<Level, LevelScore>> {
  if (!pending) return {};
  const obs: NonNullable<LevelTracker['pending']>['obs'] = [pending.obs[0], pending.obs[1]];
  // As `observe` does: an action outside every enumerated list carries no evidence.
  for (const s of [0, 1] as const) {
    const o = obs[s];
    if (o && !LEVELS.some(l => observedInList(pending.dists[l] ?? [], s, o))) obs[s] = undefined;
  }
  const out: Partial<Record<Level, LevelScore>> = {};
  if (!obs[0] && !obs[1]) return out;
  for (const l of LEVELS) {
    const full: OppJointProb[] | undefined = pending.dists[l];
    if (!full?.length) continue;
    const best = full.reduce((a, b) => (b.p > a.p ? b : a));
    out[l] = {
      logLikelihood: Math.log(Math.max(levelLikelihood(full, obs), TURN_CONFIG.posterior.likelihoodFloor)),
      top1: ([0, 1] as const).every(s => !obs[s] || obsMatches(best.joint.actions[s], obs[s]!)),
    };
  }
  return out;
}

const legalMoveIds = (actions: readonly {kind: string; move?: string}[]): string[] =>
  [...new Set(actions.flatMap(a => (a.kind === 'move' && a.move ? [moveId(a.move)] : [])))].sort();

/** Score one replay from one side. Needs open team sheets. `opts` lets the S7 fit run the engine with other weights. */
export function evaluateSide(r: ParsedReplay, side: Player, hooks: EvalHooks = {}, opts: TurnOptions = OPTS): SideRecord {
  const cfg = resolveTurnConfig(opts).config;
  const now = hooks.now ?? (() => 0);
  const rec: SideRecord = {replay: r.id, side, winner: r.winner === side, turns: [], warnings: {}};
  const warn = (code: string) => { rec.warnings[code] = (rec.warnings[code] ?? 0) + 1; };
  if (!r.sheets) { rec.foldError = 'no open team sheets'; return rec; }
  rec.preview = previewRecord(r, side);

  const sets = r.sheets[side].sets;
  let state = initBattle({me: sets});
  const view = side === 'p1' ? 'p1View' : 'p2View';
  const fold = (ev: BattleEvent): boolean => {
    const x = observe(state, ev, opts);
    if (!x.ok) { rec.foldError = `${x.error.code}: ${x.error.message}`; return false; }
    for (const w of x.warnings) warn(w.code);
    state = x.state;
    return true;
  };
  // The player knows the four they brought; the log shows those that entered.
  const brought: BattleEvent = {type: 'BroughtRevealed', side: 'me', species: revealedBring(r, side).bring.map(i => sets[i].species), source: 'replay', confidence: 1};

  for (const t of r.turns) {
    if (t.n === 0) {
      for (const ev of [...t.events[view], brought]) if (!fold(ev)) return rec;
      continue;
    }
    const obs = t.observed[side];
    const tr: TurnRecord = {
      replay: r.id, side, turn: t.n, completeness: obs.complete, real: [obs.slots[0] ?? null, obs.slots[1] ?? null],
      myLegalMoves: [], oppLegalMoves: [], observedOpp: [], levels: {},
    };
    rec.turns.push(tr);

    if (t.unreliable) tr.skipped = 'unreliable';
    else {
      clearCalcCache();
      const t0 = now();
      const result = advise(state, {...opts, keepOutcomes: true});
      tr.adviseMs = now() - t0;
      tr.calcs = result.stats.calcComputed;
      tr.truncated = result.stats.truncated;
      if (!result.ranked.length) tr.skipped = 'no-decision';
      else {
        const top = result.outcomes!.joints.find(j => j.key === result.ranked[0].key)!;
        tr.topKey = top.key;
        tr.topGap = result.ranked.length > 1 ? result.ranked[0].ev - result.ranked[1].ev : 0;
        tr.doubleProtect = top.actions.every(a => a.kind === 'move' && STALL_MOVES.has(moveId(a.move)));
        tr.myLegalMoves = legalMoveIds([...legalActions(state, 0), ...legalActions(state, 1)]);
        if (obs.complete === 'none') tr.skipped = 'no-action';
        else {
          const k = rankOf(state, result, obs.slots);
          if ('rank' in k) tr.rank = k.rank; else tr.unmatched = k.unmatched;
        }
        hooks.keep?.(tr, result.outcomes!, state);
      }
      if (!tr.skipped || tr.skipped === 'no-action') {
        const oppActions = LEVELS.filter(l => cfg.levels[l].implemented)
          .flatMap(l => oppPolicy(state, l, cfg).full.flatMap(e => e.joint.actions));
        tr.oppLegalMoves = legalMoveIds(oppActions);
      }
    }

    // Fold the turn. The opponent's policies and observed actions are read before `TurnEnded` consumes them.
    const before = state.turn;
    let pending: LevelTracker['pending'];
    for (const ev of t.events[view]) {
      if (ev.type === 'TurnEnded') pending = state.levels?.pending;
      if (!fold(ev)) return rec;
    }
    pending ??= state.levels?.pending;
    if (pending && pending.turn === before && !t.unreliable) {
      tr.observedOpp = pending.obs.map(o => (!o ? null : o.kind === 'move' ? {move: moveId(o.move)} : {switchTo: o.to}));
      tr.levels = levelScores(pending);
    }
  }
  rec.posterior = state.levels?.posterior;
  return rec;
}

export interface Summary {
  replays: number;
  sides: number;
  excludedFromFit: string[];
  foldErrors: string[];
  turns: Record<'winner' | 'loser', {
    full: {top1: Rate; top3: Rate};
    partial: {top1: Rate; top3: Rate};
    counts: Record<string, number>;
  }>;
  preview: {sides: number; overlap: number; exact: Rate; leadTop1: Rate; leadTop3: Rate};
  levels: Partial<Record<Level, {turns: number; meanLogLikelihood: number; top1: number}>>;
  posterior: Partial<Record<Level, number>>;
  adviseMs: {median: number; max: number};
  calcs: {median: number; max: number};
  truncated: number;
  doubleProtectShare: number;
  warnings: Record<string, number>;
}

const bump = (o: Record<string, number>, k: string, n = 1) => { o[k] = (o[k] ?? 0) + n; };

export function summarize(sides: readonly SideRecord[], parserWarnings: Record<string, number>, excluded: string[]): Summary {
  const turns = {} as Summary['turns'];
  for (const who of ['winner', 'loser'] as const) {
    const group = sides.filter(s => s.winner === (who === 'winner'));
    const rates = (c: 'full' | 'partial') => {
      const count = (k: number): Count[] => group.map(s => {
        const ts = s.turns.filter(t => t.completeness === c && (t.rank !== undefined || t.unmatched !== undefined));
        return {hits: ts.filter(t => t.rank !== undefined && t.rank <= k).length, total: ts.length};
      });
      return {top1: bootstrapRate(count(1)), top3: bootstrapRate(count(3))};
    };
    const counts: Record<string, number> = {};
    for (const t of group.flatMap(s => s.turns)) {
      bump(counts, t.completeness);
      if (t.skipped) bump(counts, `skipped:${t.skipped}`);
      if (t.unmatched) bump(counts, `unmatched:${t.unmatched}`);
    }
    turns[who] = {full: rates('full'), partial: rates('partial'), counts};
  }
  const all = sides.flatMap(s => s.turns);
  const pre = sides.flatMap(s => (s.preview ? [s.preview] : []));
  const flag = (f: (p: PreviewRecord) => boolean | undefined): Rate =>
    bootstrapRate(pre.flatMap(p => { const v = f(p); return v === undefined ? [] : [{hits: v ? 1 : 0, total: 1}]; }));
  const levels: Summary['levels'] = {};
  const posterior: Summary['posterior'] = {};
  for (const l of LEVELS) {
    const xs = all.flatMap(t => (t.levels[l] ? [t.levels[l]!] : []));
    if (xs.length) levels[l] = {turns: xs.length, meanLogLikelihood: mean(xs.map(x => x.logLikelihood)), top1: xs.filter(x => x.top1).length / xs.length};
    const ps = sides.flatMap(s => (s.posterior ? [s.posterior[l]] : []));
    if (ps.length) posterior[l] = mean(ps);
  }
  const ms = all.flatMap(t => (t.adviseMs === undefined ? [] : [t.adviseMs]));
  const calcs = all.flatMap(t => (t.calcs === undefined ? [] : [t.calcs]));
  const advised = all.filter(t => t.topKey !== undefined);
  const warnings: Record<string, number> = {};
  for (const [k, v] of Object.entries(parserWarnings)) bump(warnings, `parser:${k}`, v);
  for (const s of sides) for (const [k, v] of Object.entries(s.warnings)) bump(warnings, `fold:${k}`, v);
  return {
    replays: new Set(sides.map(s => s.replay)).size,
    sides: sides.length,
    excludedFromFit: excluded,
    foldErrors: sides.flatMap(s => (s.foldError ? [`${s.replay} ${s.side}: ${s.foldError}`] : [])),
    turns,
    preview: {sides: pre.length, overlap: mean(pre.map(p => p.overlap)), exact: flag(p => p.exact), leadTop1: flag(p => p.leadTop1), leadTop3: flag(p => p.leadTop3)},
    levels,
    posterior,
    adviseMs: {median: median(ms), max: ms.length ? Math.max(...ms) : 0},
    calcs: {median: median(calcs), max: calcs.length ? Math.max(...calcs) : 0},
    truncated: all.filter(t => t.truncated).length,
    doubleProtectShare: advised.length ? advised.filter(t => t.doubleProtect).length / advised.length : 0,
    warnings,
  };
}

export interface Sensitivity {replays: string[]; turns: number; changed: number}

/** How often the engine's first choice differs between the two stat-point rules for "me" (Decision 4). */
export function sensitivity(
  base: readonly SideRecord[], logs: ReadonlyMap<string, string>, ids: readonly string[], rule: SpRule = 'archetype', opts: TurnOptions = OPTS,
): Sensitivity {
  let turns = 0, changed = 0;
  for (const id of ids) {
    const r = parseReplay(logs.get(id)!, {id, spRule: rule});
    for (const side of PLAYERS) {
      const was = new Map(base.filter(s => s.replay === id && s.side === side).flatMap(s => s.turns).map(t => [t.turn, t.topKey]));
      for (const t of evaluateSide(r, side, {}, opts).turns) {
        const before = was.get(t.turn);
        if (before === undefined || t.topKey === undefined) continue;
        turns++;
        if (before !== t.topKey) changed++;
      }
    }
  }
  return {replays: [...ids], turns, changed};
}

const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
const rate = (r: Rate): string => (r.total ? `${pct(r.rate)} [${pct(r.lo)}, ${pct(r.hi)}] (${r.hits}/${r.total})` : 'no data');

export function report(s: Summary, sides: readonly SideRecord[], sens: Sensitivity | undefined, runId: string, machine: string): string {
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  const table = (head: string[], rows: (string | number)[][]) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
  const who = ['winner', 'loser'] as const;
  const perReplay = sides.map(x => {
    const full = x.turns.filter(t => t.completeness === 'full' && (t.rank !== undefined || t.unmatched !== undefined));
    return [x.replay.split('-').pop()!, x.side, x.winner ? 'won' : 'lost', x.turns.length, full.length,
      full.filter(t => t.rank === 1).length, full.filter(t => (t.rank ?? 99) <= 3).length,
      Object.entries(x.warnings).map(([k, v]) => `${k} ${v}`).join(', ')];
  });
  return [
    '# Phase 1 replay evaluation',
    '',
    `## Baseline (run \`${runId}\`)`,
    '',
    `${s.replays} replays, ${s.sides} sides. Machine: ${machine}. Stat points for "me" are guessed. Intervals are 95% seeded bootstrap over replays.`,
    '',
    '### Turn agreement',
    '',
    table(['side', 'turns', 'top-1', 'top-3'], who.flatMap(w => (['full', 'partial'] as const).map(c =>
      [w, c, rate(s.turns[w][c].top1), rate(s.turns[w][c].top3)]))),
    '',
    'The winner\'s fully observed turns are the headline. A partly observed turn matches any action in the hidden slot, so its rate is high by construction.',
    '',
    table(['side', 'turn counts'], who.map(w => [w, Object.entries(s.turns[w].counts).sort().map(([k, v]) => `${k} ${v}`).join(', ')])),
    '',
    '### Preview',
    '',
    table(['measure', 'value'], [
      ['revealed bring held by the top option (mean)', pct(s.preview.overlap)],
      ['exact bring of four, fully revealed sides', rate(s.preview.exact)],
      ['real lead pair is top 1', rate(s.preview.leadTop1)],
      ['real lead pair is in the top 3', rate(s.preview.leadTop3)],
    ]),
    '',
    '### Opponent levels',
    '',
    table(['level', 'turns', 'mean log-likelihood', 'top-1', 'mean final posterior'], LEVELS.flatMap(l => {
      const v = s.levels[l];
      return v ? [[l, v.turns, v.meanLogLikelihood.toFixed(3), pct(v.top1), (s.posterior[l] ?? 0).toFixed(3)]] : [];
    })),
    '',
    '### Cost and robustness',
    '',
    table(['measure', 'value'], [
      ['advise time, cold (median / max)', `${s.adviseMs.median.toFixed(0)} ms / ${s.adviseMs.max.toFixed(0)} ms`],
      ['damage calcs (median / max)', `${s.calcs.median} / ${s.calcs.max}`],
      ['truncated searches', s.truncated],
      ['turns whose top-1 is a double Protect', pct(s.doubleProtectShare)],
      ['top-1 change with archetype stat points', sens?.turns ? `${pct(sens.changed / sens.turns)} (${sens.changed}/${sens.turns}, ${sens.replays.length} replays)` : 'not run'],
      ['replays left out of the fit (>5% unreliable turns)', s.excludedFromFit.join(', ') || 'none'],
      ['fold errors', s.foldErrors.join('; ') || 'none'],
    ]),
    '',
    '### Warnings',
    '',
    table(['code', 'count'], Object.entries(s.warnings).sort().map(([k, v]) => [k, v])),
    '',
    '### Per replay (fully observed turns)',
    '',
    table(['replay', 'side', 'result', 'turns', 'full', 'top-1', 'top-3', 'fold warnings'], perReplay),
    '',
  ].join('\n');
}

export interface EvalArgs {runId: string; dir: string; out: string; limit?: number; sensitivity: number; report?: string; machine: string; cache: boolean}

/** Parse the command line. A bad flag comes back as a message. */
export function parseEvalArgs(argv: readonly string[]): EvalArgs | string {
  const a: EvalArgs = {runId: '', dir: 'fixtures/replays', out: 'tools/cli/out', sensitivity: 5, machine: 'not named', cache: true};
  for (let i = 0; i < argv.length; i++) {
    const f = argv[i];
    if (f === '--no-cache') { a.cache = false; continue; }
    const v = argv[++i];
    if (v === undefined) return `${f} needs a value`;
    if (f === '--run-id') a.runId = v;
    else if (f === '--dir') a.dir = v;
    else if (f === '--out') a.out = v;
    else if (f === '--report') a.report = v;
    else if (f === '--machine') a.machine = v;
    else if (f === '--limit' || f === '--sensitivity') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) return `${f} is a whole number, not ${v}`;
      if (f === '--limit') a.limit = n; else a.sensitivity = n;
    } else return `unknown option ${f}`;
  }
  if (!/^[A-Za-z0-9._-]+$/.test(a.runId)) return '--run-id is required (letters, digits, dot, dash, underscore)';
  return a;
}

export function runEval(argv: readonly string[], print: (line: string) => void, now: () => number): number {
  const args = parseEvalArgs(argv);
  if (typeof args === 'string') { print(args); return 2; }
  if (!existsSync(args.dir)) { print(`no directory ${args.dir}`); return 1; }
  const files = readdirSync(args.dir).filter(f => f.endsWith('.log')).sort().slice(0, args.limit);
  if (!files.length) { print(`no .log files in ${args.dir}`); return 1; }
  const index = join(args.dir, 'index.json');
  const splits = new Map<string, string>(existsSync(index)
    ? (JSON.parse(readFileSync(index, 'utf8')) as {rows: {id: string; split: string}[]}).rows.map(r => [r.id, r.split])
    : []);
  const cacheDir = join(args.out, 'cache', args.runId);
  mkdirSync(args.cache ? cacheDir : args.out, {recursive: true});

  const sides: SideRecord[] = [];
  const parserWarnings: Record<string, number> = {};
  const perReplayWarnings: Record<string, Record<string, number>> = {};
  const excluded: string[] = [];
  const logs = new Map<string, string>();
  for (const [n, file] of files.entries()) {
    const id = file.slice(0, -'.log'.length);
    const log = readFileSync(join(args.dir, file), 'utf8');
    logs.set(id, log);
    const r = parseReplay(log, {id});
    perReplayWarnings[id] = warningCounts(r.warnings);
    for (const [k, v] of Object.entries(perReplayWarnings[id])) bump(parserWarnings, k, v);
    const played = r.turns.filter(t => t.n > 0);
    if (played.length && played.filter(t => t.unreliable).length / played.length > UNRELIABLE_LIMIT) excluded.push(id);
    for (const side of PLAYERS) {
      const rec = evaluateSide(r, side, {
        now,
        ...(args.cache ? {keep: (t, outcomes) => writeFileSync(join(cacheDir, `${id}-${side}-t${t.turn}.json`), JSON.stringify(outcomes))} : {}),
      });
      sides.push({...rec, ...(splits.has(id) ? {split: splits.get(id)} : {})});
    }
    print(`${n + 1}/${files.length} ${id}`);
  }

  const sens = args.sensitivity > 0
    ? sensitivity(sides, logs, files.slice(0, args.sensitivity).map(f => f.slice(0, -'.log'.length)))
    : undefined;
  const summary = summarize(sides, parserWarnings, excluded);
  const json = join(args.out, `eval-${args.runId}.json`);
  writeFileSync(json, JSON.stringify({runId: args.runId, machine: args.machine, summary, sensitivity: sens, parserWarnings: perReplayWarnings, sides}, null, 1));
  const md = report(summary, sides, sens, args.runId, args.machine);
  if (args.report) writeFileSync(args.report, md);
  print(md);
  print(`wrote ${json}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runEval(process.argv.slice(2), line => console.log(line), () => Number(process.hrtime.bigint()) / 1e6);
}
