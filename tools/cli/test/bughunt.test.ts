import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {attackFaints, checkableHits, knownIds, rangeConflicts, summary, turnLines, unclear} from '../bughunt';

const lines = (text: string) => text.trim().split('\n').map(l => l.split('|'));

describe('bughunt log reading', () => {
  it('keeps the HP at the start of each turn', () => {
    const t = turnLines('|switch|p1a: A|A, L50|100/100\n|turn|1\n|-damage|p1a: A|40/100\n|turn|2\n');
    expect(t.get(1)!.hp.get('p1:A')).toBe(100);
    expect(t.get(2)!.hp.get('p1:A')).toBe(40);
  });

  it('counts a faint from an attack, and not one from a residual', () => {
    const log = lines(`
|-damage|p1a: A|0 fnt
|faint|p1a: A
|-damage|p2b: B|0 fnt|[from] psn
|faint|p2b: B`);
    expect([...attackFaints(log)]).toEqual(['p1:0']);
  });

  it('checks a plain hit, and skips one that a Focus Sash stopped or that follows a stat change or a faint', () => {
    const hp = new Map([['p2:B', 100], ['p2:C', 100]]);
    const hit = '|move|p1a: A|Surf|p2a: B\n|-damage|p2a: B|60/100';
    expect(checkableHits(lines(hit), hp)).toMatchObject([{move: 'Surf', from: 100, to: 60}]);
    expect(checkableHits(lines('|move|p1a: A|Surf|p2a: B\n|-damage|p2a: B|1/100'), hp)).toEqual([]);
    expect(checkableHits(lines(`|-unboost|p1a: A|atk|1\n${hit}`), hp)).toEqual([]);
    expect(checkableHits(lines(`|faint|p1b: D\n${hit}`), hp)).toEqual([]);
  });

  it('does not compare a turn with a swap', () => {
    expect(unclear(lines('|swap|p1a: A|1'))).toBe(true);
    expect(unclear(lines('|move|p1a: A|Surf|p2a: B'))).toBe(false);
  });
});

describe('bughunt range conflicts', () => {
  const sure = 'A Surf → B 110-130% (OHKO 100%)';
  it('reports a sure knockout that the engine does not give', () => {
    expect(rangeConflicts([sure], [{name: 'B', pct: 60, ko: 0}], [])).toHaveLength(1);
  });
  it('is quiet when the attacker may be knocked out first, or the engine agrees', () => {
    expect(rangeConflicts([sure], [{name: 'B', pct: 60, ko: 0}], [{name: 'A', pct: 100, ko: 100}])).toEqual([]);
    expect(rangeConflicts([sure], [{name: 'B', pct: 100, ko: 100}], [])).toEqual([]);
  });
  it('is quiet about a range that the CLI marks, and reads one with the engine figures beside it', () => {
    const figures = `${sure} | engine: 60% avg, KO 0%`;
    expect(rangeConflicts([figures], [{name: 'B', pct: 60, ko: 0}], [])).toHaveLength(1);
    expect(rangeConflicts([`${figures} (range is before other effects)`], [{name: 'B', pct: 60, ko: 0}], [])).toEqual([]);
    expect(rangeConflicts([`${figures} (range is before other effects: Focus Sash)`], [{name: 'B', pct: 60, ko: 0}], [])).toEqual([]);
  });
});

it('knows the logs of earlier batches, so they are not fetched again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bughunt-test-'));
  try {
    mkdirSync(join(dir, 'batch-1'));
    writeFileSync(join(dir, 'batch-1', 'x-1.log'), '');
    expect([...knownIds([dir, join(dir, 'missing')])]).toEqual(['x-1']);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

it('summarizes by check', () => {
  const out = summary([{code: 'crash', replay: 'x-1', side: 'p1', turn: 2, detail: 'boom'}], 1, 3).join('\n');
  expect(out).toContain('| crash | 1 | 1 |');
  expect(out).toContain('- 1 p1 t2: boom');
});
