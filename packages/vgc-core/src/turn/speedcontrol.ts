import type {SideId} from '../types';
import type {BattleState} from '../state/types';
import {beforeProb, orderCtx, type OrderCtx} from './order';
import type {SpeedKind} from './movedata';
import type {ValueWeights} from './types';

const live = (state: BattleState, side: SideId): number[] =>
  state.sides[side].actives.filter((i): i is number => i !== null && !state.sides[side].team[i]?.fainted);

function patched(state: BattleState, side: SideId, idxs: readonly number[], kind: SpeedKind): BattleState {
  const s = state.sides[side];
  const team = s.team.map((m, i) => {
    if (!idxs.includes(i)) return m;
    return kind === 'speedDrop' ? {...m, boosts: {...m.boosts, spe: Math.max(-6, m.boosts.spe - 1)}} : {...m, status: m.status ?? ('par' as const)};
  });
  return {...state, sides: {...state.sides, [side]: {...s, team}}};
}

/**
 * How much a speed-control move shifts the order for the side that uses it: the sum over (my active, opponent
 * active) pairs of the change in P(that side acts first). Positive is good for `setter`. Moves carry no priority
 * here. `targets` (team indices on the other side) limits Icy Wind, Electroweb and paralysis moves to those mons.
 */
export function speedGain(ctx: OrderCtx, setter: SideId, kind: SpeedKind, targets?: readonly number[]): number {
  const {state, field} = ctx;
  const mine = live(state, 'me'), theirs = live(state, 'opp');
  const sign = setter === 'opp' ? 1 : -1;
  let gain = 0;
  if (kind === 'tailwind' || kind === 'trickRoom') {
    let f = field;
    if (kind === 'tailwind') {
      if (field.sides?.[setter]?.tailwind) return 0;
      f = {...field, sides: {...field.sides, [setter]: {...field.sides?.[setter], tailwind: true}}};
    } else f = {...field, trickRoom: !field.trickRoom};
    for (const i of theirs) for (const j of mine) gain += sign * (beforeProb(ctx, i, j, undefined, undefined, undefined, f) - beforeProb(ctx, i, j));
    return gain;
  }
  const other: SideId = setter === 'opp' ? 'me' : 'opp';
  const hit = (targets ?? live(state, other)).filter(t => live(state, other).includes(t));
  if (!hit.length) return 0;
  const alt = orderCtx(patched(state, other, hit, kind), ctx.cfg, field);
  for (const i of theirs) for (const j of mine) {
    if (!hit.includes(other === 'me' ? j : i)) continue;
    gain += sign * (beforeProb(alt, i, j) - beforeProb(ctx, i, j));
  }
  return gain;
}

/**
 * Court Change swaps the side conditions of the two sides, Tailwind among them (`data/moves.ts:3035`, the `sideConditions` list; M7c C11).
 * The change in P(`user`'s side acts first), summed over the pairs, when the Tailwind moves to the other side. Zero when both or neither side has it.
 */
export function tailwindSwapGain(ctx: OrderCtx, user: SideId): number {
  const {state, field} = ctx;
  const me = !!field.sides?.me?.tailwind, opp = !!field.sides?.opp?.tailwind;
  if (me === opp) return 0;
  const f = {...field, sides: {...field.sides, me: {...field.sides?.me, tailwind: opp}, opp: {...field.sides?.opp, tailwind: me}}};
  const sign = user === 'opp' ? 1 : -1;
  let gain = 0;
  for (const i of live(state, 'opp')) for (const j of live(state, 'me')) gain += sign * (beforeProb(ctx, i, j, undefined, undefined, undefined, f) - beforeProb(ctx, i, j));
  return gain;
}

/** HP% points of value for a speed gain (Q6): Trick Room and Tailwind weights, `field` as the common scale. */
export function speedValue(kind: SpeedKind, gain: number, w: ValueWeights): number {
  return w.field * gain * (kind === 'trickRoom' ? w.trickRoom : w.tailwind);
}
