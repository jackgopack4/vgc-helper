/**
 * Replay fetch and anonymize (M8 S3 Decision 7, M8 S4). `npm run replays:fetch -- [--format f] [--count n] [--out dir] [--max-pages n] [id...]`.
 * Unit tests inject `fetch`. With no ids it picks the highest-rated replays from the public search.
 * For each replay id it gets `https://replay.pokemonshowdown.com/<id>.log`, drops the chat and lobby lines, replaces the two player names
 * with `p1` and `p2` and every nickname with its species, writes the log and adds a row to `index.json`. Player names are kept only as a 12-character sha256 key, for the split.
 * A downloaded log is untrusted data: nothing here runs it.
 */
import {createHash} from 'node:crypto';
import {mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseReplay, type ParsedReplay} from './parse';

export const REPLAY_HOST = 'https://replay.pokemonshowdown.com';
/** Lines that carry chat, lobby or free text: dropped before a log is stored. */
const DROPPED = new Set(['c', 'c:', 'j', 'l', 'raw', 'html', 'uhtml', 'uhtmlchange', 'inactive', 'inactiveoff']);
/** Lines whose text can quote a name inside a longer string. `''` is a plain `||text` line ("... is ready for game 2."). */
const FREE_TEXT = new Set(['-message', '-hint', '']);

export interface SearchRow {id: string; format?: string; uploadtime?: number; rating?: number | null; players?: string[]}
export interface IndexRow {
  id: string; format: string; date?: string; rating?: number; url: string;
  playerKeys: [string, string]; split: 'fit' | 'holdout'; showteam: boolean;
}
export type FetchFn = (url: string) => Promise<{ok: boolean; status: number; text(): Promise<string>; json?(): Promise<unknown>}>;

/** 12 hex characters of sha256 over the lower-cased, trimmed name. Used only to keep one player's replays on one side of the split. */
export const playerKey = (name: string): string =>
  createHash('sha256').update(name.trim().toLowerCase()).digest('hex').slice(0, 12);

export interface Anonymized {log: string; keys: [string, string]; showteam: boolean; format: string}

/** `p1a: Nick`, `p1: Nick` or the same after `[of] `. */
const IDENT = /^(\[of\] )?(p[1-4])([a-d])?: (.*)$/;

/** Nickname to species for each side, from the switch lines (`switch|p1a: Nick|Species, L50, M|HP`). The first species seen wins. */
function nicknames(lines: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of lines) {
    const p = l.split('|');
    if (p[1] !== 'switch' && p[1] !== 'drag' && p[1] !== 'replace') continue;
    const m = IDENT.exec(p[2] ?? '');
    const species = (p[3] ?? '').split(',')[0].trim();
    if (!m || !species) continue;
    const key = `${m[2]}:${m[4]}`;
    if (!out.has(key)) out.set(key, species);
  }
  return out;
}

/** Empty the nickname field of each packed set (`Nick|Species|...]...`). With no species field the name is the species, so it stays. */
const scrubTeam = (packed: string): string =>
  packed.split(']').map(set => { const f = set.split('|'); if (f.length > 1 && f[1]) f[0] = ''; return f.join('|'); }).join(']');

/** Replace the player names and nicknames and drop the chat and lobby lines. Never throws; a log with no `|player|` lines keeps empty keys. */
export function anonymize(log: string): Anonymized {
  const names: {p1: string; p2: string} = {p1: '', p2: ''};
  let format = '';
  let showteam = false;
  const lines = log.split(/\r?\n/);
  for (const l of lines) {
    const p = l.split('|');
    if (p[1] === 'player' && (p[2] === 'p1' || p[2] === 'p2') && p[3]) names[p[2]] = p[3];
    if (p[1] === 'tier') format = p[2] ?? '';
    if (p[1] === 'showteam') showteam = true;
  }
  const nicks = nicknames(lines);
  const playerOf = (name: string) => (['p1', 'p2'] as const).find(who => names[who] === name);

  const field = (kind: string, value: string, index: number): string => {
    const m = IDENT.exec(value);
    if (m) {
      const [, of = '', side, slot = '', name] = m;
      // A position letter means a Pokémon. Without one, the text after `pN:` is a side's player name or a benched mon's nickname.
      const who = slot ? undefined : playerOf(name);
      const species = nicks.get(`${side}:${name}`);
      const sideLine = (kind === '-sidestart' || kind === '-sideend') && index === 2;
      if (who && (sideLine || !species)) return `${of}${side}: ${who}`;
      return species ? `${of}${side}${slot}: ${species}` : value;
    }
    return playerOf(value) ?? value;
  };

  const freeText = (value: string): string => {
    let t = value;
    for (const who of ['p1', 'p2'] as const) if (names[who]) t = t.split(names[who]).join(who);
    for (const [key, species] of nicks) {
      const nick = key.slice(key.indexOf(':') + 1);
      if (nick !== species) t = t.split(nick).join(species);
    }
    return t;
  };

  const out: string[] = [];
  for (const l of lines) {
    const p = l.split('|');
    const kind = p[1] ?? '';
    if (DROPPED.has(kind)) continue;
    if (p.length < 3) { out.push(l); continue; }
    if (kind === 'player' && (p[2] === 'p1' || p[2] === 'p2')) {
      p[3] = p[2];
      // A custom avatar is named after the account (`#name`).
      if (p[4]?.startsWith('#')) p[4] = '';
    } else if (kind === 'showteam') {
      out.push(`|showteam|${p[2]}|${scrubTeam(p.slice(3).join('|'))}`);
      continue;
    } else if (FREE_TEXT.has(kind)) {
      for (let i = 2; i < p.length; i++) p[i] = IDENT.test(p[i]) ? field(kind, p[i], i) : freeText(p[i]);
    } else if (kind !== 'tier') {
      for (let i = 2; i < p.length; i++) p[i] = field(kind, p[i], i);
    }
    out.push(p.join('|'));
  }
  return {log: out.join('\n'), keys: [names.p1 ? playerKey(names.p1) : '', names.p2 ? playerKey(names.p2) : ''], showteam, format};
}

/**
 * 70% fit, 30% held out, by sorted replay id (plan Decision 6). A player with 3 or more replays keeps all of them on one side:
 * replays that share such a player form one group, and a group is never split.
 */
export function assignSplit(rows: readonly Omit<IndexRow, 'split'>[]): IndexRow[] {
  const sorted = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const count = new Map<string, number>();
  for (const r of sorted) for (const k of new Set(r.playerKeys)) if (k) count.set(k, (count.get(k) ?? 0) + 1);
  const parent = sorted.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const owner = new Map<string, number>();
  sorted.forEach((r, i) => {
    for (const k of new Set(r.playerKeys)) {
      if (!k || (count.get(k) ?? 0) < 3) continue;
      const o = owner.get(k);
      if (o === undefined) owner.set(k, i);
      else parent[find(i)] = find(o);
    }
  });
  const groups = new Map<number, number[]>();
  sorted.forEach((_, i) => { const g = find(i); (groups.get(g) ?? groups.set(g, []).get(g)!).push(i); });
  const ordered = [...groups.values()].sort((a, b) => a[0] - b[0]);
  const target = Math.round(sorted.length * 0.7);
  const split = new Array<'fit' | 'holdout'>(sorted.length);
  let fit = 0;
  for (const g of ordered) {
    const toFit = fit === 0 || fit + g.length <= target;
    if (toFit) fit += g.length;
    for (const i of g) split[i] = toFit ? 'fit' : 'holdout';
  }
  return sorted.map((r, i) => ({...r, split: split[i]}));
}

/** The replay id must be a plain id (`gen9championsvgc2026regmd-12345`), so it cannot name another path or host. */
export const validId = (id: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(id) && id.length <= 80;

/** A search page has at most 50 rows; a 51st row is the first row of the next page and means there are more. */
const PAGE_FULL = 51;

/** One page of `search.json`, newest first. `count` is the raw row count; rows with no id are dropped from `rows`. */
export async function searchPage(format: string, fetchFn: FetchFn, before?: number): Promise<{rows: SearchRow[]; count: number; error?: string}> {
  const url = `${REPLAY_HOST}/search.json?format=${encodeURIComponent(format)}${before === undefined ? '' : `&before=${before}`}`;
  const none = (error: string) => ({rows: [], count: 0, error});
  try {
    const res = await fetchFn(url);
    if (!res.ok || !res.json) return none(`HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body)) return none('not a list');
    const rows = body.flatMap((x: unknown): SearchRow[] => {
      const o = x as Record<string, unknown> | null;
      if (typeof o?.id !== 'string') return [];
      return [{
        id: o.id, format: typeof o.format === 'string' ? o.format : undefined, uploadtime: typeof o.uploadtime === 'number' ? o.uploadtime : undefined,
        rating: typeof o.rating === 'number' ? o.rating : null,
        ...(Array.isArray(o.players) ? {players: o.players.filter((n): n is string => typeof n === 'string')} : {}),
      }];
    });
    return {rows, count: body.length};
  } catch (e) {
    return none(e instanceof Error ? e.message : String(e));
  }
}

/** Every search page up to `maxPages`, without the rows that two pages share. A failed page ends the search and is reported. */
export async function searchReplays(format: string, fetchFn: FetchFn, maxPages = 10): Promise<{rows: SearchRow[]; error?: string}> {
  const byId = new Map<string, SearchRow>();
  let before: number | undefined;
  for (let page = 0; page < maxPages; page++) {
    const r = await searchPage(format, fetchFn, before);
    if (r.error) return {rows: [...byId.values()], error: r.error};
    const known = byId.size;
    for (const row of r.rows) byId.set(row.id, row);
    const next = r.rows[PAGE_FULL - 2]?.uploadtime;
    if (r.count < PAGE_FULL || byId.size === known || next === undefined) break;
    before = next;
  }
  return {rows: [...byId.values()]};
}

/** Rated rows only, highest rating first. */
export const rankRows = (rows: readonly SearchRow[]): SearchRow[] =>
  rows.filter(r => typeof r.rating === 'number').sort((a, b) => b.rating! - a.rating! || (a.id < b.id ? -1 : 1));

export interface FetchOptions {
  /** Stop after this many logs are written. Default: every row. */
  count?: number;
  /** Written logs per player key. */
  perPlayer?: number;
}
export interface Coverage {mega: number; trickRoom: number; tailwind: number; weather: number; winners: {p1: number; p2: number; tie: number}}
export interface FetchResult {rows: IndexRow[]; failed: {id: string; reason: string}[]; capped: number; coverage: Coverage}

/** The parsed replay, or why the log cannot be a fixture. */
function checkLog(log: string, id: string): ParsedReplay | string {
  if (!/^\|(win|tie)(\||$)/m.test(log)) return 'the log stops before a result';
  try {
    const r = parseReplay(log, {id});
    if (!r.sheets) return 'no showteam';
    return r.turns.length ? r : 'no turns';
  } catch (e) {
    return `parse failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function addCoverage(c: Coverage, r: ParsedReplay): void {
  const events = r.turns.flatMap(t => t.events.p1View);
  const field = (kind: string) => events.some(e => e.type === 'FieldChanged' && e.kind === kind && e.value !== false && e.value !== 'none');
  if (events.some(e => e.type === 'FormeChanged' && e.forme.includes('-Mega'))) c.mega++;
  if (field('trickroom')) c.trickRoom++;
  if (field('tailwind')) c.tailwind++;
  if (field('weather')) c.weather++;
  c.winners[r.winner ?? 'tie']++;
}

/**
 * Fetch each row's log in order, anonymize and parse it, and write `<outDir>/<id>.log` and `<outDir>/index.json`.
 * A failed or unusable id is reported, not thrown. A row with `players` over the cap is not fetched.
 */
export async function fetchReplays(rows: readonly SearchRow[], outDir: string, fetchFn: FetchFn, opts: FetchOptions = {}): Promise<FetchResult> {
  const {count = Infinity, perPlayer = 3} = opts;
  mkdirSync(outDir, {recursive: true});
  const done: Omit<IndexRow, 'split'>[] = [];
  const failed: FetchResult['failed'] = [];
  const coverage: Coverage = {mega: 0, trickRoom: 0, tailwind: 0, weather: 0, winners: {p1: 0, p2: 0, tie: 0}};
  const used = new Map<string, number>();
  const full = (keys: readonly string[]) => keys.some(k => k && (used.get(k) ?? 0) >= perPlayer);
  let capped = 0;
  for (const r of rows) {
    if (done.length >= count) break;
    if (!validId(r.id)) { failed.push({id: r.id, reason: 'bad id'}); continue; }
    if (full((r.players ?? []).map(playerKey))) { capped++; continue; }
    const url = `${REPLAY_HOST}/${r.id}.log`;
    try {
      const res = await fetchFn(url);
      if (!res.ok) { failed.push({id: r.id, reason: `HTTP ${res.status}`}); continue; }
      const a = anonymize(await res.text());
      if (full(a.keys)) { capped++; continue; }
      const parsed = checkLog(a.log, r.id);
      if (typeof parsed === 'string') { failed.push({id: r.id, reason: parsed}); continue; }
      writeFileSync(join(outDir, `${r.id}.log`), `${a.log}\n`);
      for (const k of new Set(a.keys)) used.set(k, (used.get(k) ?? 0) + 1);
      addCoverage(coverage, parsed);
      done.push({
        id: r.id, format: a.format || r.format || '', ...(r.uploadtime ? {date: new Date(r.uploadtime * 1000).toISOString().slice(0, 10)} : {}),
        ...(typeof r.rating === 'number' ? {rating: r.rating} : {}), url, playerKeys: a.keys, showteam: a.showteam,
      });
    } catch (e) {
      failed.push({id: r.id, reason: e instanceof Error ? e.message : String(e)});
    }
  }
  const indexed = assignSplit(done);
  writeFileSync(join(outDir, 'index.json'), `${JSON.stringify({rows: indexed}, null, 2)}\n`);
  return {rows: indexed, failed, capped, coverage};
}

/** One request at a time, with `ms` between the end of one and the start of the next. */
export function throttle(fetchFn: FetchFn, ms: number, sleep: (ms: number) => Promise<void>): FetchFn {
  let last: Promise<unknown> | undefined;
  return url => {
    const next = (last ? last.then(() => sleep(ms)) : Promise.resolve()).then(() => fetchFn(url));
    last = next.catch(() => undefined);
    return next;
  };
}

export interface FetchArgs {format: string; count: number; out: string; maxPages: number; ids: string[]}

export function parseFetchArgs(argv: readonly string[]): FetchArgs | string {
  const args: FetchArgs = {format: 'gen9championsvgc2026regmdbo3', count: 40, out: 'fixtures/replays', maxPages: 10, ids: []};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args.ids.push(a); continue; }
    const v = argv[++i];
    if (v === undefined) return `${a} needs a value`;
    if (a === '--format') args.format = v;
    else if (a === '--out') args.out = v;
    else if (a === '--count' || a === '--max-pages') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) return `${a} must be a positive whole number`;
      args[a === '--count' ? 'count' : 'maxPages'] = n;
    } else return `unknown option ${a}`;
  }
  return args;
}

/** The command: search (or take the ids), fetch, and print the summary. Returns the exit code. */
export async function runFetch(argv: readonly string[], fetchFn: FetchFn, print: (line: string) => void): Promise<number> {
  const args = parseFetchArgs(argv);
  if (typeof args === 'string') { print(args); return 2; }
  let rows: SearchRow[] = args.ids.map(id => ({id}));
  if (!args.ids.length) {
    const found = await searchReplays(args.format, fetchFn, args.maxPages);
    if (found.error) print(`search stopped early: ${found.error}`);
    rows = rankRows(found.rows);
    print(`search: ${found.rows.length} replays, ${rows.length} with a rating`);
  }
  if (!rows.length) { print('nothing to fetch'); return 1; }
  const r = await fetchReplays(rows, args.out, fetchFn, args.ids.length ? {} : {count: args.count});
  const c = r.coverage;
  print(`written: ${r.rows.length} logs in ${args.out} (fit ${r.rows.filter(x => x.split === 'fit').length}, holdout ${r.rows.filter(x => x.split === 'holdout').length})`);
  print(`logs with: Mega ${c.mega}, Trick Room ${c.trickRoom}, Tailwind ${c.tailwind}, weather ${c.weather}`);
  print(`winner side: p1 ${c.winners.p1}, p2 ${c.winners.p2}, tie ${c.winners.tie}`);
  print(`skipped by the per-player cap: ${r.capped}; dropped: ${r.failed.length}`);
  for (const f of r.failed) print(`  ${f.id}: ${f.reason}`);
  const extra = readdirSync(args.out).filter(f => f.endsWith('.log') && !r.rows.some(x => `${x.id}.log` === f));
  if (extra.length) print(`not in index.json (from an earlier run): ${extra.join(', ')}`);
  return r.rows.length ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const http = throttle(url => fetch(url, {signal: AbortSignal.timeout(30000)}), 500, ms => new Promise(done => setTimeout(done, ms)));
  runFetch(process.argv.slice(2), http, line => console.log(line)).then(code => { process.exitCode = code; });
}
