import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createFeeder, createSession, parseArgs, turnOptions} from '../index';

const paste = readFileSync(resolve(__dirname, '../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const OPP = 'Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit';

describe('parseArgs and turnOptions', () => {
  it('defaults', () => {
    expect(parseArgs([]).opts).toEqual({profile: 'cli', json: false, cold: false});
    expect(turnOptions(parseArgs([]).opts)).toEqual({profile: 'cli'});
  });
  it('--level and --view become config overrides', () => {
    expect(turnOptions(parseArgs(['--level', 'beginner']).opts).config).toEqual({mode: {kind: 'fixed', level: 'beginner'}});
    expect(turnOptions(parseArgs(['--level', 'intermediate']).opts).config).toEqual({mode: {kind: 'fixed', level: 'intermediate'}});
    expect(turnOptions(parseArgs(['--level', 'worst', '--view', 'actual']).opts).config).toEqual({mode: {kind: 'worstCase'}, view: 'actual'});
    expect(turnOptions(parseArgs(['--profile', 'device']).opts).profile).toBe('device');
  });
  it('a bad flag is an error, not a throw', () => {
    for (const a of [['--level', 'expert'], ['--view'], ['--profile', 'x'], ['--nope']]) expect(parseArgs(a).error).toBeTruthy();
  });
});

/** Warning lines, except the paste note that the fixture's Regidrago has no EVs line. */
const problems = (log: string[]): string[] => log.filter(l => l.startsWith('! ') && !/has no EVs line/.test(l));

describe('CLI session (scripted)', () => {
  const run = (opts: Parameters<typeof createSession>[0] = {profile: 'cli', json: false, cold: true}) => {
    const s = createSession(opts);
    const log: string[] = [];
    const send = (l: string): string[] => { const o = s.handle(l); log.push(...o); return o; };
    return {s, send, log};
  };

  it('plays a battle: paste, opponent six, bring-4, 5 turns, one undo, advice every turn', () => {
    const {s, send, log} = run();
    send(`team ${paste}`);
    send(`opp ${OPP}`);
    const pv = send('preview');
    expect(pv.join('\n')).toMatch(/bring-4 \(top \d/);
    expect(pv.join('\n')).toMatch(/1\. bring .*\| lead .*\| back /);
    send('brought Whimsicott, Kingambit, Sneasler, Basculegion');
    send('lead Whimsicott, Kingambit');
    send('switch Garchomp in');
    send('switch Incineroar in');

    const times: number[] = [];
    const advise = (): string => {
      const o = send('advise').join('\n');
      expect(o).toMatch(/advice for turn \d+ \(cli profile, cold\): \d+ ms, \d+ calcs/);
      expect(o).toMatch(/1\. .*EV [+-]/);
      times.push(Number(/: (\d+) ms/.exec(o)![1]));
      return o;
    };
    advise();
    const hp: [string, string][] = [['95', '90'], ['80', '75'], ['70', '60'], ['50', '45'], ['30', '30']];
    for (let t = 0; t < 5; t++) {
      send('Garchomp used Dragon Claw on Whimsicott');
      send('Whimsicott used Moonblast on Garchomp');
      send(`Garchomp hp ${hp[t][0]}`);
      send(`Whimsicott hp ${hp[t][1]}`);
      const end = send('end turn');
      expect(end.join('\n')).toMatch(/opponent level: beginner \d\.\d+ · intermediate \d\.\d+ · advanced n\/a \(\d+ turns observed/);
      if (t === 2) {
        // one undo: back to the state before "end turn"
        const before = s.state!.turn;
        expect(send('undo')).toEqual(['undone']);
        expect(s.state!.turn).toBe(before - 1);
        send('end turn');
        expect(s.state!.turn).toBe(before);
      }
      advise();
    }
    expect(times).toHaveLength(6);
    console.log(`[timing] cli profile, cold, scripted session: advise ms = ${times.join(', ')} (max ${Math.max(...times)}); this is machine-specific, not asserted`);
    expect(s.state!.turn).toBe(6);
    expect(s.state!.levels?.history.length).toBe(5);
    expect(problems(log)).toEqual([]);
  });

  it('state, and the errors that a new user hits', () => {
    const {send} = run();
    expect(send('advise')[0]).toMatch(/^! no battle yet/);
    expect(send('Garchomp hp 50%').join('\n')).toMatch(/set up the teams first/);
    expect(send('undo')[0]).toMatch(/nothing to undo/);
    send(`team ${paste}`);
    expect(send('preview')[0]).toMatch(/no opponent team yet/);
    send(`opp ${OPP}`);
    expect(send('advise')[0]).toMatch(/nobody is on the field/);
    expect(send('state').join('\n')).toMatch(/^turn 1\nme: Whimsicott/);
    expect(send('dance')[0]).toMatch(/^! did not understand/);
  });

  it('a reducer error is shown and does not change the state', () => {
    const {s, send} = run();
    send(`team ${paste}`);
    send(`opp ${OPP}`);
    send('brought Whimsicott, Kingambit, Sneasler, Basculegion');
    const before = s.state;
    expect(send('my Charizard hp 50%').join('\n')).toMatch(/^! /m);
    expect(s.state).toBe(before);
  });

  it('--json gives one JSON line for each input', () => {
    const {send} = run({profile: 'cli', json: true, cold: true});
    send(`team ${paste}`);
    send(`opp ${OPP}`);
    const o = send('preview');
    expect(o).toHaveLength(1);
    const j = JSON.parse(o[0]);
    expect(j.preview.options.length).toBeGreaterThan(0);
    expect(j.preview.options[0].bring4).toHaveLength(4);
    send('brought Whimsicott, Kingambit, Sneasler, Basculegion');
    send('lead Whimsicott, Kingambit');
    send('switch Garchomp in');
    send('switch Incineroar in');
    const a = JSON.parse(send('advise')[0]);
    expect(a.advise.top.length).toBeGreaterThan(0);
    expect(typeof a.advise.ms).toBe('number');
    expect(a.advise.posterior.beginner + a.advise.posterior.intermediate).toBeCloseTo(1, 6);
  });

  it('--level and --view reach the engine', () => {
    for (const flags of [['--level', 'beginner'], ['--level', 'worst', '--view', 'actual']]) {
      const {send, log} = run({...parseArgs(flags).opts, cold: true});
      send(`team ${paste}`); send(`opp ${OPP}`);
      send('brought Whimsicott, Kingambit, Sneasler, Basculegion'); send('lead Whimsicott, Kingambit');
      send('switch Garchomp in'); send('switch Incineroar in');
      expect(send('advise').join('\n')).toMatch(/advice for turn 1/);
      expect(problems(log)).toEqual([]);
    }
  });
});

describe('paste terminator', () => {
  it('/end closes a team paste; end alone stays the end-turn command', () => {
    const s = createSession({profile: 'cli', json: false, cold: false});
    const feed = createFeeder(s);
    for (const l of ['team', ...paste.split('\n'), 'end']) expect(feed(l)).toEqual([]);
    expect(s.state).toBeUndefined();
    expect(feed('/end').join('\n')).toMatch(/team loaded/);
  });
});

describe('walkthrough script (M8 S9)', () => {
  it('plays fixtures/cli/walkthrough.txt: six turns of advice, one undo, only the expected warnings', () => {
    const s = createSession({profile: 'cli', json: false, cold: true});
    const feed = createFeeder(s);
    const script = readFileSync(resolve(__dirname, '../../../fixtures/cli/walkthrough.txt'), 'utf8').trimEnd().split('\n');
    expect(script.at(-1)).toBe('quit');
    const log = script.slice(0, -1).flatMap(feed);
    const text = log.join('\n');

    expect(text).toMatch(/bring-4 \(top 3, /);
    const advice = [...text.matchAll(/advice for turn (\d) \(cli profile, cold\): (\d+) ms/g)];
    expect(advice.map(m => Number(m[1]))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(log.filter(l => l === 'undone')).toHaveLength(1);
    expect(log.filter(l => l.startsWith('opponent level:')).length).toBeGreaterThanOrEqual(5);
    expect(s.state!.turn).toBe(6);
    const onField = s.state!.sides.me.actives.map(i => s.state!.sides.me.team[i!].species);
    expect(onField).toEqual(['Sneasler', 'Basculegion']);

    // Tailwind goes up when the move is typed, which changes the turn 2 choice (it was Protect + Sucker Punch without it).
    expect(s.state!.turn).toBeGreaterThan(2);
    expect(log.find(l => l.startsWith('> Whimsicott (me) used Tailwind'))).toBe('> Whimsicott (me) used Tailwind; my Tailwind up');
    const second = log.findIndex(l => l.startsWith('advice for turn 2'));
    expect(log[second + 1]).toMatch(/1\. Whimsicott: Protect \| Kingambit: Low Kick → Incineroar/);

    const expected = [
      /^! Regidrago has no EVs line/, /^! the evidence contradicts every candidate/,
      /^! opponent slot \d action is outside the modeled list/, /^! Charizard may have Drought/,
    ];
    expect(log.filter(l => l.startsWith('! ') && !expected.some(e => e.test(l)))).toEqual([]);
    console.log(`[timing] walkthrough script, cold: advise ms = ${advice.map(m => m[2]).join(', ')}; machine-specific, not asserted`);
  });
});
