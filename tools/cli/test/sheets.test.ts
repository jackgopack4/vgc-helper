/** Replays with the opponent's sheet hidden, as on the in-game ladder. */
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseReplay, type SheetMode} from '../../replay/parse';
import {hunt, summary} from '../bughunt';
import {parseEvalArgs, runEval} from '../eval-replays';
import {createSession, parseArgs, runCli, type CliOptions, type SessionConfig} from '../index';

const root = resolve(__dirname, '../../..');
const FIXTURES = join(root, 'fixtures/replays');
const ID = 'gen9championsvgc2026regmdbo3-2736801094';
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};
const logs = readdirSync(FIXTURES).filter(f => f.endsWith('.log')).map(f => readFileSync(join(FIXTURES, f), 'utf8'));

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'vgc-sheets-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const open = (cfg: Partial<SessionConfig> = {}) => createSession(OPTS, {dataDir: dir, battle: 'b1', ...cfg});
const closed = () => open({replay: {ref: ID, side: 'p1', sheets: 'closed'}});

describe('parsing with closed sheets', () => {
  const events = (log: string, sheets?: SheetMode) => parseReplay(log, {id: 'x', ...(sheets ? {sheets} : {})}).turns.map(t => t.events);

  it('only leaves out the opponent sheet, in every fixture', () => {
    for (const log of logs) {
      const opened = events(log, 'open');
      expect(events(log)).toEqual(opened);
      const without = opened.map(e => ({
        p1View: e.p1View.filter(x => x.type !== 'OpponentSheetSeen'), p2View: e.p2View.filter(x => x.type !== 'OpponentSheetSeen'),
      }));
      expect(events(log, 'closed')).toEqual(without);
      expect(without).not.toEqual(opened);
    }
  });
});

describe('a closed replay battle', () => {
  it('knows the opposing species from team preview and nothing from their sheet, also when opened again', () => {
    for (const s of [closed(), open()]) {
      expect(s.notices).toContain('opponent sheets: closed');
      const opp = s.state!.sides.opp.team;
      expect(opp).toHaveLength(6);
      expect(opp.every(m => m.sheet === undefined && m.set === undefined)).toBe(true);
      expect(s.state!.sides.me.team.every(m => m.set !== undefined)).toBe(true);
    }
  });

  it('shows as not revealed what has not been shown', () => {
    const s = closed();
    const theirs = () => { const out = s.handle('teams').join('\n'); return out.slice(out.indexOf('opp team:')).split('\n').slice(1); };
    expect(theirs()).toHaveLength(6);
    expect(theirs().every(l => l.includes('item not revealed') && l.includes('moves not revealed'))).toBe(true);
    s.handle('next');
    expect(theirs().some(l => l.includes('(others not revealed)'))).toBe(true);
  });

  it('stays open without the flag, and says so', () => {
    const s = open({replay: {ref: ID, side: 'p1'}});
    expect(s.notices).toContain('opponent sheets: open');
    expect(s.state!.sides.opp.team.every(m => m.sheet !== undefined)).toBe(true);
  });
});

describe('--sheets', () => {
  const args = ['--battle', 'a', '--replay', 'x', '--side', 'p1'];

  it('goes with --replay, and is open or closed', () => {
    expect(parseArgs([...args, '--sheets', 'closed']).replay).toEqual({ref: 'x', side: 'p1', sheets: 'closed'});
    expect(parseArgs([...args, '--sheets', 'open']).replay).toEqual({ref: 'x', side: 'p1'});
    expect(parseArgs([...args, '--sheets', 'half']).error).toMatch(/open or closed/);
    expect(parseArgs(['--battle', 'a', '--sheets', 'closed']).error).toMatch(/--replay/);
    expect(parseEvalArgs(['--run-id', 'r', '--sheets', 'closed'])).toMatchObject({sheets: 'closed'});
    expect(parseEvalArgs(['--run-id', 'r', '--sheets', 'half'])).toMatch(/open or closed/);
  });

  it('is named by the CLI', async () => {
    const out: string[] = [];
    async function* none(): AsyncIterable<string> {}
    const argv = ['--battle', 'b1', '--replay', ID, '--side', 'p1', '--sheets', 'closed'];
    expect(await runCli(argv, {lines: none(), print: l => out.push(l), tty: false, dataDir: dir})).toBe(0);
    expect(out).toContain('opponent sheets: closed');
  });

  it('is named by the evaluation', () => {
    const out: string[] = [];
    const argv = ['--run-id', 't', '--dir', FIXTURES, '--out', dir, '--limit', '1', '--sensitivity', '0', '--no-cache', '--sheets', 'closed'];
    expect(runEval(argv, l => out.push(l), () => 0)).toBe(0);
    expect(out.join('\n')).toContain('Opponent sheets: closed');
    expect(JSON.parse(readFileSync(join(dir, 'eval-t.json'), 'utf8')).sheets).toBe('closed');
  });

  it('is taken and named by the bug hunt', () => {
    const r = hunt(join(FIXTURES, `${ID}.log`), 'p1', dir, 'closed');
    expect(r.turns).toBeGreaterThan(0);
    expect(r.findings.filter(f => f.code === 'crash')).toEqual([]);
    expect(open({battle: `${ID}-p1`}).notices).toContain('opponent sheets: closed');
    expect(summary(r.findings, 1, r.turns, 'closed')).toContain('Opponent sheets: closed.');
  });
});
