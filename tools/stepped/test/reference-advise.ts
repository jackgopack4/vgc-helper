// Frozen copy of turn/search.ts as of commit 34fdbca, before the stepped search. The equality tests compare against it.
// Never edit this file. Only the import paths differ from the original.
import {calcStats} from '../../../packages/vgc-core/src/calc';
import {initInference} from '../../../packages/vgc-core/src/infer/update';
import {currentForme} from '../../../packages/vgc-core/src/state/select';
import type {BattleState, Slot} from '../../../packages/vgc-core/src/state/types';
import {legalJoints, actionLabel} from '../../../packages/vgc-core/src/turn/actions';
import {resolveTurnConfig} from '../../../packages/vgc-core/src/turn/config';
import {effectiveLevels} from '../../../packages/vgc-core/src/turn/levels';
import {moveId, targetClass} from '../../../packages/vgc-core/src/turn/movedata';
import {oppPolicy, type OppActionInfo} from '../../../packages/vgc-core/src/turn/opponent';
import {onPsychicTerrain, orderCtx} from '../../../packages/vgc-core/src/turn/order';
import {aggregate, byEvThenKey} from '../../../packages/vgc-core/src/turn/rescore';
import {resolvePair, type PairOutcome, type ResolveCtx} from '../../../packages/vgc-core/src/turn/resolve';
import {riskNote, type MixEntry} from './reference-risk';
import {DamageTable} from '../../../packages/vgc-core/src/turn/table';
import {
  LEVELS, type Action, type JointAction, type Level, type OppJointProb, type Posterior, type Recommendation, type RecommendationPart,
  type SearchResult, type TurnConfig, type TurnOptions, type TurnWarning,
} from '../../../packages/vgc-core/src/turn/types';
import {valueOf} from '../../../packages/vgc-core/src/turn/value';
import {withTopCandidates} from '../../../packages/vgc-core/src/turn/view';

const SLOTS: readonly Slot[] = [0, 1];
const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');
const live = (state: BattleState, side: 'me' | 'opp'): number[] =>
  SLOTS.flatMap(s => { const i = state.sides[side].actives[s]; return i === null || i === undefined || state.sides[side].team[i].fainted ? [] : [i]; });

/** Cheap score for ordering my joints before the pair search. Uses the table only. */
function preScore(state: BattleState, table: DamageTable, cfg: TurnConfig, j: JointAction): number {
  let s = 0;
  for (const a of j.actions) {
    if (a.kind !== 'move') continue;
    const mi = state.sides.me.actives[a.slot];
    if (mi === null || mi === undefined) continue;
    const t = targetClass(a.move, onPsychicTerrain(state, {side: 'me', idx: mi}));
    if (t === 'self' || t === 'side' || t === 'field' || t === 'ally') { s += 1; continue; }
    const foes = a.target.kind === 'foe'
      ? ([state.sides.opp.actives[a.target.slot]].filter(x => x !== null && x !== undefined) as number[])
      : live(state, 'opp');
    const spread = a.target.kind === 'spreadFoes' || a.target.kind === 'spreadAll';
    for (const o of foes) {
      if (state.sides.opp.team[o].fainted) continue;
      const d = table.mine(mi, a.move, o, {targets: spread && foes.length > 1 ? 2 : 1, mega: a.mega});
      s += cfg.value.hp * Math.min(d.meanPct, state.sides.opp.team[o].hpPct) + cfg.value.ko * d.koProb;
    }
  }
  return s;
}

function weightsFor(state: BattleState, cfg: TurnConfig): Posterior {
  const tracked = state.levels?.posterior;
  const mode = cfg.mode;
  if (mode.kind === 'fixed') return {beginner: 0, intermediate: 0, advanced: 0, [mode.level]: 1} as Posterior;
  return effectiveLevels(tracked ?? cfg.prior, cfg);
}

function targetText(state: BattleState, a: Action): string | undefined {
  if (a.kind !== 'move') return undefined;
  if (a.target.kind === 'spreadFoes') return 'both foes';
  if (a.target.kind === 'spreadAll') return 'all adjacent';
  if (a.target.kind === 'foe') {
    const i = state.sides.opp.actives[a.target.slot];
    return i === null || i === undefined ? undefined : plain(currentForme(state.sides.opp.team[i]));
  }
  return undefined;
}

/**
 * Depth-1 expectimax over my joint actions against the opponent joint distribution.
 * Pure and deterministic. Never throws on game input.
 */
export function advise(state: BattleState, opts: TurnOptions = {}): SearchResult {
  const resolved = resolveTurnConfig(opts);
  const cfg = resolved.config;
  const warnings: TurnWarning[] = [...resolved.warnings];
  const c0 = calcStats();
  const empty = (w: TurnWarning[]): SearchResult => ({
    top: [], ranked: [], opponent: {posterior: cfg.prior, mode: cfg.mode, byLevel: {}},
    stats: {myJoints: 0, oppJoints: 0, pairs: 0, truncated: false, tableEntries: 0, calcCalls: 0, calcComputed: 0}, warnings: w,
  });
  if (!live(state, 'me').length || !live(state, 'opp').length) {
    return empty([...warnings, {code: 'NoDecision', message: 'no live active Pokémon on one side'}]);
  }
  let st = state;
  if (!st.inference) {
    const r = initInference(st, opts.infer);
    st = {...st, inference: r.inference};
    warnings.push(...r.warnings);
  }
  const view = withTopCandidates(st, cfg.search.candidateMass, cfg.search.maxCandidates);
  const table = new DamageTable(view, cfg);
  const order = orderCtx(view, cfg, table.baseField);
  const rc: ResolveCtx = {state: view, cfg, table, order};

  const weights = weightsFor(st, cfg);
  const used: Level[] = LEVELS.filter(l => cfg.levels[l].implemented && (cfg.mode.kind === 'worstCase' || weights[l] > 0));
  const dists: Partial<Record<Level, OppJointProb[]>> = {};
  const infoByKey = new Map<string, [OppActionInfo, OppActionInfo]>();
  const union = new Map<string, OppJointProb['joint']>();
  for (const l of used) {
    const pol = oppPolicy(view, l, cfg, table);
    dists[l] = pol.top;
    for (const [k, v] of pol.info) if (!infoByKey.has(k)) infoByKey.set(k, v);
    for (const e of pol.top) if (!union.has(e.joint.key)) union.set(e.joint.key, e.joint);
  }
  const oppKeys = [...union.keys()].sort();

  const joints = legalJoints(view, cfg, warnings)
    .map(j => ({j, s: preScore(view, table, cfg, j)}))
    .sort((a, b) => b.s - a.s || (a.j.key < b.j.key ? -1 : a.j.key > b.j.key ? 1 : 0))
    .slice(0, cfg.search.maxMyJoints)
    .map(x => x.j);

  const memo = new Map<string, PairOutcome>();
  let pairs = 0, truncated = false;
  const outcomeOf = (j: JointAction, ok: string): PairOutcome => {
    const k = `${j.key}#${ok}`;
    let o = memo.get(k);
    if (!o) {
      o = resolvePair(rc, j, infoByKey.get(ok) as [OppActionInfo, OppActionInfo]);
      memo.set(k, o);
      pairs++;
    }
    return o;
  };

  const evaluated: {j: JointAction; ev: number; byLevel: Partial<Record<Level, number>>}[] = [];
  for (const j of joints) {
    const need = oppKeys.filter(ok => !memo.has(`${j.key}#${ok}`)).length;
    if (pairs + need > cfg.search.maxPairs) {
      if (!truncated) warnings.push({code: 'SearchTruncated', message: `pair cap ${cfg.search.maxPairs} reached`});
      truncated = true;
      continue;
    }
    const v = new Map<string, number>();
    for (const ok of oppKeys) v.set(ok, valueOf(outcomeOf(j, ok), cfg.value));
    evaluated.push({j, ...aggregate(v, used, dists, weights, cfg.mode)});
  }
  const kept = opts.keepOutcomes ? {
    joints: evaluated.map(e => e.j), oppKeys, used, dists, weights, mode: cfg.mode, value: cfg.value,
    pairs: evaluated.map(e => oppKeys.map(ok => outcomeOf(e.j, ok))),
  } : undefined;
  evaluated.sort((a, b) => byEvThenKey({key: a.j.key, ev: a.ev}, {key: b.j.key, ev: b.ev}));

  const mixFor = (j: JointAction): MixEntry[] => {
    const p = new Map<string, number>();
    for (const l of used) for (const e of dists[l] ?? []) p.set(e.joint.key, (p.get(e.joint.key) ?? 0) + weights[l] * e.p);
    return oppKeys.filter(k => (p.get(k) ?? 0) > 0).map(k => ({
      key: k, p: p.get(k) as number, info: infoByKey.get(k) as [OppActionInfo, OppActionInfo], outcome: outcomeOf(j, k),
    }));
  };

  const top: Recommendation[] = evaluated.slice(0, 3).map(({j, ev, byLevel}) => {
    const mix = mixFor(j);
    const parts = SLOTS.map((slot): RecommendationPart => {
      const a = j.actions[slot];
      const mi = view.sides.me.actives[slot];
      const part: RecommendationPart = {
        slot, species: mi === null || mi === undefined ? '' : plain(currentForme(view.sides.me.team[mi])),
        action: a, label: actionLabel(view, a), target: targetText(view, a),
      };
      if (a.kind === 'move' && mi !== null && mi !== undefined && targetClass(a.move, onPsychicTerrain(state, {side: 'me', idx: mi})) !== 'self' && !['side', 'field', 'ally'].includes(targetClass(a.move, onPsychicTerrain(state, {side: 'me', idx: mi})))) {
        const spread = a.target.kind === 'spreadFoes' || a.target.kind === 'spreadAll';
        const foes = a.target.kind === 'foe' ? [a.target.slot] : SLOTS.filter(s => view.sides.opp.actives[s] !== null && view.sides.opp.actives[s] !== undefined);
        let lo = Infinity, hi = 0, kLow = 0, kHigh = 0, any = false;
        for (const fs of foes) {
          const oi = view.sides.opp.actives[fs];
          if (oi === null || oi === undefined || view.sides.opp.team[oi].fainted) continue;
          const d = table.mine(mi, a.move, oi, {targets: spread && foes.length > 1 ? 2 : 1, mega: a.mega});
          lo = Math.min(lo, d.minPct); hi = Math.max(hi, d.maxPct);
          kHigh = Math.max(kHigh, d.koProb);
          kLow = Math.max(kLow, mix.reduce((s, e) => s + e.p * e.outcome.koOpp[fs], 0));
          any = true;
        }
        if (any && moveId(a.move) !== '') {
          part.dmgPct = [Math.round(lo), Math.round(hi)];
          const kl = Math.round(100 * kLow), kh = Math.max(kl, Math.round(100 * kHigh));
          part.koPct = [kl, kh];
        }
      }
      return part;
    }) as [RecommendationPart, RecommendationPart];
    const risk = riskNote(rc, j, mix);
    return {joint: j, key: j.key, ev, evByLevel: byLevel, parts, ...(risk ? {risk} : {})};
  });

  const c1 = calcStats();
  return {
    top,
    ranked: evaluated.map(e => ({key: e.j.key, ev: e.ev})),
    opponent: {posterior: weights, mode: cfg.mode, byLevel: dists},
    stats: {
      myJoints: joints.length, oppJoints: oppKeys.length, pairs, truncated, tableEntries: table.entries,
      calcCalls: c1.calls - c0.calls, calcComputed: c1.computed - c0.computed,
    },
    warnings,
    ...(kept ? {outcomes: kept} : {}),
  };
}
