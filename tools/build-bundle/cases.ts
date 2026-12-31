// Fixed positions for the Lens smoke and timing test, taken from the replay fixtures.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {BattleState} from '../../packages/vgc-core/src';
import {evaluateSide} from '../cli/eval-replays';
import {parseReplay} from '../replay/parse';

/** Replay number, side, turn. `slow` turns are the ones over 250 ms under `tsx` on an Apple M4 Max. */
const PICKS: [string, 'p1' | 'p2', number, 'slow' | 'typical'][] = [
  ['2736830140', 'p1', 1, 'slow'],
  ['2736829082', 'p2', 1, 'slow'],
  ['2736815677', 'p1', 1, 'slow'],
  ['2736809190', 'p1', 1, 'slow'],
  ['2736801094', 'p1', 1, 'typical'],
  ['2736801094', 'p1', 3, 'typical'],
  ['2736801094', 'p1', 5, 'typical'],
  ['2736815677', 'p1', 3, 'typical'],
];

export interface StateCase {name: string; state: BattleState}
export interface PreviewCase {me: unknown; opp: string[]; oppSheets: unknown}

export function buildCases(root: string): {turns: StateCase[]; preview: PreviewCase} {
  let preview: PreviewCase | undefined;
  const turns = PICKS.map(([n, side, turn, kind]) => {
    const id = `gen9championsvgc2026regmdbo3-${n}`;
    const r = parseReplay(readFileSync(join(root, 'fixtures/replays', `${id}.log`), 'utf8'), {id});
    let state: BattleState | undefined;
    evaluateSide(r, side, {keep: (t, _outcomes, s) => { if (t.turn === turn) state = s; }});
    if (!state) throw new Error(`no position for ${id} ${side} turn ${turn}`);
    const foe = r.sheets![side === 'p1' ? 'p2' : 'p1'];
    preview ??= {me: r.sheets![side].sets, opp: foe.sets.map(s => s.species), oppSheets: foe.opp};
    // `prev` is the undo history. `advise` does not read it, and it is most of the size.
    const json = JSON.stringify({...state, prev: undefined});
    return {name: `${kind} ${n} ${side} t${turn}`, state: JSON.parse(json) as BattleState};
  });
  return {turns, preview: preview!};
}
