/**
 * VGC Battle Helper CLI (M8 S2). A REPL over the core: it keeps one BattleState, turns each line into events with `parseCommand`,
 * folds them in with `observe` (so the opponent level posterior is tracked), and prints the bring-4 and turn advice.
 * Run with `npm run cli -- [--profile cli|device] [--level beginner|intermediate|worst] [--view actual|worst] [--json] [--cold]`.
 */
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {
  advise, clearCalcCache, describeLevels, helpText, initBattle, observe, parseCommand, selectPreview, undo,
  type BattleState, type Level, type PokemonSet, type PreviewResult, type Recommendation, type SearchResult, type TurnConfigOverride, type TurnOptions, type TurnProfile,
} from '../../packages/vgc-core/src';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';

export interface CliOptions {
  profile: TurnProfile;
  level?: Level | 'worst';
  view?: 'actual' | 'worst';
  json: boolean;
  /** Clear the calc cache before each `advise`, so its time is a cold time. */
  cold: boolean;
}

/** Parse the command line. Never throws: a bad flag comes back as `error`. */
export function parseArgs(argv: readonly string[]): {opts: CliOptions; error?: string} {
  const opts: CliOptions = {profile: 'cli', json: false, cold: false};
  const fail = (error: string) => ({opts, error});
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = (): string | undefined => argv[++i];
    if (a === '--json') opts.json = true;
    else if (a === '--cold') opts.cold = true;
    else if (a === '--profile') {
      const v = val();
      if (v !== 'cli' && v !== 'device') return fail(`--profile is cli or device, not ${String(v)}`);
      opts.profile = v;
    } else if (a === '--level') {
      const v = val();
      if (v !== 'beginner' && v !== 'intermediate' && v !== 'worst') return fail(`--level is beginner, intermediate or worst, not ${String(v)}`);
      opts.level = v;
    } else if (a === '--view') {
      const v = val();
      if (v !== 'actual' && v !== 'worst') return fail(`--view is actual or worst, not ${String(v)}`);
      opts.view = v;
    } else return fail(`unknown option ${a}`);
  }
  return {opts};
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
  return {profile: o.profile, ...(Object.keys(config).length ? {config} : {})};
}

const pct = (r?: [number, number]): string => (r ? ` (KO ${r[0]}-${r[1]}%)` : '');
function recLine(r: Recommendation): string {
  const parts = r.parts.map(p => `${p.species}: ${p.label}${p.target ? ` → ${p.target}` : ''}${pct(p.koPct)}`).join(' | ');
  return `${parts}   EV ${r.ev >= 0 ? '+' : ''}${r.ev.toFixed(1)}`;
}

export interface Session {
  /** Handle one input line. Returns the lines of output (or one JSON line with `--json`). Never throws. */
  handle(line: string): string[];
  readonly state: BattleState | undefined;
}

/** The sets of my team, read back from the state (they are stored on each mon). */
const mySetsOf = (s: BattleState): PokemonSet[] => s.sides.me.team.map(m => m.set).filter((x): x is PokemonSet => !!x);

export function createSession(opts: CliOptions, clock: () => number = () => Number(process.hrtime.bigint()) / 1e6): Session {
  const tOpts = turnOptions(opts);
  const cfg = resolveTurnConfig(tOpts).config;
  let sets: PokemonSet[] | undefined;
  let state: BattleState | undefined;

  const handle = (line: string): string[] => {
    const out: string[] = [];
    const json: Record<string, unknown> = {input: line};
    const say = (s: string) => out.push(s);
    try {
      const r = parseCommand(line, state);
      if (r.echo && (!r.command || r.command.kind === 'team')) say(`> ${r.echo}`);
      for (const w of r.warnings) say(`! ${w.message}`);
      if (r.command?.kind === 'help') for (const l of helpText(r.command.topic)) say(l);
      json.echo = r.echo;
      json.warnings = r.warnings;

      if (r.command?.kind === 'team') {
        sets = r.command.sets;
        state = initBattle({me: sets});
        say(`team loaded (${sets.length} Pokémon). Next: opp A, B, C, D, E, F`);
      } else if (r.command?.kind === 'undo') {
        if (!state) say('! nothing to undo');
        else {
          const u = undo(state);
          if (u.ok) { state = u.state; say('undone'); } else say(`! ${u.error.message}`);
        }
      } else if (r.command?.kind === 'state') {
        if (!state) say('! no battle yet: paste "team ..." first');
        else for (const l of describeState(state, cfg)) say(l);
      } else if (r.command?.kind === 'preview') {
        if (!state || !mySetsOf(state).length) say('! no team yet: paste "team ..." first');
        else if (!state.sides.opp.team.length) say('! no opponent team yet: "opp A, B, C, D, E, F"');
        else {
          const t0 = clock();
          const p = selectPreview({
            me: mySetsOf(state), opp: state.sides.opp.team.map(m => m.species),
            ...(state.sides.opp.team.every(m => m.sheet) ? {oppSheets: state.sides.opp.team.map(m => m.sheet!)} : {}),
          }, {profile: opts.profile, ...(tOpts.config?.view ? {forms: tOpts.config.view} : {})});
          const ms = clock() - t0;
          for (const l of previewLines(p, ms)) say(l);
          json.preview = {ms, options: p.options.map(o => ({bring4: o.bring4.map(i => p.names.me[i]), lead2: o.lead2.map(i => p.names.me[i]), back2: o.back2.map(i => p.names.me[i]), mega: o.mega === undefined ? null : p.names.me[o.mega], score: o.score, reason: o.reason}))};
        }
      } else if (r.command?.kind === 'advise') {
        if (!state) say('! no battle yet: paste "team ..." first');
        else if (!state.sides.me.actives.some(a => a !== null) || !state.sides.opp.actives.some(a => a !== null)) say('! nobody is on the field: "lead A, B", then "switch X in" for each opponent lead');
        else {
          if (opts.cold) clearCalcCache();
          const t0 = clock();
          const a = advise(state, tOpts);
          const ms = clock() - t0;
          for (const l of adviceLines(state, a, ms, opts)) say(l);
          json.advise = {ms, stats: a.stats, posterior: a.opponent.posterior, top: a.top.map(x => ({ev: x.ev, key: x.key, risk: x.risk ?? null, parts: x.parts.map(p => ({slot: p.slot, species: p.species, label: p.label, target: p.target ?? null, dmgPct: p.dmgPct ?? null, koPct: p.koPct ?? null}))})), warnings: a.warnings};
        }
      }

      if (r.events.length) {
        if (!state) say('! no battle yet: paste "team ..." first');
        else {
          let cur = state;
          for (const e of r.events) {
            const o = observe(cur, e, tOpts);
            if (!o.ok) { say(`! ${o.error.message}`); break; }
            cur = o.state;
            for (const w of o.warnings) say(`! ${w.message}`);
            if (e.type === 'TurnEnded') say(describeLevels(cur.levels, cfg));
          }
          state = cur;
          json.turn = state.turn;
          for (const m of r.reminders) say(`reminder: ${m}`);
          if (r.reminders.length) json.reminders = r.reminders;
        }
      }
    } catch (e) {
      say(`! internal error: ${(e as Error)?.message ?? String(e)}`);
    }
    if (opts.json) { json.output = out; return [JSON.stringify(json)]; }
    return out;
  };
  return {handle, get state() { return state; }};
}

function describeState(s: BattleState, cfg: ReturnType<typeof resolveTurnConfig>['config']): string[] {
  const f = s.field;
  const bits = [f.weather && `weather ${f.weather.name} (${f.weather.turnsLeft})`, f.terrain && `terrain ${f.terrain.name} (${f.terrain.turnsLeft})`, f.trickRoom && `trick room (${f.trickRoom.turnsLeft})`,
    f.sides.me.tailwind && `my tailwind (${f.sides.me.tailwind.turnsLeft})`, f.sides.opp.tailwind && `opp tailwind (${f.sides.opp.tailwind.turnsLeft})`].filter(Boolean);
  const lines = [`turn ${s.turn}${bits.length ? ` | ${bits.join(', ')}` : ''}`];
  for (const side of ['me', 'opp'] as const) {
    const mons = s.sides[side].team.filter(m => m.brought || side === 'me').map(m => {
      const st = m.fainted ? 'fainted' : `${Math.round(m.hpPct)}%${m.status ? ` ${m.status}` : ''}${m.active ? ` slot ${m.slot}` : ''}`;
      return `${m.form ?? m.species} ${st}`;
    });
    lines.push(`${side}: ${mons.join('; ') || '(none brought yet)'}`);
  }
  lines.push(describeLevels(s.levels, cfg));
  return lines;
}

function previewLines(p: PreviewResult, ms: number): string[] {
  if (!p.options.length) return ['! no bring-4 options (see warnings)', ...p.warnings.map(w => `! ${w.message}`)];
  const n = p.names.me;
  return [`bring-4 (top ${p.options.length}, ${ms.toFixed(0)} ms, ${p.calcs.computed} calcs):`,
    ...p.options.map((o, i) => `  ${i + 1}. bring ${o.bring4.map(j => n[j]).join(', ')} | lead ${n[o.lead2[0]]} + ${n[o.lead2[1]]} | back ${n[o.back2[0]]} + ${n[o.back2[1]]}${o.mega === undefined ? '' : ` | Mega ${n[o.mega]}`} | score ${o.score.toFixed(2)}\n     ${o.reason}`),
    ...p.warnings.map(w => `! ${w.message}`)];
}

function adviceLines(s: BattleState, a: SearchResult, ms: number, o: CliOptions): string[] {
  const st = a.stats;
  const lines = [`advice for turn ${s.turn} (${o.profile} profile${o.cold ? ', cold' : ''}): ${ms.toFixed(0)} ms, ${st.calcComputed} calcs, ${st.myJoints}x${st.oppJoints} joints${st.truncated ? ', truncated' : ''}`];
  if (!a.top.length) lines.push('  (no legal action found)');
  a.top.forEach((r, i) => {
    lines.push(`  ${i + 1}. ${recLine(r)}`);
    if (r.risk) lines.push(`     risk: ${r.risk.text} (${r.risk.evLoss.toFixed(1)})`);
  });
  for (const w of a.warnings) lines.push(`! ${w.message}`);
  return lines;
}

/** Ends a multi-line paste. It is not `end`, which is the end-turn command. */
export const PASTE_END = '/end';

/** Collect a "team" or "oppsheet" paste up to `/end` and pass every other line straight to the session. */
export function createFeeder(session: Session): (line: string) => string[] {
  let buf: string[] | undefined;
  return line => {
    if (buf) {
      if (line.trim().toLowerCase() !== PASTE_END) { buf.push(line); return []; }
      const text = buf.join('\n');
      buf = undefined;
      return session.handle(text);
    }
    if (/^(team|oppsheet)\s*$/i.test(line.trim())) { buf = [line.trim()]; return []; }
    return session.handle(line);
  };
}

async function main(argv: string[]): Promise<number> {
  const {opts, error} = parseArgs(argv);
  if (error) { console.error(error); return 2; }
  const session = createSession(opts);
  const rl = createInterface({input: process.stdin, output: process.stdout, terminal: false, prompt: opts.json ? '' : 'vgc> '});
  if (!opts.json && process.stdin.isTTY) rl.prompt();
  const feed = createFeeder(session);
  for await (const line of rl) {
    if (line.trim().toLowerCase() === 'quit' || line.trim().toLowerCase() === 'exit') break;
    for (const l of feed(line)) console.log(l);
    if (!opts.json && process.stdin.isTTY) rl.prompt();
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; });
}
