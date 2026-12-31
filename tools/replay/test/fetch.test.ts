import {describe, it, expect} from 'vitest';
import {mkdtempSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {anonymize, assignSplit, fetchReplays, playerKey, searchReplays, validId, type FetchFn, type IndexRow} from '../fetch';

const LOG = [
  '|j|☆alice', '|player|p1|Alice Smith|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D',
  '|c|☆Alice Smith|gg', '|raw|Alice Smith won', '|html|<b>x</b>', '|uhtml|a|b', '|inactive|bobby has 30 seconds left', '|l|☆bobby',
  '|showteam|p1|abc', '|switch|p1a: Zard|Charizard, L50, M|100/100', '|-message|bobby forfeited.', '|win|Alice Smith',
].join('\n');

const row = (id: string, k1: string, k2: string): Omit<IndexRow, 'split'> => ({id, format: 'f', url: id, playerKeys: [k1, k2], showteam: true});

describe('anonymize', () => {
  it('replaces the names and drops chat and lobby lines', () => {
    const a = anonymize(LOG);
    expect(a.log).not.toMatch(/Alice|bobby/i);
    expect(a.log).toContain('|player|p1|p1|1|1500');
    expect(a.log).toContain('|player|p2|p2|2|1480');
    expect(a.log).toContain('|win|p1');
    expect(a.log).toContain('|-message|p2 forfeited.');
    for (const k of ['c', 'j', 'l', 'raw', 'html', 'uhtml', 'inactive']) expect(a.log).not.toContain(`|${k}|`);
    expect(a.log).toContain('|switch|p1a: Zard|Charizard, L50, M|100/100');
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

describe('fetchReplays (injected fetch, no network)', () => {
  const make = (map: Record<string, string>, seen: string[]): FetchFn => async url => {
    seen.push(url);
    const id = /\/([^/]+)\.log$/.exec(url)?.[1] ?? '';
    return id in map ? {ok: true, status: 200, text: async () => map[id]} : {ok: false, status: 404, text: async () => ''};
  };
  it('writes the anonymized log and an index row, and reports a failed id', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'replay-'));
    const seen: string[] = [];
    const r = await fetchReplays(
      [{id: 'gen9championsvgc2026regmd-1', uploadtime: 1767225600, rating: 1700}, {id: 'gen9championsvgc2026regmd-2'}, {id: 'bad/../id'}],
      dir, make({'gen9championsvgc2026regmd-1': LOG}, seen),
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
    const dir = mkdtempSync(join(tmpdir(), 'replay-'));
    const r = await fetchReplays([{id: 'x-1'}], dir, async () => { throw new Error('offline'); });
    expect(r.failed).toEqual([{id: 'x-1', reason: 'offline'}]);
    expect(r.rows).toEqual([]);
  });
});

describe('searchReplays and validId', () => {
  it('reads search rows and drops rows with no id', async () => {
    const seen: string[] = [];
    const f: FetchFn = async url => {
      seen.push(url);
      return {ok: true, status: 200, text: async () => '', json: async () => [{id: 'a-1', format: 'f', uploadtime: 5, rating: 1650}, {nope: 1}, {id: 'a-2'}]};
    };
    expect(await searchReplays('gen9 vgc', f)).toEqual([
      {id: 'a-1', format: 'f', uploadtime: 5, rating: 1650}, {id: 'a-2', format: undefined, uploadtime: undefined, rating: null},
    ]);
    expect(seen).toEqual(['https://replay.pokemonshowdown.com/search.json?format=gen9%20vgc&page=1']);
    expect(await searchReplays('x', async () => ({ok: false, status: 500, text: async () => ''}))).toEqual([]);
    expect(await searchReplays('x', async () => ({ok: true, status: 200, text: async () => '', json: async () => ({})}))).toEqual([]);
  });
  it('accepts a plain id and refuses a path', () => {
    expect(validId('gen9championsvgc2026regmd-2345')).toBe(true);
    for (const bad of ['', '../x', 'a/b', 'a b', 'a.log', 'x'.repeat(90)]) expect(validId(bad)).toBe(false);
  });
});
