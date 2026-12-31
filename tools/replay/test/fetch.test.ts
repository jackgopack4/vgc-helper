import {describe, it, expect} from 'vitest';
import {mkdtempSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {anonymize, assignSplit, fetchReplays, parseFetchArgs, playerKey, rankRows, runFetch, searchReplays, throttle, validId, type FetchFn, type IndexRow, type SearchRow} from '../fetch';

const LOG = [
  '|j|☆alice', '|player|p1|Alice Smith|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D',
  '|c|☆Alice Smith|gg', '|raw|Alice Smith won', '|html|<b>x</b>', '|uhtml|a|b', '|inactive|bobby has 30 seconds left', '|l|☆bobby',
  '|showteam|p1|abc', '|switch|p1a: Zard|Charizard, L50, M|100/100', '|-message|bobby forfeited.', '|win|Alice Smith',
].join('\n');

/** Synthetic, hand-written lines: the smallest log the tool accepts. */
const game = (p1: string, p2: string, extra: string[] = []) => {
  const team = 'Incineroar||SitrusBerry|Intimidate|FakeOut,Protect|Adamant|||||50|]Torkoal||Charcoal|Drought|Protect,Eruption|Quiet|||||50|';
  return [
    `|player|p1|${p1}|1|1500`, `|player|p2|${p2}|2|1480`, '|tier|[Gen 9 Champions] VGC 2026 Reg M-D',
    `|showteam|p1|${team}`, `|showteam|p2|${team}`, '|start',
    '|switch|p1a: Incineroar|Incineroar, L50, M|100/100', '|switch|p1b: Torkoal|Torkoal, L50, M|100/100',
    '|switch|p2a: Incineroar|Incineroar, L50, M|100/100', '|switch|p2b: Torkoal|Torkoal, L50, M|100/100',
    '|turn|1', ...extra, `|win|${p1}`,
  ].join('\n');
};

const row = (id: string, k1: string, k2: string): Omit<IndexRow, 'split'> => ({id, format: 'f', url: '', playerKeys: [k1, k2], showteam: true});

describe('anonymize', () => {
  it('replaces the names and drops chat and lobby lines', () => {
    const a = anonymize(LOG);
    expect(a.log).not.toMatch(/Alice|bobby/i);
    expect(a.log).toContain('|player|p1|p1|1|1500');
    expect(a.log).toContain('|player|p2|p2|2|1480');
    expect(a.log).toContain('|win|p1');
    expect(a.log).toContain('|-message|p2 forfeited.');
    for (const k of ['c', 'j', 'l', 'raw', 'html', 'uhtml', 'inactive']) expect(a.log).not.toContain(`|${k}|`);
    expect(a.log).toContain('|switch|p1a: Charizard|Charizard, L50, M|100/100');
    expect(a.showteam).toBe(true);
    expect(a.format).toBe('[Gen 9 Champions] VGC 2026 Reg M-D');
  });
  it('keeps a 12-character key that depends on the name only', () => {
    const a = anonymize(LOG);
    expect(a.keys).toEqual([playerKey('Alice Smith'), playerKey('bobby')]);
    expect(a.keys[0]).toMatch(/^[0-9a-f]{12}$/);
    expect(playerKey(' ALICE smith ')).toBe(a.keys[0]);
  });
  it('does not throw on a log with no players', () => {
    expect(anonymize('').keys).toEqual(['', '']);
    expect(anonymize('|win|x').log).toBe('|win|x');
  });
});

describe('assignSplit', () => {
  it('splits about 70/30 by sorted id', () => {
    const rows = Array.from({length: 10}, (_, i) => row(`r${String(i).padStart(2, '0')}`, `a${i}`, `b${i}`));
    const s = assignSplit([...rows].reverse());
    expect(s.map(r => r.id)).toEqual(rows.map(r => r.id));
    expect(s.filter(r => r.split === 'fit')).toHaveLength(7);
    expect(s.slice(0, 7).every(r => r.split === 'fit')).toBe(true);
  });
  it('keeps every replay of a player with 3 or more on one side', () => {
    const rows = [
      row('r01', 'X', 'a1'), row('r02', 'b2', 'b3'), row('r03', 'b4', 'b5'), row('r04', 'b6', 'b7'), row('r05', 'b8', 'b9'),
      row('r06', 'X', 'c1'), row('r07', 'c2', 'c3'), row('r08', 'c4', 'c5'), row('r09', 'X', 'c6'), row('r10', 'c7', 'c8'),
    ];
    const s = assignSplit(rows);
    const x = new Set(s.filter(r => r.playerKeys.includes('X')).map(r => r.split));
    expect(x.size).toBe(1);
  });
  it('a player with 2 replays may be on both sides', () => {
    const rows = Array.from({length: 10}, (_, i) => row(`r${i}`, i === 0 || i === 9 ? 'Y' : `a${i}`, `b${i}`));
    const s = assignSplit(rows);
    expect(s.find(r => r.id === 'r0')!.split).toBe('fit');
    expect(s.find(r => r.id === 'r9')!.split).toBe('holdout');
  });
  it('handles no rows', () => { expect(assignSplit([])).toEqual([]); });
});

const make = (map: Record<string, string>, seen: string[] = []): FetchFn => async url => {
  seen.push(url);
  const id = /\/([^/]+)\.log$/.exec(url)?.[1] ?? '';
  return id in map ? {ok: true, status: 200, text: async () => map[id]} : {ok: false, status: 404, text: async () => ''};
};
const tmp = () => mkdtempSync(join(tmpdir(), 'replay-'));
const json = (body: unknown) => ({ok: true, status: 200, text: async () => '', json: async () => body});

describe('fetchReplays (injected fetch, no network)', () => {
  it('writes the anonymized log and an index row, and reports a failed id', async () => {
    const dir = tmp();
    const seen: string[] = [];
    const r = await fetchReplays(
      [{id: 'gen9championsvgc2026regmd-1', uploadtime: 1767225600, rating: 1700}, {id: 'gen9championsvgc2026regmd-2'}, {id: 'bad/../id'}],
      dir, make({'gen9championsvgc2026regmd-1': game('Alice Smith', 'bobby')}, seen),
    );
    expect(seen).toEqual(['https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-1.log', 'https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-2.log']);
    expect(r.failed).toEqual([{id: 'gen9championsvgc2026regmd-2', reason: 'HTTP 404'}, {id: 'bad/../id', reason: 'bad id'}]);
    expect(readdirSync(dir).sort()).toEqual(['gen9championsvgc2026regmd-1.log', 'index.json']);
    expect(readFileSync(join(dir, 'gen9championsvgc2026regmd-1.log'), 'utf8')).not.toMatch(/Alice|bobby/);
    const idx = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as {rows: IndexRow[]};
    expect(idx.rows).toEqual([{
      id: 'gen9championsvgc2026regmd-1', format: '[Gen 9 Champions] VGC 2026 Reg M-D', date: '2026-01-01', rating: 1700,
      url: 'https://replay.pokemonshowdown.com/gen9championsvgc2026regmd-1.log', playerKeys: [playerKey('Alice Smith'), playerKey('bobby')],
      split: 'fit', showteam: true,
    }]);
  });
  it('a throwing fetch is a failed id, not a throw', async () => {
    const r = await fetchReplays([{id: 'x-1'}], tmp(), async () => { throw new Error('offline'); });
    expect(r.failed).toEqual([{id: 'x-1', reason: 'offline'}]);
    expect(r.rows).toEqual([]);
  });
  it('drops a log with no showteam or no result', async () => {
    const good = game('a', 'b');
    const dir = tmp();
    const r = await fetchReplays([{id: 'x-1'}, {id: 'x-2'}], dir,
      make({'x-1': good.split('\n').filter(l => !l.startsWith('|showteam')).join('\n'), 'x-2': good.replace('|win|a', '')}));
    expect(r.failed).toEqual([{id: 'x-1', reason: 'no showteam'}, {id: 'x-2', reason: 'the log stops before a result'}]);
    expect(readdirSync(dir)).toEqual(['index.json']);
  });
  it('caps a player before fetching when the search row names the players, and after when it does not', async () => {
    const map = {'x-1': game('Ann', 'b'), 'x-2': game('Ann', 'c'), 'x-3': game('Ann', 'd')};
    const seen: string[] = [];
    const named = await fetchReplays([{id: 'x-1', players: ['Ann', 'b']}, {id: 'x-2', players: ['ann', 'c']}, {id: 'x-3', players: ['Ann', 'd']}], tmp(), make(map, seen), {perPlayer: 2});
    expect([named.rows.length, named.capped, seen.length]).toEqual([2, 1, 2]);
    const bare = await fetchReplays([{id: 'x-1'}, {id: 'x-2'}, {id: 'x-3'}], tmp(), make(map), {perPlayer: 2});
    expect([bare.rows.length, bare.capped]).toEqual([2, 1]);
  });
  it('stops at count, and a dropped log does not use the count', async () => {
    const seen: string[] = [];
    const r = await fetchReplays([{id: 'x-0'}, {id: 'x-1'}, {id: 'x-2'}], tmp(), make({'x-1': game('a', 'b'), 'x-2': game('c', 'd')}, seen), {count: 1});
    expect(r.rows.map(x => x.id)).toEqual(['x-1']);
    expect(seen).toHaveLength(2);
  });
  it('counts what the written logs contain', async () => {
    const extra = ['|-weather|SunnyDay', '|-fieldstart|move: Trick Room', '|-sidestart|p1: a|move: Tailwind'];
    const r = await fetchReplays([{id: 'x-1'}], tmp(), make({'x-1': game('a', 'b', extra)}));
    expect(r.coverage).toEqual({mega: 0, trickRoom: 1, tailwind: 1, weather: 1, winners: {p1: 1, p2: 0, tie: 0}});
  });
});

describe('searchReplays', () => {
  const rows = (from: number, n: number) => Array.from({length: n}, (_, i) => ({id: `r-${from + i}`, uploadtime: 10000 - from - i, rating: 1500}));
  it('pages with before= from row 50, drops the shared row and stops on a short page', async () => {
    const seen: string[] = [];
    const r = await searchReplays('gen9 vgc', async url => { seen.push(url); return json(seen.length === 1 ? rows(0, 51) : rows(50, 3)); });
    expect(seen).toEqual([
      'https://replay.pokemonshowdown.com/search.json?format=gen9%20vgc',
      'https://replay.pokemonshowdown.com/search.json?format=gen9%20vgc&before=9951',
    ]);
    expect(r.rows).toHaveLength(53);
    expect(new Set(r.rows.map(x => x.id)).size).toBe(53);
  });
  it('stops at maxPages', async () => {
    let n = 0;
    await searchReplays('f', async () => json(rows(50 * n++, 51)), 3);
    expect(n).toBe(3);
  });
  it('reports a failed page and keeps the rows before it', async () => {
    let n = 0;
    const r = await searchReplays('f', async () => (n++ ? {ok: false, status: 500, text: async () => ''} : json(rows(0, 51))));
    expect([r.rows.length, r.error]).toEqual([51, 'HTTP 500']);
    expect((await searchReplays('f', async () => json({}))).error).toBe('not a list');
  });
  it('reads rows and drops rows with no id', async () => {
    const r = await searchReplays('f', async () => json([{id: 'a-1', format: 'f', uploadtime: 5, rating: 1650, players: ['x', 'y']}, {nope: 1}, null]));
    expect(r.rows).toEqual([{id: 'a-1', format: 'f', uploadtime: 5, rating: 1650, players: ['x', 'y']}]);
  });
  it('ranks rated rows only, highest first', () => {
    const list: SearchRow[] = [{id: 'a', rating: 1500}, {id: 'b', rating: null}, {id: 'c', rating: 1800}, {id: 'd'}];
    expect(rankRows(list).map(x => x.id)).toEqual(['c', 'a']);
  });
});

describe('the command', () => {
  it('reads arguments and refuses bad ones', () => {
    expect(parseFetchArgs([])).toEqual({format: 'gen9championsvgc2026regmdbo3', count: 40, out: 'fixtures/replays', maxPages: 10, ids: []});
    expect(parseFetchArgs(['--count', '5', 'x-1'])).toMatchObject({count: 5, ids: ['x-1']});
    for (const bad of [['--count', '0'], ['--count'], ['--nope', '1']]) expect(typeof parseFetchArgs(bad)).toBe('string');
  });
  it('searches, writes and prints a summary without player names', async () => {
    const out: string[] = [];
    const logs = make({'x-1': game('Ann', 'Bo')});
    const code = await runFetch(['--out', tmp()], async url => (url.includes('search.json') ? json([{id: 'x-1', rating: 1600, players: ['Ann', 'Bo']}]) : logs(url)), l => out.push(l));
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('written: 1 logs');
    expect(out.join('\n')).not.toMatch(/Ann|Bo\b/);
  });
  it('waits between requests and runs one at a time', async () => {
    const order: string[] = [];
    const f = throttle(async url => { order.push(url); return json([]); }, 500, async ms => { order.push(`wait ${ms}`); });
    await Promise.all([f('a'), f('b'), f('c')]);
    expect(order).toEqual(['a', 'wait 500', 'b', 'wait 500', 'c']);
  });
});

describe('validId', () => {
  it('accepts a plain id and refuses a path', () => {
    expect(validId('gen9championsvgc2026regmd-2345')).toBe(true);
    for (const bad of ['', '../x', 'a/b', 'a b', 'a.log', 'x'.repeat(90)]) expect(validId(bad)).toBe(false);
  });
});
