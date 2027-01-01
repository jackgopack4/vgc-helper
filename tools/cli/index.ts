/**
 * VGC Battle Helper CLI. It keeps one battle (`session.ts`), turns each line into events with `parseCommand`, folds them in with
 * `observe` (so the opponent level posterior is tracked), and prints the bring-4 and turn advice.
 * Run with `npm run cli -- [--battle name] [--from name] [--replay id|file --side p1|p2 [--sheets open|closed]] [--list] [--profile cli|device] [--level beginner|intermediate|worst]
 * [--view actual|worst] [--hp-rounding floor|unknown] [--json] [--cold]`.
 */
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import type {ReplayRef} from './replay';
import {createSession, type CliOptions, type Session} from './session';
import {NAME_HELP, hasBattle, listBattles, loadBattle, saveBattle, validName, type SavedOptions} from './store';

export {createSession, turnOptions, type CliOptions, type Session, type SessionConfig} from './session';

export interface CliArgs {
  opts: CliOptions;
  error?: string;
  /** The flags that were typed. */
  given: Set<keyof SavedOptions>;
  battle?: string;
  from?: string;
  list?: boolean;
  replay?: ReplayRef;
}

/** Parse the command line. Never throws: a bad flag comes back as `error`. */
export function parseArgs(argv: readonly string[]): CliArgs {
  const opts: CliOptions = {profile: 'cli', json: false, cold: false};
  const res: CliArgs = {opts, given: new Set()};
  const fail = (error: string) => ({...res, error});
  let ref: string | undefined, side: string | undefined, sheets: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = (): string | undefined => argv[++i];
    if (a === '--json') opts.json = true;
    else if (a === '--cold') opts.cold = true;
    else if (a === '--list') res.list = true;
    else if (a === '--replay') {
      ref = val();
      if (ref === undefined) return fail('--replay needs a replay id or a log file');
    } else if (a === '--side') side = val() ?? '';
    else if (a === '--sheets') sheets = val() ?? '';
    else if (a === '--battle' || a === '--from') {
      const v = val();
      if (v === undefined || !validName(v)) return fail(`${a} needs a battle name: ${NAME_HELP}`);
      res[a === '--battle' ? 'battle' : 'from'] = v;
    } else if (a === '--profile') {
      const v = val();
      if (v !== 'cli' && v !== 'device') return fail(`--profile is cli or device, not ${String(v)}`);
      opts.profile = v;
      res.given.add('profile');
    } else if (a === '--level') {
      const v = val();
      if (v !== 'beginner' && v !== 'intermediate' && v !== 'worst') return fail(`--level is beginner, intermediate or worst, not ${String(v)}`);
      opts.level = v;
      res.given.add('level');
    } else if (a === '--view') {
      const v = val();
      if (v !== 'actual' && v !== 'worst') return fail(`--view is actual or worst, not ${String(v)}`);
      opts.view = v;
      res.given.add('view');
    } else if (a === '--hp-rounding') {
      const v = val();
      if (v !== 'floor' && v !== 'unknown') return fail(`--hp-rounding is floor or unknown, not ${String(v)}`);
      opts.hpRounding = v;
      res.given.add('hpRounding');
    } else return fail(`unknown option ${a}`);
  }
  if (res.from !== undefined && res.battle === undefined) return fail('--from needs --battle <new name>');
  if (sheets !== undefined && sheets !== 'open' && sheets !== 'closed') return fail('--sheets is open or closed');
  if (sheets !== undefined && ref === undefined) return fail('--sheets goes with --replay: a saved battle keeps its mode');
  if (ref !== undefined || side !== undefined) {
    if (ref === undefined) return fail('--side goes with --replay');
    if (side !== 'p1' && side !== 'p2') return fail('--replay needs --side p1 or --side p2');
    if (res.battle === undefined) return fail('--replay needs --battle <new name>');
    if (res.from !== undefined) return fail('--replay and --from cannot be used together');
    res.replay = {ref, side, ...(sheets === 'closed' ? {sheets} : {})};
  }
  return res;
}

/** Ends a multi-line paste. It is not `end`, which is the end-turn command. */
export const PASTE_END = '/end';

/** Collect a "team" or "oppsheet" paste up to `/end` and pass every other line straight to the session. */
export function createFeeder(session: Session): ((line: string) => string[]) & {pasting(): boolean} {
  let buf: string[] | undefined;
  const feed = (line: string): string[] => {
    if (buf) {
      if (line.trim().toLowerCase() !== PASTE_END) { buf.push(line); return []; }
      const text = buf.join('\n');
      buf = undefined;
      return session.handle(text);
    }
    if (/^(team|oppsheet)\s*$/i.test(line.trim())) { buf = [line.trim()]; return []; }
    return session.handle(line);
  };
  return Object.assign(feed, {pasting: () => buf !== undefined});
}

/** `--from`: copy a battle under a new name, for a what-if. Returns why it could not. */
export function copyBattle(dataDir: string, from: string, to: string): string | undefined {
  if (hasBattle(dataDir, to)) return `battle "${to}" is already there: pick a new name`;
  const {file, error} = loadBattle(dataDir, from);
  if (error) return error;
  if (!file) return `no saved battle "${from}"`;
  saveBattle(dataDir, to, file);
  return undefined;
}

export interface RunIo {
  lines: AsyncIterable<string>;
  print: (line: string) => void;
  /** A person is typing: a rejected line does not stop the run. */
  tty: boolean;
  dataDir?: string;
  prompt?: () => void;
}

/** Run the CLI over its input. Returns the exit code. */
export async function runCli(argv: readonly string[], io: RunIo): Promise<number> {
  const args = parseArgs(argv);
  const {opts, battle} = args;
  const dataDir = io.dataDir ?? __dirname;
  if (args.error) { io.print(args.error); return 2; }
  if (args.list) {
    const all = listBattles(dataDir);
    if (!all.length) io.print('(no saved battles)');
    for (const b of all) io.print(`${b.name}  ${b.error ? '(cannot be read)' : `turn ${b.turn}, ${b.entries} entries`}  ${b.changed.toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    return 0;
  }
  let session: Session;
  try {
    if (args.from !== undefined) {
      const why = copyBattle(dataDir, args.from, battle!);
      if (why) { io.print(`! ${why}`); return 1; }
    }
    session = createSession(opts, {dataDir, given: args.given, ...(battle === undefined ? {} : {battle}), ...(args.replay ? {replay: args.replay} : {})});
  } catch (e) {
    io.print(`! ${(e as Error).message}`);
    return 1;
  }
  for (const n of session.notices) io.print(n);
  if (args.replay) {
    io.print(`replay ${args.replay.ref} as ${args.replay.side}: "advise", "why", "next"`);
    for (const l of session.board()) io.print(l);
  }

  // A saved batch stops at the first rejected line: the lines after it were written for a board that does not exist.
  const stops = battle !== undefined && !io.tty;
  const feed = createFeeder(session);
  let applied = 0, code = 0;
  const skipped: string[] = [];
  let pasting = false;
  io.prompt?.();
  for await (const line of io.lines) {
    const word = line.trim().toLowerCase();
    if (code) { if (word) skipped.push(line.trim()); continue; }
    if (!pasting && (word === 'quit' || word === 'exit')) break;
    if (!pasting && !word && battle !== undefined) continue;
    const out = feed(line);
    pasting = feed.pasting();
    for (const l of out) io.print(l);
    if (!pasting) {
      if (session.failed && stops) code = 1;
      else if (!session.failed) applied++;
    }
    io.prompt?.();
  }
  // An open paste took every line after it: say so, or nothing would show.
  if (feed.pasting()) { io.print(`! the pasted team was not closed with a line "${PASTE_END}": nothing after "team" was run`); code = 1; }
  else if (code) io.print(`! stopped: line ${applied + 1} was rejected. Applied: ${applied} line${applied === 1 ? '' : 's'}. Not run: ${skipped.length ? skipped.map(l => `"${l}"`).join(', ') : 'nothing else'}`);
  if (battle !== undefined && session.changed && !session.boardShown) {
    const lines = session.board();
    if (opts.json) io.print(JSON.stringify({board: lines}));
    else for (const l of lines) io.print(l);
  }
  return code;
}

async function main(argv: string[]): Promise<number> {
  const {opts} = parseArgs(argv);
  const tty = !!process.stdin.isTTY;
  const rl = createInterface({input: process.stdin, output: process.stdout, terminal: false, prompt: opts.json ? '' : 'vgc> '});
  const code = await runCli(argv, {lines: rl, print: l => console.log(l), tty, ...(!opts.json && tty ? {prompt: () => rl.prompt()} : {})});
  rl.close();
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; });
}
