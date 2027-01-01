import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {PHRASE_PROMPTS} from '../../../lens/Assets/Scripts/Test/reading-list';
import {parseReplay} from '../../replay/parse';
import {readLog} from '../log';
import {format, percentile, score, scoreReading, closedSet, verdict, type Row} from '../score';
import {mishear, severity} from '../severity';

const root = resolve(__dirname, '../../..');
const replays = join(root, 'fixtures/replays');
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const hand = fixture('hand.log');

describe('fixtures', () => {
  it('say in their first line that they are made up', () => {
    for (const f of ['five.log', 'hand.log']) expect(fixture(f).split('\n')[0]).toMatch(/^# MADE UP/);
  });
});

describe('readLog', () => {
  const log = readLog(hand);
  it('keeps the first attempt and drops duplicates, simulated sessions and a menu with nothing heard', () => {
    expect(log.readings.map(r => r.id)).toEqual(['species-sneasler', 'move-protect', 'species-incineroar', 'species-rillaboom',
      'ph-2736802994-t2-5', 'ph-2736801428-t2-1', 'ph-2736802994-t2-1', 'ph-2736802994-t2-2']);
    expect(log.readings[3].attempt).toBe(1);
    expect([log.duplicates, log.droppedSimulated, log.unparsed, log.redos.length]).toEqual([1, 1, 0, 1]);
  });
  it('counts a line it cannot read', () => {
    expect(readLog('I 1 [x] [VRT] {"v":1,').unparsed).toBe(1);
  });
});

describe('score', () => {
  const report = score(hand, {replayDir: replays});
  const [block2, block3] = report.rows;

  it('matches the log scored by hand', () => {
    expect(block2).toEqual({
      group: '2/base', block: 2, setting: 'base', readings: 6, noResult: 1, slots: 7, raw: 4, first: 4, accepted: 4, silent: 2, top3: 4,
      missed: 1, phrases: 2, wholePhrases: 0, delay90: 800, fromFirst90: 1100,
    });
    // The lost prompt has no result; the other repeated its hint, which is taken off before matching.
    expect(block3).toMatchObject({group: '3/hint', readings: 2, noResult: 1, slots: 4, accepted: 2, missed: 2, phrases: 2, wholePhrases: 1});
    expect(report.scored.filter(s => s.echoed).map(s => s.heard)).toEqual(['rillaboom protect']);
  });

  it('lists the silent errors by what they change, with the engine on both turns', () => {
    expect(report.silent.map(e => `${e.slot.kind} ${e.slot.truth}>${e.slot.got}`)).toEqual(['move Protect>Detect', 'number 58>88', 'actor Garchomp>Garchomp']);
    const [name, number, actor] = report.silent;
    expect(name.severity).toBeUndefined();
    for (const e of [number, actor]) expect(e.severity).toMatchObject({ran: true});
  });

  it('prints the tables, the pass bar and what blocked entry', () => {
    const text = format(report);
    expect(text).toContain('| 2/base | 6 | 1 | 7 | 57% | 57% | 57% | 29% (2) | 57% | 14% | 0% (0/2) | 800 | 1100 |');
    expect(text).toContain('Pass bar (block 2): Not good enough');
    expect(text).toContain('## Against the whole dex');
    expect(text).toContain('No final result: 2 (of these, lost sessions: 1).');
    expect(text).toContain('By what changes: move 1, number 1, actor 1.');
    expect(text).toContain('actor their Garchomp → Garchomp');
  });

  it('gives the same text on every run', () => {
    expect(format(score(hand, {replayDir: replays}))).toBe(format(report));
  });

  it('scores a check of five names', () => {
    const five = score(fixture('five.log'), {engine: false});
    expect(five.rows).toHaveLength(1);
    expect(five.rows[0]).toMatchObject({group: '1/base', readings: 5, slots: 5, accepted: 3, silent: 1, missed: 1, noResult: 1, phrases: 0});
    expect(format(five)).toContain('Pass bar: no block 2 yet.');
  });

  it('scores a name of the own team, which is not in the list', () => {
    const record = {...readLog(hand).readings[0], id: 'species-made-up-own', text: 'Dondozo', results: [{ms: 1, isFinal: true, text: 'dondozo'}]};
    expect(scoreReading(record, closedSet([record]))?.names[0].outcome).toBe('right');
  });
});

describe('verdict', () => {
  const row: Row = {group: '2/base', block: 2, setting: 'base', readings: 100, noResult: 0, slots: 100, raw: 90, first: 96, accepted: 96,
    silent: 1, top3: 99, missed: 1, phrases: 20, wholePhrases: 18, delay90: 1500, fromFirst90: 1800};
  it('names the best bar met, and what was not tested', () => {
    expect(verdict(row)).toBe('Good enough (echo and correct)');
    expect(verdict({...row, silent: 2})).toBe('Good enough with confirmation');
    expect(verdict({...row, delay90: 3100})).toBe('Not good enough');
    expect(verdict({...row, phrases: 0, delay90: undefined})).toBe('Good enough (echo and correct) (not tested: whole phrases, delay)');
    expect(percentile([5, 1, 4, 2, 3], 0.9)).toBe(5);
    expect(percentile([], 0.9)).toBeUndefined();
  });
});

describe('mishear', () => {
  const events = (id: string, turn: number) => {
    const r = parseReplay(readFileSync(join(replays, `gen9championsvgc2026regmdbo3-${id}.log`), 'utf8'), {id});
    return {events: r.turns.find(t => t.n === turn)!.events.p1View, mine: r.sheets!.p1.sets.map(s => s.species)};
  };
  const prompt = (id: string) => PHRASE_PROMPTS.find(p => p.id === id)!;

  it('changes only what the misheard slot says', () => {
    const {events: e, mine} = events('2736802994', 2);
    const p = prompt('ph-2736802994-t2-5');
    const changed = mishear(e, p, {kind: 'number', truth: '58', heard: '88'}, mine)!;
    const differing = changed.filter((x, i) => JSON.stringify(x) !== JSON.stringify(e[i]));
    expect(changed).toHaveLength(e.length);
    expect(differing).toMatchObject([{type: 'HpChanged', hpPct: 88}]);
  });
  it('drops the field state with a move that sets it', () => {
    const tailwind = [
      {type: 'MoveUsed', side: 'opp', species: 'Whimsicott', move: 'Tailwind', source: 'replay', confidence: 1},
      {type: 'FieldChanged', kind: 'tailwind', value: true, side: 'opp', source: 'replay', confidence: 1},
    ] as const;
    const p = {id: 'x', kind: 'phrase' as const, text: '', slots: [{kind: 'actor' as const, value: 'Whimsicott'}, {kind: 'move' as const, value: 'Tailwind'}]};
    expect(mishear(tailwind, p, {kind: 'move', truth: 'Tailwind', heard: 'Taunt'}, [])).toEqual([{...tailwind[0], move: 'Taunt'}]);
  });
  it('says why when the engine cannot be run', () => {
    expect(severity({id: 'species-sneasler', kind: 'species', text: 'Sneasler', slots: []}, {kind: 'actor', truth: 'a', heard: 'b'}, replays))
      .toMatchObject({ran: false});
    expect(severity(prompt('ph-2736802994-t2-5'), {kind: 'number', truth: '58', heard: '88'}, join(root, 'none'))).toMatchObject({ran: false});
  });
});

describe('command', () => {
  it('turns a log file into the tables', () => {
    const out = execFileSync(join(root, 'node_modules/.bin/tsx'), [join(root, 'tools/voice/score.ts'), join(__dirname, 'fixtures/five.log')], {encoding: 'utf8'});
    expect(out).toContain('| 1/base | 5 |');
  }, 60000);
});
