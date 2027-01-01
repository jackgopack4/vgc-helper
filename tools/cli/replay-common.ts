/** What the replay evaluation and the CLI's replay battles share: the fold of the setup and the rank of the real joint. */
import {
  legalActions, matchJoint, type BattleEvent, type BattleState, type JointAction, type ObservedMine, type PokemonSet, type SearchResult, type TurnOptions,
} from '../../packages/vgc-core/src';
import {moveId} from '../../packages/vgc-core/src/turn/movedata';
import type {ParsedReplay, Player} from '../replay/parse';

export const OPTS: TurnOptions = {infer: {hpRounding: 'floor'}};

const plain = (s: string): string => s.replace(/-Mega(-[XYZ])?$/, '');

/** `unknown-move`: not in the sheet. `illegal-in-engine`: no legal action of that slot agrees. `pruned`: legal, but not evaluated. */
export type UnmatchedReason = 'unknown-move' | 'illegal-in-engine' | 'pruned';

/** The index in `sets` of a species from a switch line, which may name a Mega or another forme. */
function setIndex(sets: readonly PokemonSet[], species: string): number {
  const exact = sets.findIndex(s => s.species === species);
  if (exact >= 0) return exact;
  const base = (s: string) => plain(s).split('-')[0];
  return sets.findIndex(s => base(s.species) === base(species));
}

/** The mons of `side` that entered the field, as team indices, and the two leads. */
export function revealedBring(r: ParsedReplay, side: Player): {bring: number[]; leads: number[]} {
  const sets = r.sheets![side].sets;
  const bring: number[] = [];
  for (const t of r.turns) {
    for (const a of t.actions[side]) {
      if (a.kind !== 'switch') continue;
      const i = setIndex(sets, a.species);
      if (i >= 0 && !bring.includes(i)) bring.push(i);
    }
  }
  return {bring, leads: r.leads[side].filter(Boolean).map(s => setIndex(sets, s)).filter(i => i >= 0)};
}

export const viewOf = (side: Player): 'p1View' | 'p2View' => (side === 'p1' ? 'p1View' : 'p2View');

/** The events before turn 1: the sheets and leads, and the four the player brought (the player knows them; the log shows those that entered). */
export function startEvents(r: ParsedReplay, side: Player): BattleEvent[] {
  const sets = r.sheets![side].sets;
  const brought: BattleEvent = {type: 'BroughtRevealed', side: 'me', species: revealedBring(r, side).bring.map(i => sets[i].species), source: 'replay', confidence: 1};
  return [...r.turns.filter(t => t.n === 0).flatMap(t => t.events[viewOf(side)]), brought];
}

/** The rank of the real joint among the evaluated joints, or why it has none. */
export function rankOf(
  state: BattleState, result: SearchResult, real: readonly [ObservedMine | undefined, ObservedMine | undefined],
): {rank: number} | {unmatched: UnmatchedReason} {
  const joints = new Map((result.outcomes?.joints ?? []).map(j => [j.key, j]));
  const i = result.ranked.findIndex(x => matchJoint(real, joints.get(x.key) as JointAction));
  if (i >= 0) return {rank: i + 1};
  for (const slot of [0, 1] as const) {
    const o = real[slot];
    if (!o) continue;
    const alone: [ObservedMine | undefined, ObservedMine | undefined] = slot === 0 ? [o, undefined] : [undefined, o];
    const fits = legalActions(state, slot).some(a => matchJoint(alone, {actions: slot === 0 ? [a, a] : [a, a], key: ''}));
    if (fits) continue;
    const mi = state.sides.me.actives[slot];
    const set = mi === null || mi === undefined ? undefined : state.sides.me.team[mi].set;
    const known = o.kind !== 'move' || !set || set.moves.some(m => moveId(m) === moveId(o.move));
    return {unmatched: known ? 'illegal-in-engine' : 'unknown-move'};
  }
  return {unmatched: 'pruned'};
}
