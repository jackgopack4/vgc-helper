import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parsePaste, type BattleState} from '../../../packages/vgc-core/src';
import {createFeeder, createSession, parseArgs, runCli, type CliOptions, type SessionConfig} from '../index';
import {formatTeam} from '../store';

const root = resolve(__dirname, '../../..');
const paste = readFileSync(resolve(root, 'fixtures/pastes/valid-regmd.txt'), 'utf8');
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};
const SETUP = ['opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit', 'brought Whimsicott, Kingambit, Sneasler, Basculegion', 'lead Whimsicott, Kingambit', 'opp lead Garchomp, Incineroar'];

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'battles-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const open = (cfg: Partial<SessionConfig> = {}, opts = OPTS) => createSession(opts, {dataDir: dir, battle: 'b1', ...cfg});
const file = (name = 'b1') => join(dir, 'battles', `${name}.json`);
/** One process for each line. */
const once = (line: string, cfg: Partial<SessionConfig> = {}) => {
  const s = open(cfg);
  const out = s.handle(line);
  return {out, s};
};
const start = (): void => { once(`team ${paste}`); for (const l of SETUP) expect(once(l).s.failed, l).toBe(false); };
const plainState = (s: BattleState | undefined) => JSON.parse(JSON.stringify(s, (k, v) => (k === 'prev' ? undefined : v)));
const noMs = (l: string) => l.replace(/\d+ ms/g, 'N ms');

describe('a saved battle', () => {
  it('the walkthrough gives the same state and advice from one process and from one process per command', () => {
    const script = readFileSync(resolve(root, 'fixtures/cli/walkthrough.txt'), 'utf8').trimEnd().split('\n').slice(0, -1);
    const one = createSession(OPTS);
    const oneFeed = createFeeder(one);
    const all = script.flatMap(oneFeed).map(noMs);

    const many: string[] = [];
    let buf: string[] = [];
    for (const line of script) {
      // A paste is one command over several lines.
      if (buf.length || line === 'team') { buf.push(line); if (line !== '/end') continue; }
      const feed = createFeeder(open());
      for (const l of buf.length ? buf : [line]) many.push(...feed(l).map(noMs));
      buf = [];
    }
    expect(many).toEqual(all);
    expect(plainState(open().state)).toEqual(plainState(one.state));
  }, 30_000);

  it('keeps one entry per line, and log, undo, fix and drop work across processes', () => {
    start();
    once('Whimsicott used Tailwind; Garchomp used Dragon Claw on my Kingambit');
    once('my Kingambit hp 60');
    once('end turn');
    const log = once('log').out;
    expect(log).toHaveLength(7);
    expect(log[4]).toMatch(/^ {2}5 {2}turn 1 {2}Whimsicott used Tailwind; /);

    expect(once('fix 6 my Kingambit hp 30').out.at(-1)).toBe('fixed entry 6');
    let s = open().state!;
    expect(s.sides.me.team[2].hpPct).toBe(30);
    expect(s.turn).toBe(2);
    expect(s.field.sides.me.tailwind?.turnsLeft).toBe(3);

    expect(once('drop 6').out).toEqual(['dropped entry 6']);
    s = open().state!;
    expect(s.sides.me.team[2].hpPct).toBe(100);

    expect(once('undo 2').out.at(-1)).toBe('undone 2 entries');
    s = open().state!;
    expect(s.turn).toBe(1);
    expect(s.field.sides.me.tailwind).toBeUndefined();
    expect(once('undo').out).toEqual(['undone']);
    expect(once('log').out).toHaveLength(3);
    expect(once('undo 9').s.failed).toBe(true);
  });

  it('fix reads the later entries again, so their effects follow the new line', () => {
    start();
    once('Whimsicott used Protect');
    once('end turn');
    once('Whimsicott used Tailwind');
    once('fix 5 Whimsicott used Tailwind');
    const s = open().state!;
    // Turn 1 put it up, so the turn 2 use adds nothing, and one turn has passed.
    expect(s.field.sides.me.tailwind?.turnsLeft).toBe(3);
  });

  it('fix or drop that breaks a later entry changes nothing and names it', () => {
    start();
    once('switch Sneasler in for Whimsicott');
    once('Sneasler used Protect');
    const before = readFileSync(file(), 'utf8');
    const {out, s} = once('drop 5');
    expect(s.failed).toBe(true);
    expect(out.join('\n')).toMatch(/entry 6 \("Sneasler used Protect"\) would no longer apply: nothing changed/);
    expect(readFileSync(file(), 'utf8')).toBe(before);
    expect(once('fix 5 Kingambit used Nothing Real').s.failed).toBe(true);
    expect(once('fix 9 end turn').out[0]).toMatch(/there is no entry 9/);
    expect(once('fix 5 advise').s.failed).toBe(true);
    expect(readFileSync(file(), 'utf8')).toBe(before);
  });

  it('a line applies whole or not at all', () => {
    start();
    const before = readFileSync(file(), 'utf8');
    for (const line of [
      'Whimsicott used Tailwind; Garchomp hp 500', 'Whimsicott used Tailwind; dance', 'Garchomp hp 50; Sneasler used Protect',
      'switch Dragonite in for Garchomp; switch Charizard in', 'Whimsicott used Tailwind; undo', 'lead Sneasler, Basculegion',
    ]) {
      const {out, s} = once(line);
      expect(s.failed, line).toBe(true);
      expect(out.some(l => l.startsWith('> ') || l.startsWith('advice')), line).toBe(line.includes(';') ? false : out.some(l => l.startsWith('> ')));
      expect(readFileSync(file(), 'utf8'), line).toBe(before);
    }
  });

  it('a batch stops at a rejected line, says what ran, exits 1 and ends with the board', async () => {
    const out: string[] = [];
    async function* lines(text: string) { yield* text.split('\n'); }
    const run = (argv: string[], text: string) => runCli(argv, {lines: lines(text), print: l => out.push(l), tty: false, dataDir: dir});
    const code = await run(['--battle', 'b1'], ['team', paste, '/end', ...SETUP, '', 'Garchomp hp 70', 'dance', 'Whimsicott hp 10', 'end turn'].join('\n'));
    expect(code).toBe(1);
    const text = out.join('\n');
    expect(text).toContain('! stopped: line 7 was rejected. Applied: 6 lines. Not run: "Whimsicott hp 10", "end turn"');
    expect(open().state!.turn).toBe(1);
    expect(open().state!.sides.me.team[0].hpPct).toBe(100);
    const board = out.slice(out.findIndex(l => l.startsWith('turn 1')));
    expect(board.length).toBeLessThanOrEqual(8);
    expect(board.join('\n')).toContain('[0] Garchomp 70%');

    out.length = 0;
    expect(await run(['--battle', 'b1'], 'state\nlog')).toBe(0);
    expect(out.filter(l => l.startsWith('turn 1'))).toHaveLength(1); // nothing changed: no board after the `state` output
    // Without --battle a rejected line does not stop the run.
    out.length = 0;
    expect(await run([], 'dance\nhelp')).toBe(0);
    expect(out.join('\n')).toContain('end turn');
  });

  it('a paste that is not closed is reported', async () => {
    const out: string[] = [];
    async function* lines() { yield 'team'; yield* paste.trimEnd().split('\n'); yield 'opp Garchomp'; }
    expect(await runCli(['--battle', 'b1'], {lines: lines(), print: l => out.push(l), tty: false, dataDir: dir})).toBe(1);
    expect(out).toEqual(['! the pasted team was not closed with a line "/end": nothing after "team" was run']);
    expect(existsSync(file())).toBe(false);
  });

  it('the board stays within 8 lines with everything on it', () => {
    start();
    for (const l of [
      'tailwind me; tailwind opp; reflect me; light screen opp; aurora veil opp; spikes me 3; toxic spikes me 2; stealth rock opp; sticky web me',
      'weather sand; terrain grassy; trickroom on; gravity on; magic room on; wonder room on',
      'Garchomp burned; Garchomp atk +2; Garchomp taunted; Incineroar confused; Whimsicott seeded; my Kingambit substitute',
    ]) expect(once(l).s.failed, l).toBe(false);
    once('switch Dragonite in for Incineroar');
    once('switch Sneasler in for Kingambit');
    const b = open().board();
    expect(b.length).toBeLessThanOrEqual(8);
    const state = once('state').out.join('\n');
    for (const bit of ['spikes 3', 'light screen', 'gravity (5)', 'atk +2', 'taunted', 'item Focus Sash', 'ability Prankster', 'slot 0']) expect(state).toContain(bit);
  });

  it('a flag that differs from the saved option applies to that run only', () => {
    start();
    const device: CliOptions = {...OPTS, profile: 'device'};
    const s = createSession(device, {dataDir: dir, battle: 'b1', given: new Set(['profile'])});
    expect(s.notices).toEqual(['note: --profile device applies to this run only (saved: cli)']);
    expect(s.handle('advise').join('\n')).toContain('(device profile');
    s.handle('Garchomp hp 90');
    expect(JSON.parse(readFileSync(file(), 'utf8')).options).toEqual({profile: 'cli'});
    // A flag that was not typed does not override the saved option.
    createSession(device, {dataDir: dir, battle: 'b2', given: new Set(['profile'])}).handle(`team ${paste}`);
    expect(createSession(OPTS, {dataDir: dir, battle: 'b2'}).handle('state')[0]).toBe('turn 1');
    expect(JSON.parse(readFileSync(file('b2'), 'utf8')).options).toEqual({profile: 'device'});
    expect(parseArgs(['--hp-rounding', 'floor', '--battle', 'x']).opts.hpRounding).toBe('floor');
    expect(parseArgs(['--battle', '../x']).error).toMatch(/letters/);
    expect(parseArgs(['--from', 'x']).error).toMatch(/--battle/);
  });

  it('--from copies, --list shows, and neither writes over a battle', async () => {
    start();
    const out: string[] = [];
    async function* none() { /* no input */ }
    const run = (...argv: string[]) => runCli(argv, {lines: none(), print: l => out.push(l), tty: false, dataDir: dir});
    expect(await run('--battle', 'b2', '--from', 'b1')).toBe(0);
    expect(readFileSync(file('b2'), 'utf8')).toBe(readFileSync(file(), 'utf8'));
    expect(await run('--battle', 'b2', '--from', 'b1')).toBe(1);
    expect(await run('--battle', 'b3', '--from', 'nothing')).toBe(1);
    out.length = 0;
    await run('--list');
    expect(out).toHaveLength(2);
    expect(out[0]).toMatch(/^b1 {2}turn 1, 4 entries/);
    expect(existsSync(file('b3'))).toBe(false);
  });

  it('a damaged or newer file gives a clear error and is not written over', async () => {
    mkdirSync(join(dir, 'battles'), {recursive: true});
    const good = {version: 1, options: {profile: 'cli'}, team: null, entries: []};
    const bad: [string, RegExp][] = [
      ['{"version": 1, ', /damaged/], ['[]', /damaged/], [JSON.stringify({...good, version: 2}), /newer version/],
      [JSON.stringify({...good, entries: [{text: 'x', events: [{type: 'Nope'}]}]}), /entry is damaged/],
    ];
    for (const [text, why] of bad) {
      writeFileSync(file(), text);
      expect(() => open()).toThrow(why);
      const out: string[] = [];
      async function* lines() { yield `team ${paste}`; }
      expect(await runCli(['--battle', 'b1'], {lines: lines(), print: l => out.push(l), tty: false, dataDir: dir})).toBe(1);
      expect(out[0]).toMatch(why);
      expect(readFileSync(file(), 'utf8')).toBe(text);
    }
  });

  it('a team is not replaced in a battle that has entries', () => {
    start();
    const {out, s} = once(`team ${paste}`);
    expect(s.failed).toBe(true);
    expect(out.join('\n')).toMatch(/needs a new battle name/);
    expect(s.state!.sides.opp.team).toHaveLength(6);
  });

  it('team save and team <name> keep the same sets, and another team is not written over', () => {
    once(`team ${paste}`);
    expect(once('team save mine').out).toEqual(['team saved as "mine"']);
    const sets = parsePaste(paste).sets;
    expect(parsePaste(readFileSync(join(dir, 'teams/mine.txt'), 'utf8')).sets).toEqual(sets);
    expect(parsePaste(formatTeam(sets)).sets).toEqual(sets);
    const s = createSession(OPTS, {dataDir: dir});
    expect(s.handle('team mine').at(-1)).toMatch(/team loaded \(6/);
    expect(s.handle('team nobody')[0]).toMatch(/no saved team/);
    const other = createSession(OPTS, {dataDir: dir});
    other.handle(`team ${formatTeam(sets.slice(0, 5))}`);
    expect(other.handle('team save mine')[0]).toMatch(/another team/);
    expect(readdirSync(join(dir, 'teams'))).toEqual(['mine.txt']);
  });

  it('git ignores the folders for battles and teams', () => {
    const ignored = (p: string) => execFileSync('git', ['check-ignore', p], {cwd: root}).toString().trim();
    expect(ignored('tools/cli/battles/x.json')).toBe('tools/cli/battles/x.json');
    expect(ignored('tools/cli/teams/x.txt')).toBe('tools/cli/teams/x.txt');
  });
});
