import {describe, expect, it} from 'vitest';
import {
  CLOSE_GAP, UNTAGGED, exposureOf, rankLimits, taggedLimits, verdictOf, type Exposure, type RankTurn,
} from '../limit-rank';
import type {TurnRecord} from '../eval-replays';

const exposure = (moves: string[] = [], items: string[] = []): Exposure => ({moves: new Set(moves), items: new Set(items), abilities: new Set()});
const limit = (id: string) => [...taggedLimits(), ...UNTAGGED].find(l => l.id === id)!;

describe('limit ranking (M8 S6b)', () => {
  it('reads every tagged limit from the registry', () => {
    expect(taggedLimits().map(l => l.id)).toEqual([
      'lim:ancient-power-boost', 'lim:encore-effect', 'lim:knock-off-later-hit', 'lim:screen-breaker-later', 'lim:secondary-def-drop',
      'lim:speed-drop-order', 'lim:status-this-turn', 'lim:unknown-replacement', 'lim:yawn-flat',
    ]);
    expect(limit('lim:secondary-def-drop').hit(exposure(['shadowball']))).toBe(true);
    expect(limit('lim:secondary-def-drop').hit(exposure(['icywind']))).toBe(false);
    expect(limit('lim:status-this-turn').hit(exposure(['thunderwave']))).toBe(true);
  });

  it('needs both halves of a two-part condition', () => {
    const l = limit('sash-after-knock-off');
    expect(l.hit(exposure(['knockoff']))).toBe(false);
    expect(l.hit(exposure(['knockoff'], ['focussash']))).toBe(true);
  });

  it('counts an observed move as exposure', () => {
    const t = {myLegalMoves: ['protect'], oppLegalMoves: [], real: [{kind: 'move', move: 'Ancient Power'}, null], observedOpp: [{move: 'yawn'}]} as unknown as TurnRecord;
    expect([...exposureOf(t, undefined).moves].sort()).toEqual(['ancientpower', 'protect', 'yawn']);
  });

  it('separates exposure from close calls and ranks by close calls', () => {
    const turns: RankTurn[] = [
      {replay: 'a', topGap: 1, exposure: exposure(['yawn'])},
      {replay: 'a', topGap: CLOSE_GAP, exposure: exposure(['encore'])},
      {replay: 'b', topGap: 20, exposure: exposure(['encore'])},
      {replay: 'b', topGap: 0, exposure: exposure()},
    ];
    const rows = rankLimits(turns, [limit('lim:encore-effect'), limit('lim:yawn-flat')]);
    expect(rows.map(r => [r.id, r.turns, r.close])).toEqual([['lim:yawn-flat', 1, 1], ['lim:encore-effect', 2, 0]]);
    expect(rows[1].share.rate).toBe(0.5);
  });

  it('gives a follow-up above 3% and leaves a limit open below 1%', () => {
    expect([verdictOf(0.031), verdictOf(0.03), verdictOf(0.01), verdictOf(0.009)]).toEqual(['follow-up', 'listed', 'listed', 'stays open']);
  });
});
