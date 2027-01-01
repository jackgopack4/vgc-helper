import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseReplay} from '../../replay/parse';
import {evaluateSide} from '../eval-replays';
import {revealedBring} from '../replay-common';
import {createSession, parseArgs, type CliOptions, type SessionConfig} from '../index';

const root = resolve(__dirname, '../../..');
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};
const IDS = ['gen9championsvgc2026regmdbo3-2736801094', 'gen9championsvgc2026regmdbo3-2736802994'];
const SIDES = ['p1', 'p2'] as const;
const logText = (id: string) => readFileSync(resolve(root, `fixtures/replays/${id}.log`), 'utf8');
const parsed = (text: string) => parseReplay(text, {id: 'x'});

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'replay-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const open = (cfg: Partial<SessionConfig> = {}, json = false) => createSession({...OPTS, json}, {dataDir: dir, battle: 'b1', ...cfg});
const file = (name = 'b1') => readFileSync(join(dir, 'battles', `${name}.json`), 'utf8');
const clean = (l: string) => l.replace(/\d+ ms/g, 'N ms');

describe('replay flags', () => {
  it('need a side and a battle name', () => {
    expect(parseArgs(['--battle', 'a', '--replay', 'x', '--side', 'p2']).replay).toEqual({ref: 'x', side: 'p2'});
    for (const bad of [['--replay', 'x'], ['--battle', 'a', '--replay', 'x'], ['--replay', 'x', '--side', 'p1'], ['--side', 'p1']]) {
      expect(parseArgs(bad).error, bad.join(' ')).toBeDefined();
    }
  });
});

describe('a replay battle', () => {
  it.each(IDS.flatMap(id => SIDES.map(side => [id, side] as const)))('%s %s ranks every turn as the evaluation does', (id, side) => {
    const expected = evaluateSide(parsed(logText(id)), side);
    open({replay: {ref: id, side}});
    for (const t of expected.turns) {
      const s = open({}, true);
      const [line] = s.handle('next');
      const next = (JSON.parse(line) as {next?: {turn: number; rank?: number; unmatched?: string}}).next!;
      expect([next.turn, next.rank, next.unmatched], `turn ${t.turn}`).toEqual([t.turn, t.rank, t.unmatched]);
    }
    const end = open();
    expect(end.handle('next')).toEqual(['! the replay has no more turns']);
  }, 120_000);

  // The log cut after turn k holds no later move, species or winner, so equal output shows that none of them was used.
  it.each(IDS.flatMap(id => SIDES.map(side => [id, side] as const)))('%s %s says nothing about later turns', (id, side) => {
    const text = logText(id);
    const full = parsed(text);
    const last = Math.max(...full.turns.map(t => t.n));
    const cut = (k: number) => text.slice(0, text.indexOf(`\n|turn|${k + 1}\n`) + 1);
    const bring = JSON.stringify(revealedBring(full, side));
    // The player's own four are loaded at the start, so the cut log must already show them.
    let k = 1;
    while (JSON.stringify(revealedBring(parsed(cut(k)), side)) !== bring) k++;
    expect(k).toBeLessThan(last);
    const path = join(dir, 'cut.log');
    writeFileSync(path, cut(k));

    const run = (battle: string, ref: string) => {
      const out = createSession(OPTS, {dataDir: dir, battle, replay: {ref, side}}).handle('state');
      for (let n = 1; n < k; n++) out.push(...createSession(OPTS, {dataDir: dir, battle}).handle('next'));
      return out.map(clean);
    };
    const fromFull = run('full', id);
    expect(fromFull).toEqual(run('part', path));
    expect(fromFull.join('\n')).not.toMatch(/you won|you lost|replay is over/);
    const saved = JSON.parse(file('full')) as {team: unknown; replay: unknown; entries: unknown[]};
    expect(saved.team).toBeNull();
    expect(saved.replay).toEqual({ref: id, side});
    expect(saved.entries).toEqual(Array.from({length: k - 1}, (_, i) => ({text: 'next', events: [], replayTurn: i + 1})));
  }, 120_000);

  it('goto moves forward, undo goes back, and the result shows only at the end', () => {
    const [id] = IDS;
    const s = open({replay: {ref: id, side: 'p2'}});
    expect(s.handle('goto 4').join('\n')).not.toMatch(/you won|you lost/);
    expect(s.state!.turn).toBe(4);
    expect(s.handle('goto 2')[0]).toContain('moves forward only');
    const again = open();
    expect(again.state).toEqual(s.state);
    expect(again.handle('undo')).toContain('now at turn 3');
    expect(again.handle('goto 99').at(-1)).toBe('the replay is over: you won');
  });

  it('typed lines make a what-if: next and goto are refused until they are undone, also in a copy', () => {
    const [id] = IDS;
    open({replay: {ref: id, side: 'p1'}});
    const s = open();
    s.handle('end turn');
    expect(s.failed).toBe(false);
    for (const line of ['next', 'goto 5']) {
      expect(open().handle(line)[0]).toContain('--from b1');
    }
    open().handle('undo');
    const after = open();
    after.handle('next');
    expect(after.failed).toBe(false);
    expect(after.handle('drop 1')[0]).toContain('cannot be changed');
    expect(after.handle(`team ${readFileSync(resolve(root, 'fixtures/pastes/valid-regmd.txt'), 'utf8')}`).join('\n')).toContain('its own team');
  });

  it('refuses an unknown replay, a used battle name and next without a replay', () => {
    expect(() => open({replay: {ref: 'nope', side: 'p1'}})).toThrow('no replay "nope"');
    open({replay: {ref: IDS[0], side: 'p1'}});
    expect(() => open({replay: {ref: IDS[1], side: 'p1'}})).toThrow('already there');
    expect(createSession(OPTS).handle('next')[0]).toContain('for a replay');
  });
});
