/** A range that reads as a knockout the engine does not believe says so. */
import {describe, expect, it} from 'vitest';
import {mkSet, scenario} from '../../../packages/vgc-core/test/turn/helpers';
import {rangeLines, type EngineFigures} from '../ranges';

const me = [
  mkSet('Kingambit', 'Adamant', [0, 32, 0, 0, 0, 32], {ability: 'Defiant', moves: ['Iron Head', 'Stone Edge', 'Protect', 'Kowtow Cleave']}),
  mkSet('Incineroar', 'Careful', [32, 0, 0, 0, 32, 0], {ability: 'Intimidate', moves: ['Fake Out', 'Flare Blitz', 'Parting Shot', 'Protect']}),
];
const pass = (slot: 0 | 1) => ({kind: 'pass' as const, slot});

/** The line for my `move` into Whimsicott, which `hp` and `item` describe, beside the engine's average and KO chance for it. */
function line(move: string, avg: number, ko: number, {hp = 100, item}: {hp?: number; item?: string} = {}): string {
  const s = structuredClone(scenario({me, opp: ['Whimsicott', 'Garchomp'], bring: [0, 1]}));
  s.sides.opp.team[0].hpPct = hp;
  if (item) s.sides.opp.team[0].revealed.item = item;
  s.sides.me.team[0].boosts.atk = 6;
  const engine: EngineFigures = {dealt: [avg, 0], koOpp: [ko, 0], taken: [0, 0], koMe: [0, 0]};
  const mine = {key: '', actions: [{kind: 'move' as const, slot: 0 as const, move, target: {kind: 'foe' as const, slot: 0 as const}}, pass(1)] as const};
  return rangeLines(s, {key: '', actions: [...mine.actions]}, [pass(0), pass(1)], engine)[0];
}

describe('the mark on a knockout range', () => {
  it('is put on a full-HP Focus Sash holder, although the average is within 1 of the range', () => {
    const out = line('Iron Head', 99, 0, {item: 'Focus Sash'});
    expect(out).toContain('OHKO 100%');
    expect(out).toContain('engine: 99% avg, KO 0% (range is before other effects: Focus Sash)');
  });
  it('is not put on the same holder at 99%', () => {
    expect(line('Iron Head', 99, 1, {hp: 99, item: 'Focus Sash'})).not.toContain('before other effects');
  });
  it('is not put on a knockout the engine agrees with', () => {
    expect(line('Iron Head', 100, 1)).not.toContain('before other effects');
  });
  it('is not put on a move for its accuracy alone', () => {
    const out = line('Stone Edge', 80, 0.8);
    expect(out).toContain('hits 80%');
    expect(out).not.toContain('before other effects');
  });
  it('is put on a move that misses when the engine is well below its accuracy', () => {
    expect(line('Stone Edge', 40, 0.4)).toContain('before other effects');
  });
});
