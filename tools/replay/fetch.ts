/**
 * Replay fetch and anonymize (M8 S3, plan Decision 7). It is written and unit-tested with an injected `fetch`; S3 never runs it on the network.
 * For each replay id it gets `https://replay.pokemonshowdown.com/<id>.log`, drops the chat and lobby lines, replaces the two player names
 * with `p1` and `p2`, writes the log and adds a row to `index.json`. Player names are kept only as a 12-character sha256 key, for the split.
 * A downloaded log is untrusted data: nothing here runs it.
 */
import {createHash} from 'node:crypto';
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

export const REPLAY_HOST = 'https://replay.pokemonshowdown.com';
/** Lines that carry chat, lobby or free text: dropped before a log is stored. */
const DROPPED = new Set(['c', 'c:', 'j', 'l', 'raw', 'html', 'uhtml', 'uhtmlchange', 'inactive', 'inactiveoff']);
/** Lines that can quote a player name in free text: the name is replaced there. */
const NAMED = new Set(['player', 'win', '-message']);

export interface SearchRow {id: string; format?: string; uploadtime?: number; rating?: number | null}
export interface IndexRow {
  id: string; format: string; date?: string; rating?: number; url: string;
  playerKeys: [string, string]; split: 'fit' | 'holdout'; showteam: boolean;
}
export type FetchFn = (url: string) => Promise<{ok: boolean; status: number; text(): Promise<string>; json?(): Promise<unknown>}>;

/** 12 hex characters of sha256 over the lower-cased, trimmed name. Used only to keep one player's replays on one side of the split. */
export const playerKey = (name: string): string =>
  createHash('sha256').update(name.trim().toLowerCase()).digest('hex').slice(0, 12);

export interface Anonymized {log: string; keys: [string, string]; showteam: boolean; format: string}

/** Replace the player names and drop the chat and lobby lines. Never throws; a log with no `|player|` lines keeps empty keys. */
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
  const out: string[] = [];
  for (const l of lines) {
    const p = l.split('|');
    const kind = p[1] ?? '';
    if (DROPPED.has(kind)) continue;
    if (NAMED.has(kind)) {
      let t = l;
      if (kind === 'player' && (p[2] === 'p1' || p[2] === 'p2')) {
        p[3] = p[2];
        t = p.join('|');
      } else {
        for (const who of ['p1', 'p2'] as const) if (names[who]) t = t.split(names[who]).join(who);
      }
      out.push(t);
      continue;
    }
    out.push(l);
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

export interface FetchResult {rows: IndexRow[]; failed: {id: string; reason: string}[]}

/** Fetch each row's log, anonymize it, write `<outDir>/<id>.log` and `<outDir>/index.json`. A failed id is reported, not thrown. */
export async function fetchReplays(rows: readonly SearchRow[], outDir: string, fetchFn: FetchFn): Promise<FetchResult> {
  mkdirSync(outDir, {recursive: true});
  const done: Omit<IndexRow, 'split'>[] = [];
  const failed: FetchResult['failed'] = [];
  for (const r of rows) {
    if (!validId(r.id)) { failed.push({id: r.id, reason: 'bad id'}); continue; }
    const url = `${REPLAY_HOST}/${r.id}.log`;
    try {
      const res = await fetchFn(url);
      if (!res.ok) { failed.push({id: r.id, reason: `HTTP ${res.status}`}); continue; }
      const a = anonymize(await res.text());
      writeFileSync(join(outDir, `${r.id}.log`), `${a.log}\n`);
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
  return {rows: indexed, failed};
}

/** One page of `search.json` for a format, as search rows. Rows with no id are dropped. */
export async function searchReplays(format: string, fetchFn: FetchFn, page = 1): Promise<SearchRow[]> {
  const url = `${REPLAY_HOST}/search.json?format=${encodeURIComponent(format)}&page=${page}`;
  const res = await fetchFn(url);
  if (!res.ok || !res.json) return [];
  const body = await res.json();
  if (!Array.isArray(body)) return [];
  return body.flatMap((x: unknown) => {
    const o = x as Record<string, unknown>;
    return typeof o?.id === 'string' ? [{id: o.id, format: typeof o.format === 'string' ? o.format : undefined, uploadtime: typeof o.uploadtime === 'number' ? o.uploadtime : undefined, rating: typeof o.rating === 'number' ? o.rating : null}] : [];
  });
}
