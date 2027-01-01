import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createFeeder, createSession, type CliOptions, type SessionConfig} from '../index';

const root = resolve(__dirname, '../../..');
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};
const ID = 'gen9championsvgc2026regmdbo3-2736801094';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'report-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });
const open = (cfg: Partial<SessionConfig> = {}) => createSession(OPTS, {dataDir: dir, battle: 'b1', ...cfg});
const walkthrough = (): void => {
  const feed = createFeeder(open());
  for (const l of readFileSync(resolve(root, 'fixtures/cli/walkthrough.txt'), 'utf8').trimEnd().split('\n').slice(0, -1)) feed(l);
};

describe('flags, notes and the report', () => {
  it('keeps a flag with its turn, board and top three, and a note alone, through undo', () => {
    walkthrough();
    const top = open().handle('advise').filter(l => /^ {2}\d\. /.test(l)).map(l => l.slice(2));
    expect(open().handle('flag why not Protect both')).toEqual(['flagged (turn 6)']);
    expect(open().handle('note A Note, kept as typed; with a semicolon')).toEqual(['noted (turn 6)']);
    open().handle('undo');
    const report = open().handle('report');
    const at = report.indexOf('### Flag, turn 6: why not Protect both');
    expect(at).toBeGreaterThan(0);
    const flag = report.slice(at);
    expect(flag).toContain('opp [0] Charizard 100%  [1] (empty)');
    expect(flag.filter(l => /^\d\. /.test(l))).toEqual(top);
    expect(report).toContain('### Note, turn 6: A Note, kept as typed; with a semicolon');
  }, 30_000);

  it('the report ranks what was typed for each turn', () => {
    walkthrough();
    const report = open().handle('report');
    const turn = (n: number) => report.slice(report.indexOf(`### Turn ${n}`), report.indexOf(`### Turn ${n}`) + 7);
    expect(turn(1)).toContain('- played: Whimsicott: Tailwind');
    expect(turn(1)[4]).toMatch(/^- rank \d+ of \d+ in the engine's list/);
    expect(turn(2)).toContain('- played: Whimsicott: Moonblast → Garchomp | Kingambit: Kowtow Cleave → Garchomp');
    expect(turn(4)).toContain('- played: Whimsicott: switch to Sneasler | Kingambit: Sucker Punch → Dragonite');
    // The second Kingambit choice was lost to a faint: only part of the turn was played.
    expect(turn(5)).toContain('- played: Sneasler: Close Combat → Incineroar | Kingambit: no action (fainted before it could act)');
    expect(report).not.toContain('### Turn 6');
  }, 30_000);

  it('flags a turn already played, with the board as it was then', () => {
    open({replay: {ref: ID, side: 'p2'}});
    const first = open().handle('advise').filter(l => /^ {2}\d\. /.test(l)).map(l => l.slice(2));
    const start = open().handle('state');
    open().handle('next');
    open().handle('next');
    expect(open().handle('flag turn 1 odd choice')).toEqual(['flagged (turn 1)']);
    const report = open().handle('report');
    const flag = report.slice(report.indexOf('### Flag, turn 1: odd choice'));
    expect(flag.filter(l => /^\d\. /.test(l))).toEqual(first);
    expect(flag).toContain(start[0]);
    expect(flag.find(l => l.startsWith('turn '))).toContain('turn 1');
    expect(open().handle('flag turn 9 no')[0]).toContain('no actions of turn 9');
  }, 60_000);

  it('on a replay matches what next showed, and gives the result only at the end', () => {
    open({replay: {ref: ID, side: 'p2'}});
    const shown: string[] = [];
    for (let i = 0; i < 3; i++) shown.push(...open().handle('next').filter(l => /^ {2}(rank|not ranked|not in)/.test(l)).map(l => `- ${l.trim()}`));
    const part = open().handle('report');
    expect(part.filter(l => /^- (rank|not ranked|not in)/.test(l))).toEqual(shown);
    expect(part.join('\n')).not.toMatch(/you won|you lost|### Turn 4/);
    open().handle('goto 99');
    expect(open().handle('report').at(-1)).toBe('the replay is over: you won');
  }, 60_000);

  it('a flag needs a battle, a note does not, and a damaged comment is refused', () => {
    expect(open().handle('flag x')[0]).toContain('no battle yet');
    expect(open().handle('note x')).toEqual(['noted (turn 0)']);
    expect(open().handle('note')[0]).toContain('note <comment>');
    const s = createSession(OPTS);
    s.handle('note kept in memory');
    expect(s.handle('report')).toContain('### Note, turn 0: kept in memory');
  });
});
