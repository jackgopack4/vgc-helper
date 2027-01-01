/**
 * One battle: the team and a list of entries, where an entry is one typed line and its events. The list is the truth; every state is
 * the fold of it with `observe`. With a battle name, the list is saved after each accepted line.
 */
import {
  advise, clearCalcCache, describeLevels, helpText, initBattle, observe, parseCommand, parsePaste, selectPreview, splitLine,
  type BattleEvent, type BattleState, type Command, type PokemonSet, type PreviewResult, type Recommendation, type SearchResult, type TurnConfigOverride,
  type TurnOptions,
} from '../../packages/vgc-core/src';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {board, describeState, teamLines} from './board';
import {actionText, oppName} from './names';
import {applyEdit} from './position';
import {detail, detailLines, likelyPlays, myText, whatIf} from './reasons';
import {findLog, missingWhy, openReplay, opponentText, type OpenReplay, type ReplayRef} from './replay';
import {observedMine, reportLines, review, type Comment, type ReportTurn} from './report';
import {
  FILE_VERSION, NAME_HELP, loadBattle, readTeam, saveBattle, validName, writeTeam, type Entry, type Op, type SavedOptions,
} from './store';

export interface CliOptions extends SavedOptions {
  json: boolean;
  /** Clear the calc cache before each `advise`, so its time is a cold time. */
  cold: boolean;
}

/**
 * The flags as turn options. `TurnOptions` has no level or view field, so they become config overrides:
 * `--level worst` is `mode: worstCase`, another level is `mode: fixed`, and `--view` sets `view`.
 */
export function turnOptions(o: CliOptions): TurnOptions {
  const config: TurnConfigOverride = {};
  if (o.level === 'worst') config.mode = {kind: 'worstCase'};
  else if (o.level) config.mode = {kind: 'fixed', level: o.level};
  if (o.view) config.view = o.view;
  return {profile: o.profile, ...(Object.keys(config).length ? {config} : {}), ...(o.hpRounding ? {infer: {hpRounding: o.hpRounding}} : {})};
}

const signed = (x: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;
/** No range, or one of zero alone, is not printed, nor is one on a move that does no damage to its target. The JSON keeps it. */
const pct = (r?: [number, number], dmg?: [number, number]): string => (r && r[1] > 0 && dmg?.[1] !== 0 ? ` (KO ${r[0] === r[1] ? r[0] : `${r[0]}-${r[1]}`}%)` : '');
export function recLine(s: BattleState, r: Recommendation): string {
  // A target is a foe, or words such as `both foes`.
  const parts = r.parts.map(p => `${p.species}: ${actionText(p.label, p.target && oppName(s, p.target))}${pct(p.koPct, p.dmgPct)}`).join(' | ');
  return `${parts}   EV ${r.ev >= 0 ? '+' : ''}${r.ev.toFixed(1)}`;
}

export interface Session {
  /** Handle one input line. Returns the lines of output (or one JSON line with `--json`). Never throws. */
  handle(line: string): string[];
  readonly state: BattleState | undefined;
  /** The last line was rejected: nothing of it was applied. */
  readonly failed: boolean;
  /** The battle changed since the session started. */
  readonly changed: boolean;
  /** What to show about the battle when it is loaded. */
  readonly notices: string[];
  /** The short board, or nothing when there is no battle. */
  board(): string[];
  /** The last output already showed the board. */
  readonly boardShown: boolean;
}

export interface SessionConfig {
  clock?: () => number;
  /** The folder that holds `battles` and `teams`. */
  dataDir?: string;
  battle?: string;
  /** Start `battle` from a replay. The battle must be new. */
  replay?: ReplayRef;
  /** The flags that were typed: with a saved battle these apply to this run only. */
  given?: ReadonlySet<keyof SavedOptions>;
}

/** The sets of my team, read back from the state (they are stored on each mon). */
const mySetsOf = (s: BattleState): PokemonSet[] => s.sides.me.team.map(m => m.set).filter((x): x is PokemonSet => !!x);

const savedPart = (o: CliOptions): SavedOptions => ({
  profile: o.profile, ...(o.level ? {level: o.level} : {}), ...(o.view ? {view: o.view} : {}), ...(o.hpRounding ? {hpRounding: o.hpRounding} : {}),
});

/** What one line, or part of a line, did to a state. */
interface Step {state: BattleState; events: Entry['events']; out: string[]; failed: boolean}

/** Throws when a saved battle cannot be used; the message says why. */
export function createSession(flags: CliOptions, config: SessionConfig = {}): Session {
  const clock = config.clock ?? (() => Number(process.hrtime.bigint()) / 1e6);
  const dataDir = config.dataDir ?? __dirname;
  const battle = config.battle;
  const notices: string[] = [];
  let opts = flags;
  let saved: SavedOptions = savedPart(flags);
  let team: PokemonSet[] | undefined;
  let entries: Entry[] = [];
  /** `states[i]` is the state before `entries[i]`; the last one is the present. Empty until there is a team. */
  let states: BattleState[] = [];
  let failed = false;
  let changed = false;
  let boardShown = false;
  let replay: OpenReplay | undefined;
  let comments: Comment[] = [];

  if (battle !== undefined && !validName(battle)) throw new Error(`"${battle}": ${NAME_HELP}`);
  const loaded = battle === undefined ? {} : loadBattle(dataDir, battle);
  if (loaded.error) throw new Error(loaded.error);
  if (config.replay && battle === undefined) throw new Error('a replay needs --battle <name>');
  if (config.replay && loaded.file) throw new Error(`battle "${battle}" is already there: pick a new name for the replay`);
  // The evaluation reads Showdown logs with this rounding.
  if (config.replay && !config.given?.has('hpRounding')) { opts = {...opts, hpRounding: 'floor'}; saved = savedPart(opts); }
  // A path is saved whole, so that a run from another folder finds the log.
  const asked = config.replay && !/^[A-Za-z0-9-]+$/.test(config.replay.ref) ? {...config.replay, ref: findLog(config.replay.ref) ?? config.replay.ref} : config.replay;
  const replayRef: ReplayRef | undefined = asked ?? loaded.file?.replay;
  if (replayRef) {
    replay = openReplay(replayRef);
    notices.push(`opponent sheets: ${replayRef.sheets ?? 'open'}`);
  }
  if (loaded.file) {
    saved = loaded.file.options;
    opts = {...saved, json: flags.json, cold: flags.cold};
    for (const k of config.given ?? []) {
      if (flags[k] === saved[k]) continue;
      opts = {...opts, [k]: flags[k]};
      notices.push(`note: --${k === 'hpRounding' ? 'hp-rounding' : k} ${String(flags[k])} applies to this run only (saved: ${String(saved[k] ?? 'default')})`);
    }
  }
  const tOpts = turnOptions(opts);
  const cfg = resolveTurnConfig(tOpts).config;

  /** Fold the events, stopping at the first one the state refuses. */
  function fold(from: BattleState, events: Entry['events'], out: string[]): BattleState | undefined {
    let cur = from;
    for (const e of events) {
      if (e.type === 'Edit') {
        const r = applyEdit(cur, e.edit);
        if (!r.ok) { out.push(`! ${r.error}`); return undefined; }
        cur = r.state;
        out.push(...r.notes);
        continue;
      }
      const o = observe(cur, e, tOpts);
      if (!o.ok) { out.push(`! ${o.error.message}`); return undefined; }
      cur = o.state;
      for (const w of o.warnings) out.push(`! ${w.message}`);
      if (e.type === 'TurnEnded') out.push(describeLevels(cur.levels, cfg));
    }
    return cur;
  }

  /** What an entry does: its own events, or those of the replay turn it stands for. */
  const opsOf = (e: Entry): Entry['events'] => (e.replayTurn === undefined ? e.events : replay?.turn(e.replayTurn)?.events ?? []);

  /** The state before any entry. A replay starts with its sheets, leads and my four. */
  const startState = (sets: PokemonSet[]): BattleState => {
    const empty = initBattle({me: sets});
    if (!replay) return empty;
    const out: string[] = [];
    const s = fold(empty, replay.start, out);
    if (!s) throw new Error(`the replay cannot be used: ${out.join('; ')}`);
    return s;
  };

  if (loaded.file || replay) {
    team = replay ? replay.sets : loaded.file!.team ?? undefined;
    entries = loaded.file?.entries ?? [];
    comments = loaded.file?.comments ?? [];
    if (team) states = [startState(team)];
    for (const [i, e] of entries.entries()) {
      const quiet: string[] = [];
      const ops = opsOf(e);
      const next = states.length && (e.replayTurn === undefined || replay?.turn(e.replayTurn)) ? fold(states[i], ops, quiet) : undefined;
      if (!next) throw new Error(`battle "${battle}" cannot be used: entry ${i + 1} ("${e.text}") no longer applies. The file is left as it is`);
      states.push(next);
    }
  }

  const current = (): BattleState | undefined => states[states.length - 1];
  const write = (): void => {
    if (battle !== undefined) {
      saveBattle(dataDir, battle, {version: FILE_VERSION, options: saved, team: replayRef ? null : team ?? null, entries, ...(replayRef ? {replay: replayRef} : {}), ...(comments.length ? {comments} : {})});
    }
  };
  /** Write after a change of the battle itself, which also shows the board at the end of the run. */
  const save = (): void => { changed = true; write(); };
  // A new replay battle is on disk from the start, so that the next run finds it.
  if (config.replay) write();

  /** Apply one line that gives events (not a command) to `state`. */
  function step(state: BattleState | undefined, part: string, parsed = parseCommand(part, state)): Step {
    const out: string[] = [];
    const done = (bad: boolean, events: Entry['events'] = [], next = state): Step => ({state: next as BattleState, events, out, failed: bad});
    if (parsed.echo) out.push(`> ${parsed.echo}`);
    for (const w of parsed.warnings) out.push(`! ${w.message}`);
    if (parsed.command?.kind === 'set') {
      if (!state) { out.push('! no battle yet: paste "team ..." first'); return done(true); }
      const ops: Op[] = [{type: 'Edit', edit: parsed.command.edit}];
      const edited = fold(state, ops, out);
      return edited ? done(false, ops, edited) : done(true);
    }
    if (parsed.command) { out.push(`! "${part}" cannot be used here`); return done(true); }
    if (parsed.noop) return done(false);
    if (!parsed.events.length || parsed.warnings.some(w => w.code === 'InvalidEvent')) return done(true);
    if (!state) { out.push('! no battle yet: paste "team ..." first'); return done(true); }
    const next = fold(state, parsed.events, out);
    if (!next) return done(true);
    for (const m of parsed.reminders) out.push(`reminder: ${m}`);
    return done(false, parsed.events, next);
  }

  function setTeam(sets: PokemonSet[], out: string[]): boolean {
    if (replay) { out.push('! a replay battle has its own team'); return false; }
    if (battle !== undefined && entries.length) {
      out.push(`! battle "${battle}" already has entries: a new team needs a new battle name`);
      return false;
    }
    team = sets;
    entries = [];
    states = [initBattle({me: sets})];
    save();
    out.push(`team loaded (${sets.length} Pokémon). Next: opp A, B, C, D, E, F`);
    return true;
  }

  /** Replace or remove entry `n`, and read the later entries again. */
  function edit(n: number, text: string | undefined, out: string[]): boolean {
    if (n < 1 || n > entries.length) { out.push(`! there is no entry ${n}: "log" lists ${entries.length}`); return false; }
    const i = n - 1;
    if (entries[i].replayTurn !== undefined) { out.push('! a turn of a replay cannot be changed: "undo" goes back'); return false; }
    const newEntries = entries.slice(0, i);
    const newStates = states.slice(0, i + 1);
    const later = [...(text === undefined ? [] : [{text, edited: true}]), ...entries.slice(i + 1).map(e => ({text: e.text, edited: false}))];
    for (const [k, e] of later.entries()) {
      let cur = newStates[newStates.length - 1];
      const events: Entry['events'] = [];
      for (const part of splitLine(e.text)) {
        const s = step(cur, part);
        if (e.edited) out.push(...s.out);
        if (s.failed) {
          if (!e.edited) out.push(...s.out.filter(l => l.startsWith('! ')), `! entry ${n + k + (text === undefined ? 1 : 0)} ("${e.text}") would no longer apply: nothing changed`);
          return false;
        }
        cur = s.state;
        events.push(...s.events);
      }
      if (e.edited && !events.length) { out.push('! the new line changes nothing: use "drop" to remove an entry'); return false; }
      newEntries.push({text: e.text, events});
      newStates.push(cur);
    }
    entries = newEntries;
    states = newStates;
    save();
    out.push(text === undefined ? `dropped entry ${n}` : `fixed entry ${n}`);
    return true;
  }

  /** Advice for the present turn of `state`, with the likely opponent plays. */
  function advice(state: BattleState, out: string[], json: Record<string, unknown>): void {
    if (opts.cold) clearCalcCache();
    const t0 = clock();
    const a = advise(state, tOpts);
    const ms = clock() - t0;
    out.push(...adviceLines(state, a, ms, opts));
    const likely = likelyPlays(state, a, tOpts);
    if (likely.length) out.push('  likely from the opponent:', ...likely.map(x => `  ${String(Math.round(100 * x.p)).padStart(5)}%  ${x.text}`));
    json.advise = {ms, stats: a.stats, posterior: a.opponent.posterior, top: a.top.map(x => ({ev: x.ev, key: x.key, risk: x.risk ?? null, parts: x.parts.map(p => ({slot: p.slot, species: p.species, label: p.label, target: p.target ?? null, dmgPct: p.dmgPct ?? null, koPct: p.koPct ?? null}))})), oppPlays: likely, warnings: a.warnings};
  }

  /** The replay is not at its end, and nothing typed has changed the board since its last turn. */
  function canMove(out: string[]): boolean {
    if (!replay) { out.push('! "next" and "goto" are for a replay: start with --battle <name> --replay <id> --side p1|p2'); return false; }
    if (entries.some(e => e.replayTurn === undefined)) {
      out.push(`! this battle has typed lines (a what-if), so the replay cannot go on. To keep them, copy it first: --battle <new name> --from ${battle ?? '<this one>'}. Then "undo" them here`);
      return false;
    }
    if (!replay.turn(entries.length + 1)) { out.push('! the replay has no more turns'); return false; }
    return true;
  }

  /** Fold turn `n` of the replay. Returns false when the state refuses it. */
  function foldTurn(n: number, out: string[]): boolean {
    const next = fold(current()!, replay!.turn(n)!.events, out);
    if (!next) return false;
    entries = [...entries, {text: 'next', events: [], replayTurn: n}];
    states = [...states, next];
    return true;
  }

  /** Every turn of the replay is folded, and nothing typed came after it. */
  const over = (): boolean => !!replay && entries.length > 0 && entries.every(e => e.replayTurn !== undefined) && replay.isLast(entries.length);
  const overText = (): string => `the replay is over: ${replay!.won === undefined ? 'no winner in the log' : replay!.won ? 'you won' : 'you lost'}`;

  function nextTurn(out: string[], json: Record<string, unknown>): boolean {
    if (!canMove(out)) return false;
    const n = entries.length + 1;
    const t = replay!.turn(n)!;
    const state = current()!;
    out.push(`turn ${n}, what happened:`);
    if (t.unreliable) out.push('  ! this turn is marked unreliable (a replaced or transformed Pokémon): it is not ranked, and the advice may be wrong');
    const info: Record<string, unknown> = {turn: n, unreliable: t.unreliable, complete: t.complete, opponent: opponentText(state, t.events)};
    const r = review(state, t.real, {...t, missing: missingWhy(state, t.real, t.events, t.cant)}, tOpts, opts.cold);
    if (r.top) out.push(`  engine's first choice: ${r.top}`);
    info.real = r.real;
    out.push(`  you did: ${r.real}`);
    // A slot with a known reason is not a gap in the log.
    const gaps = missingWhy(state, t.real, t.events, t.cant);
    if (t.complete === 'partial' && [0, 1].some(k => !t.real[k] && !gaps[k] && state.sides.me.actives[k] !== null)) out.push('  (only part of your action was seen)');
    out.push(`  ${r.verdict}`);
    if (r.rank !== undefined) { info.rank = r.rank; info.of = r.of; }
    if (r.unmatched) info.unmatched = r.unmatched;
    out.push(`  they did: ${info.opponent as string}`);
    json.next = info;
    if (!foldTurn(n, out)) return false;
    save();
    out.push(...board(current()!));
    if (replay!.isLast(n)) out.push(overText());
    else {
      advice(current()!, out, json);
      if (replay!.turn(n + 1)?.unreliable) out.push('! the next turn is marked unreliable: its advice may be wrong');
    }
    boardShown = true;
    return true;
  }

  function goTo(turn: number, out: string[]): boolean {
    if (!replay) return canMove(out);
    const now = entries.length + 1;
    if (turn <= now) { out.push(`! you are at turn ${now}: "goto" moves forward only, "undo" goes back one turn`); return false; }
    if (!canMove(out)) return false;
    const [oldEntries, oldStates] = [entries, states];
    for (let n = now; n < turn && replay.turn(n); n++) {
      if (!foldTurn(n, [])) { entries = oldEntries; states = oldStates; out.push(`! turn ${n} of the replay cannot be folded`); return false; }
    }
    save();
    const reached = entries.length;
    out.push(...board(current()!));
    if (replay.isLast(reached)) out.push(overText());
    else if (replay.turn(reached + 1)?.unreliable) out.push('! this turn is marked unreliable: its advice may be wrong');
    boardShown = true;
    return true;
  }

  interface Decision {turn: number; before: BattleState; missing: (string | undefined)[]; real: ReturnType<typeof observedMine>; complete: 'full' | 'partial' | 'none'; unreliable: boolean; they: string}

  /** Each turn with actions: the state at its start, and what both sides did in it. */
  function decisions(): Decision[] {
    const turns: Decision[] = [];
    let open: {before: BattleState; events: BattleEvent[]} | undefined;
    const close = (): void => {
      if (!open) return;
      const real = observedMine(open.before, open.events);
      const seen = real.filter(Boolean).length;
      const want = open.before.sides.me.actives.filter(a => a !== null).length;
      turns.push({turn: open.before.turn, before: open.before, missing: missingWhy(open.before, real, open.events), real, complete: !seen ? 'none' : seen >= want ? 'full' : 'partial', unreliable: false, they: opponentText(open.before, open.events)});
      open = undefined;
    };
    for (const [i, e] of entries.entries()) {
      if (e.replayTurn !== undefined) {
        const t = replay!.turn(e.replayTurn)!;
        turns.push({turn: e.replayTurn, before: states[i], missing: missingWhy(states[i], t.real, t.events, t.cant), real: t.real, complete: t.complete, unreliable: t.unreliable, they: opponentText(states[i], t.events)});
        continue;
      }
      let cur = states[i];
      for (const op of e.events) {
        if (op.type === 'MoveUsed' || (op.type === 'SwitchedIn' && op.replaces)) open ??= {before: cur, events: []};
        if (op.type !== 'Edit') open?.events.push(op);
        cur = fold(cur, [op], []) ?? cur;
        if (op.type === 'TurnEnded') close();
      }
    }
    close();
    return turns;
  }

  const reportTurns = (): ReportTurn[] => decisions().map(d => ({turn: d.turn, they: d.they, review: review(d.before, d.real, d, tOpts, opts.cold)}));

  /** `past`: about a turn already played, with the board as it was at its start. */
  function addComment(kind: Comment['kind'], text: string, past: number | undefined, present: BattleState | undefined, out: string[]): boolean {
    let state = present;
    if (past !== undefined && past !== present?.turn) {
      state = decisions().find(d => d.turn === past)?.before;
      if (!state) { out.push(`! no actions of turn ${past} are in this battle`); return false; }
    }
    const comment: Comment = {kind, text, turn: state?.turn ?? 0};
    if (kind === 'flag') {
      if (!state) { out.push('! no battle yet: use "note" for a comment without a board'); return false; }
      comment.board = board(state);
      if (state.sides.me.actives.some(a => a !== null) && state.sides.opp.actives.some(a => a !== null)) {
        if (opts.cold) clearCalcCache();
        comment.top = advise(state, tOpts).top.map(r => recLine(state, r));
      }
    }
    comments = [...comments, comment];
    write();
    out.push(`${kind === 'flag' ? 'flagged' : 'noted'} (turn ${comment.turn})`);
    return true;
  }

  /** Commands that change the battle or the files. They stand alone on their line. Returns false when rejected. */
  function editCommand(c: Command, out: string[], json: Record<string, unknown>): boolean {
    switch (c.kind) {
      case 'team': return setTeam(c.sets, out);
      case 'teamLoad': {
        const text = readTeam(dataDir, c.name);
        if (text === undefined) { out.push(`! no saved team "${c.name}"`); return false; }
        const pr = parsePaste(text);
        if (pr.errors.length || !pr.sets.length) { out.push(`! saved team "${c.name}" is not legal: ${pr.errors[0]?.message ?? 'no Pokémon'}`); return false; }
        return setTeam(pr.sets, out);
      }
      case 'teamSave': {
        if (!validName(c.name)) { out.push(`! ${NAME_HELP}`); return false; }
        if (!team) { out.push('! no team yet: paste "team ..." first'); return false; }
        if (!writeTeam(dataDir, c.name, team)) { out.push(`! another team is saved as "${c.name}": pick another name`); return false; }
        out.push(`team saved as "${c.name}"`);
        return true;
      }
      case 'undo': {
        const n = c.count ?? 1;
        if (!entries.length) { out.push('! nothing to undo'); return false; }
        if (n > entries.length) { out.push(`! only ${entries.length} entries to undo`); return false; }
        entries = entries.slice(0, -n);
        states = states.slice(0, -n);
        save();
        out.push(n === 1 ? 'undone' : `undone ${n} entries`);
        if (replay) out.push(`now at turn ${current()!.turn}`);
        return true;
      }
      case 'next': return nextTurn(out, json);
      case 'goto': return goTo(c.turn, out);
      case 'fix': return edit(c.n, c.text, out);
      case 'drop': return edit(c.n, undefined, out);
      default: return false;
    }
  }

  /** Commands that only show something about `state`. Returns false when rejected. */
  function viewCommand(c: Command, state: BattleState | undefined, out: string[], json: Record<string, unknown>): boolean {
    const no = (why: string): boolean => { out.push(why); return false; };
    switch (c.kind) {
      case 'help': out.push(...helpText(c.topic)); return true;
      case 'flag': case 'note': return addComment(c.kind, c.text, c.turn, state, out);
      case 'report': {
        const turns = reportTurns();
        const title = `Battle ${battle ?? '(not saved)'}${replayRef ? `: replay ${replayRef.ref.replace(/^.*\//, '')}, as ${replayRef.side}` : ''}`;
        out.push(...reportLines(title, turns, comments, over() ? overText() : undefined));
        json.report = {turns, comments};
        return true;
      }
      case 'log':
        if (!entries.length) out.push('(no entries yet)');
        entries.forEach((e, i) => out.push(`${String(i + 1).padStart(3)}  turn ${states[i].turn}  ${e.text}`));
        return true;
      case 'state':
        if (!state) return no('! no battle yet: paste "team ..." first');
        out.push(...describeState(state, cfg));
        return true;
      case 'preview': {
        if (!state || !mySetsOf(state).length) return no('! no team yet: paste "team ..." first');
        if (!state.sides.opp.team.length) return no('! no opponent team yet: "opp A, B, C, D, E, F"');
        const t0 = clock();
        const p = selectPreview({
          me: mySetsOf(state), opp: state.sides.opp.team.map(m => m.species),
          ...(state.sides.opp.team.every(m => m.sheet) ? {oppSheets: state.sides.opp.team.map(m => m.sheet!)} : {}),
        }, {profile: opts.profile, ...(tOpts.config?.view ? {forms: tOpts.config.view} : {})});
        const ms = clock() - t0;
        out.push(...previewLines(p, ms));
        json.preview = {ms, options: p.options.map(o => ({bring4: o.bring4.map(i => p.names.me[i]), lead2: o.lead2.map(i => p.names.me[i]), back2: o.back2.map(i => p.names.me[i]), mega: o.mega === undefined ? null : p.names.me[o.mega], score: o.score, reason: o.reason}))};
        return true;
      }
      case 'advise': {
        if (!state) return no('! no battle yet: paste "team ..." first');
        if (over()) return no(`! ${overText()}`);
        if (!state.sides.me.actives.some(a => a !== null) || !state.sides.opp.actives.some(a => a !== null)) return no('! nobody is on the field: "lead A, B" and "opp lead C, D"');
        advice(state, out, json);
        return true;
      }
      case 'why': case 'whatIf': {
        if (!state) return no('! no battle yet: paste "team ..." first');
        if (over()) return no(`! ${overText()}`);
        if (!state.sides.me.actives.some(a => a !== null) || !state.sides.opp.actives.some(a => a !== null)) return no('! nobody is on the field: "lead A, B" and "opp lead C, D"');
        if (opts.cold) clearCalcCache();
        const result = advise(state, {...tOpts, keepOutcomes: true});
        if (!result.ranked.length) return no('! there is no choice to explain');
        if (c.kind === 'why') {
          if (c.n > result.ranked.length) return no(`! there are ${result.ranked.length} choices`);
          const r = result.ranked[c.n - 1];
          const i = result.outcomes!.joints.findIndex(j => j.key === r.key);
          const a = detail(state, result, i, tOpts);
          const text = myText(state, result.outcomes!.joints[i]);
          out.push(`why ${c.n}: ${text}   EV ${signed(r.ev)}`, ...detailLines(a));
          json.why = {rank: c.n, of: result.ranked.length, text, ev: r.ev, evFromPlays: a.ev, total: a.total, plays: a.plays};
          return true;
        }
        const w = whatIf(state, c.play, result, tOpts);
        if (!w.ok) return no(`! ${w.message}`);
        const a = w.answer;
        const gap = a.best.ev - a.ev;
        out.push(
          `what if: ${a.text}`,
          `  rank ${a.rank} of ${a.of}, EV ${signed(a.ev)}: ${a.rank === 1 ? 'this is the best' : `${gap.toFixed(1)} below the best (${a.best.text}, ${signed(a.best.ev)})`}`,
          ...(a.matches > 1 ? [`  (the best of ${a.matches} ways to do it: name the targets to pick one)`] : []),
          ...(a.widened ? ['  (the usual search left this play out: searched again with higher limits)'] : []),
          ...detailLines(a.analysis),
        );
        json.whatIf = a;
        return true;
      }
      default: return false;
    }
  }

  const EDITS = new Set<Command['kind']>(['team', 'teamLoad', 'teamSave', 'undo', 'fix', 'drop', 'next', 'goto']);

  function run(line: string, json: Record<string, unknown>): string[] {
    const parts = splitLine(line);
    const out: string[] = [];
    const events: Entry['events'] = [];
    let working = current();
    for (const part of parts) {
      // `teams` is a command of the CLI alone.
      if (part.trim().toLowerCase() === 'teams') {
        if (!working) { failed = true; return ['! no battle yet: paste "team ..." first']; }
        out.push(...teamLines(working));
        continue;
      }
      const parsed = parseCommand(part, working);
      if (parts.length === 1) { json.echo = parsed.echo; json.warnings = parsed.warnings; }
      const c = parsed.command;
      let ok: boolean;
      if (c && c.kind !== 'set') {
        if (c.kind === 'team' && parsed.echo) out.push(`> ${parsed.echo}`);
        for (const w of parsed.warnings) out.push(`! ${w.message}`);
        if (EDITS.has(c.kind) && parts.length > 1) { out.push(`! "${part}" must be on its own line`); ok = false; }
        else ok = EDITS.has(c.kind) ? editCommand(c, out, json) : viewCommand(c, working, out, json);
      } else {
        const s = step(working, part, parsed);
        out.push(...s.out);
        ok = !s.failed;
        if (ok) { working = s.state; events.push(...s.events); }
        if (parsed.reminders.length && ok) json.reminders = [...((json.reminders as string[]) ?? []), ...parsed.reminders];
      }
      if (!ok) {
        failed = true;
        // Show only why: what came before in this line did not happen.
        if (parts.length === 1) return out;
        return [...out.filter(l => l.startsWith('! ')), `! line not applied, at "${part}"`];
      }
    }
    if (events.length) {
      entries = [...entries, {text: line.trim(), events}];
      states = [...states, working!];
      save();
    }
    if (current()) json.turn = current()!.turn;
    return out;
  }

  const handle = (line: string): string[] => {
    const json: Record<string, unknown> = {input: line};
    let out: string[];
    failed = false;
    boardShown = false;
    try {
      out = run(line, json);
    } catch (e) {
      failed = true;
      out = [`! internal error: ${(e as Error)?.message ?? String(e)}`];
    }
    if (opts.json) { json.output = out; json.ok = !failed; return [JSON.stringify(json)]; }
    return out;
  };
  return {
    handle, notices,
    get state() { return current(); },
    get failed() { return failed; },
    get changed() { return changed; },
    get boardShown() { return boardShown; },
    board: () => { const s = current(); return s ? board(s) : []; },
  };
}

function previewLines(p: PreviewResult, ms: number): string[] {
  if (!p.options.length) return ['! no bring-4 options (see warnings)', ...p.warnings.map(w => `! ${w.message}`)];
  const n = p.names.me;
  return [`bring-4 (top ${p.options.length}, ${ms.toFixed(0)} ms, ${p.calcs.computed} calcs):`,
    ...p.options.map((o, i) => `  ${i + 1}. bring ${o.bring4.map(j => n[j]).join(', ')} | lead ${n[o.lead2[0]]} + ${n[o.lead2[1]]} | back ${n[o.back2[0]]} + ${n[o.back2[1]]}${o.mega === undefined ? '' : ` | Mega Evolve ${n[o.mega].replace(/-Mega(-[XYZ])?$/, '')}`} | score ${o.score.toFixed(2)}\n     ${o.reason}`),
    ...p.warnings.map(w => `! ${w.message}`)];
}

function adviceLines(s: BattleState, a: SearchResult, ms: number, o: CliOptions): string[] {
  const st = a.stats;
  const lines = [`advice for turn ${s.turn} (${o.profile} profile${o.cold ? ', cold' : ''}): ${ms.toFixed(0)} ms, ${st.calcComputed} calcs, ${st.myJoints}x${st.oppJoints} joints${st.truncated ? ', truncated' : ''}`];
  if (!a.top.length) lines.push('  (no legal action found)');
  a.top.forEach((r, i) => {
    lines.push(`  ${i + 1}. ${recLine(s, r)}`);
    if (r.risk) lines.push(`     risk: ${r.risk.text} (costs ${r.risk.evLoss.toFixed(1)} EV)`);
  });
  for (const w of a.warnings) lines.push(`! ${w.message}`);
  return lines;
}
