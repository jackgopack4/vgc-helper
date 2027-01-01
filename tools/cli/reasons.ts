/**
 * Why the engine ranks a play where it does: the opponent plays it weighed, and what each does to the board. Every number is the
 * engine's own: the weights are those of its expected value, and `valueOf` scores each pair. Nothing new is scored here.
 */
import {
  actionLabel, advise, initInference, legalActions, matchJoint, oppPolicy,
  type BattleState, type JointAction, type ObservedMine, type Play, type SearchResult, type TurnOptions,
} from '../../packages/vgc-core/src';
import {aggregate} from '../../packages/vgc-core/src/turn/rescore';
import {valueOf} from '../../packages/vgc-core/src/turn/value';
import {resolveTurnConfig} from '../../packages/vgc-core/src/turn/config';
import {currentForme} from '../../packages/vgc-core/src/state/select';
import {moveId} from '../../packages/vgc-core/src/turn/movedata';
import {moveCategory} from '../../packages/vgc-core/src/infer/rules';
import {lookupMove} from '../../packages/vgc-core/src/dex';
import {actionText, sideName} from './names';
import {rangeLines, type EngineFigures} from './ranges';
import type {Action, Level, OppAction, OppJointProb} from '../../packages/vgc-core/src/turn/types';

/** As in `legalActions`. */
const FIRST_TURN_ONLY = new Set(['fakeout', 'firstimpression']);
type Side = 'me' | 'opp';
const nameAt = (s: BattleState, side: Side, idx: number): string => sideName(s, side, currentForme(s.sides[side].team[idx]));
const activeName = (s: BattleState, side: Side, slot: number): string => {
  const i = s.sides[side].actives[slot];
  return i === null || i === undefined ? '(empty)' : nameAt(s, side, i);
};

function oppActionText(s: BattleState, a: OppAction): string | undefined {
  if (a.kind === 'pass') return undefined;
  const who = nameAt(s, 'opp', a.idx);
  if (a.kind === 'switch') return `${who}: switch to ${a.to === 'unknown' ? 'one not seen yet' : nameAt(s, 'opp', a.to)}`;
  const t = a.target;
  const at = t.kind === 'foe' ? ` → ${activeName(s, 'me', t.slot)}` : t.kind === 'ally' ? ' → its partner' : '';
  return `${who}: ${a.move}${at}`;
}
export const oppText = (s: BattleState, actions: readonly OppAction[]): string =>
  actions.map(a => oppActionText(s, a)).filter(Boolean).join(', ') || '(no action)';

function myActionText(s: BattleState, a: Action): string {
  const label = actionLabel(s, a);
  const target = a.kind === 'move' && a.target.kind === 'foe' ? activeName(s, 'opp', a.target.slot) : a.kind === 'move' && a.target.kind === 'ally' ? 'partner' : undefined;
  return `${activeName(s, 'me', a.slot)}: ${actionText(label, target)}`;
}
export const myText = (s: BattleState, j: JointAction): string => j.actions.map(a => myActionText(s, a)).join(' | ');

/**
 * Every opponent play of each level the search used, with its chance. The search weighs only a few of them and gives each the
 * weight of the plays it stands for, so a chance that is shown comes from here and not from the weights.
 */
function fullDists(s: BattleState, result: SearchResult, opts: TurnOptions): Partial<Record<Level, OppJointProb[]>> {
  const st = s.inference ? s : {...s, inference: initInference(s, opts.infer).inference};
  const {config} = resolveTurnConfig(opts);
  return Object.fromEntries((Object.keys(result.opponent.byLevel) as Level[]).map(l => [l, oppPolicy(st, l, config).full]));
}

export interface LikelyPlay {p: number; text: string}
/**
 * The most likely opponent plays, as the engine weights its levels. Plays that read the same are added up. In the worst
 * case the weight is all on the level that does worst against the first choice, as in `why`.
 */
export function likelyPlays(s: BattleState, result: SearchResult, opts: TurnOptions, count = 3): LikelyPlay[] {
  const {posterior, mode} = result.opponent;
  const first = result.top.find(r => r.key === result.ranked[0]?.key) ?? result.top[0];
  const values = Object.entries(first?.evByLevel ?? {}) as [Level, number][];
  const worst = mode.kind === 'worstCase' && values.length ? values.reduce((a, b) => (b[1] < a[1] ? b : a))[0] : undefined;
  const sum = new Map<string, number>();
  for (const [level, list] of Object.entries(fullDists(s, result, opts)) as [Level, OppJointProb[]][]) {
    for (const e of list) {
      const text = oppText(s, e.joint.actions);
      const w = worst === undefined ? posterior[level] : level === worst ? 1 : 0;
      sum.set(text, (sum.get(text) ?? 0) + w * e.p);
    }
  }
  return [...sum].filter(([, p]) => p > 0).map(([text, p]) => ({text, p})).sort((a, b) => b.p - a.p || (a.text < b.text ? -1 : 1)).slice(0, count);
}

export interface Hit {name: string; pct: number; ko: number}
/** `p` is the chance of the play. What the value counts it as can differ: see `fullDists`. */
export interface Exchange {p: number; value: number; text: string; dealt: Hit[]; taken: Hit[]; ranges?: string[]; worst?: true}
/** An exchange with the opponent actions behind it, kept until the shown plays are chosen. */
type Pair = Exchange & {theirs: readonly OppAction[]; engine: EngineFigures; weight: number};
export interface Analysis {ev: number; plays: Exchange[]; total: number}

const round = (x: number): number => Math.round(x * 10) / 10;

/** The plays against joint `i` of the kept outcomes. `ev` is the sum of weight times value over all of them. */
export function analyze(s: BattleState, result: SearchResult, i: number, opts: TurnOptions): {ev: number; all: Pair[]} {
  const o = result.outcomes!;
  const values = o.oppKeys.map((_, k) => valueOf(o.pairs[i][k], o.value));
  const byKey = new Map(o.oppKeys.map((key, k) => [key, values[k]]));
  const {byLevel} = aggregate(byKey, o.used, o.dists, o.weights, o.mode);
  // In the worst case the value is that of the level which does worst against this play.
  const worstLevel = o.mode.kind === 'worstCase' ? o.used.reduce((a, b) => (byLevel[b]! < byLevel[a]! ? b : a)) : undefined;
  const weight = new Map<string, number>(), chance = new Map<string, number>();
  const joints = new Map<string, readonly OppAction[]>();
  const full = fullDists(s, result, opts);
  for (const l of o.used) {
    const w = worstLevel === undefined ? o.weights[l] : l === worstLevel ? 1 : 0;
    for (const e of o.dists[l] ?? []) {
      joints.set(e.joint.key, e.joint.actions);
      weight.set(e.joint.key, (weight.get(e.joint.key) ?? 0) + w * e.p);
    }
    for (const e of full[l] ?? []) chance.set(e.joint.key, (chance.get(e.joint.key) ?? 0) + w * e.p);
  }
  const mine = o.joints[i].actions;
  const all = o.oppKeys.map((key, k): Pair => {
    const pair = o.pairs[i][k];
    const theirs = joints.get(key)!;
    const hits = (side: Side, pct: readonly number[], ko: readonly number[]): Hit[] => [0, 1].flatMap(slot => {
      // A hit lands on the Pokémon that is in the slot after a switch.
      const a = side === 'me' ? mine[slot] : theirs[slot];
      const name = a.kind === 'switch' ? (a.to === 'unknown' ? 'the one not seen yet' : nameAt(s, side, a.to)) : activeName(s, side, slot);
      return pct[slot] > 0.5 || ko[slot] > 0.005 ? [{name, pct: Math.round(pct[slot]), ko: Math.round(100 * ko[slot])}] : [];
    });
    return {theirs, engine: pair, weight: weight.get(key) ?? 0, p: chance.get(key) ?? 0, value: values[k], text: oppText(s, theirs), dealt: hits('opp', pair.dealt, pair.koOpp), taken: hits('me', pair.taken, pair.koMe)};
  });
  return {ev: all.reduce((t, x) => t + x.weight * x.value, 0), all: all.filter(x => x.weight > 0)};
}

const SHOWN = 4;
/** The plays that move the value most, and the worst one that has a real chance, most likely first. */
export function detail(s: BattleState, result: SearchResult, i: number, opts: TurnOptions): Analysis {
  const {ev, all} = analyze(s, result, i, opts);
  const likely = all.filter(x => x.p >= 0.02);
  const worst = (likely.length ? likely : all).reduce((a, b) => (b.value < a.value ? b : a));
  const shown = [...all].sort((a, b) => b.weight * Math.abs(b.value - ev) - a.weight * Math.abs(a.value - ev)).slice(0, SHOWN);
  if (!shown.includes(worst)) shown.push(worst);
  const mine = result.outcomes!.joints[i];
  const plays = shown.sort((a, b) => b.p - a.p).map(x => {
    const {theirs, engine, p, value, text, dealt, taken} = x;
    return {p, value, text, dealt, taken, ranges: rangeLines(s, mine, theirs, engine), ...(x === worst ? {worst: true as const} : {})};
  });
  return {ev, total: all.length, plays};
}

const signed = (x: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;
const hitText = (hits: readonly Hit[]): string => hits.map(h => `${h.name} ${h.pct}%${h.ko ? ` (KO ${h.ko}%)` : ''}`).join(', ') || 'nothing';
export function detailLines(a: Analysis): string[] {
  return [
    `  against their plays (${a.plays.length} shown of the ${a.total} the value was worked out from; chance, value to you):`,
    '  (a range is that attack alone; "engine" is its average and KO chance for that Pokémon, with turn order and the rest of the turn)',
    ...a.plays.flatMap(x => [
      `  ${String(Math.round(100 * x.p)).padStart(3)}%  ${signed(x.value)}  ${x.text}${x.worst ? '   <- worst' : ''}`,
      `          you deal: ${hitText(x.dealt)}  |  you take: ${hitText(x.taken)}`,
      ...(x.ranges ?? []).map(l => `            ${l}`),
    ]),
  ];
}

/** Why one action is not open to me, in words. */
function whyNot(s: BattleState, slot: 0 | 1, o: ObservedMine): string {
  const idx = s.sides.me.actives[slot];
  if (idx === null || idx === undefined) return 'that slot is empty';
  const mon = s.sides.me.team[idx];
  const who = mon.species;
  if (o.kind === 'switch') {
    const t = o.to === undefined ? undefined : s.sides.me.team[o.to];
    if (t?.fainted) return `${t.species} has fainted`;
    if (t?.active) return `${t.species} is already on the field`;
    if (t && !t.brought) return `${t.species} was not brought`;
    return `${who} cannot switch out now (trapped, or in the middle of a two-turn move)`;
  }
  const id = moveId(o.move);
  const v = mon.volatiles;
  if (o.mega) return `${who} cannot Mega Evolve now`;
  if (FIRST_TURN_ONLY.has(id) && mon.turnsActive > 0) return `${o.move} only works on the first turn out`;
  if (v?.taunt && moveCategory(o.move) === 'Status') return `${who} is taunted`;
  if (v?.throatChop && lookupMove(o.move)?.flags.sound) return `${who} was hit by Throat Chop, so it cannot use a sound move such as ${o.move}`;
  if (v?.disable && moveId(v.disable.move) === id) return `${o.move} is disabled`;
  if (v?.encore && moveId(v.encore.move) !== id) return `${who} is encored into ${v.encore.move}`;
  if (mon.lastMove && moveId(mon.lastMove) !== id && /^Choice /.test(mon.set?.item ?? '')) return `${who} is locked into ${mon.lastMove} by its item`;
  if (o.target) return `${o.move} cannot be aimed there (the engine does not consider attacking your own partner)`;
  return 'the engine does not allow it here';
}

export interface WhatIf {rank: number; of: number; ev: number; best: {ev: number; text: string}; text: string; matches: number; widened: boolean; analysis: Analysis}
export type WhatIfResult = {ok: true; answer: WhatIf; result: SearchResult} | {ok: false; message: string};

const rankIn = (result: SearchResult, reals: Play['real'][]): {at: number; matches: number} => {
  const joints = new Map(result.outcomes!.joints.map(j => [j.key, j]));
  const hits = result.ranked.flatMap((r, i) => (reals.some(real => matchJoint(real, joints.get(r.key)!)) ? [i] : []));
  return {at: hits.length ? hits[0] : -1, matches: hits.length};
};

/** The rank and value of a play. A play that the caps left out is searched again with higher ones, for this call only. */
export function whatIf(s: BattleState, play: Play, result: SearchResult, opts: TurnOptions): WhatIfResult {
  const reals: Play['real'][] = [play.real, ...(play.anySlot ? [[play.real[1], play.real[0]] as Play['real']] : [])];
  let used = result;
  let found = rankIn(used, reals);
  let widened = false;
  if (found.at < 0) {
    const illegal = reals.map(real => ([0, 1] as const).flatMap(slot => {
      const o = real[slot];
      if (!o) return [];
      const fits = legalActions(s, slot).some(a => matchJoint(slot === 0 ? [o, undefined] : [undefined, o], {actions: slot === 0 ? [a, a] : [a, a], key: ''}));
      return fits ? [] : [whyNot(s, slot, o)];
    }));
    if (illegal.every(x => x.length)) return {ok: false, message: `that play is not legal: ${illegal[0].join('; ')}`};
    used = advise(s, {...opts, keepOutcomes: true, config: {...opts.config, search: {...opts.config?.search, maxMyJoints: 1_000_000, maxPairs: 10_000_000}}});
    found = rankIn(used, reals);
    widened = true;
    if (found.at < 0) return {ok: false, message: 'that play is not legal: those two actions cannot be taken together'};
  }
  const r = used.ranked[found.at];
  const i = used.outcomes!.joints.findIndex(j => j.key === r.key);
  const top = used.outcomes!.joints.find(j => j.key === used.ranked[0].key)!;
  return {
    ok: true, result: used,
    answer: {
      rank: found.at + 1, of: used.ranked.length, ev: round(r.ev), text: myText(s, used.outcomes!.joints[i]), matches: found.matches, widened,
      best: {ev: round(used.ranked[0].ev), text: myText(s, top)}, analysis: detail(s, used, i, opts),
    },
  };
}
