import {describe, expect, it} from 'vitest';
import {allRows} from './index';
import {probeChanges} from './probe';

describe('calc probes (M7b A3)', () => {
  const rows = allRows().filter(r => r.entry.cover === 'calc' && r.weight > 0 && (r.kind === 'ability' || r.kind === 'item' || r.kind === 'move'));

  it('has calc entries to probe', () => {
    expect(rows.length).toBeGreaterThan(100);
  });

  // A failing probe means the entry is wrong, not the calc: make it a gap or partial with a note.
  it('every calc entry with weight > 0 changes a calc result somewhere in the probe matrix', () => {
    const failed = rows.filter(r => !probeChanges(r.kind as 'ability' | 'item' | 'move', r.id)).map(r => `${r.kind}:${r.id}`);
    expect(failed).toEqual([]);
  }, 300_000);
});
