/**
 * The turn search as a job that runs in units, for a caller that must not block: depth-1 expectimax over my joint actions
 * against the opponent joint distribution. The core has no clock, so the caller loops `step(1)` on its own time budget.
 * `advise` runs one job to the end.
 */
import {calcStats} from '../calc';
import {initInference} from '../infer/update';
import {currentForme} from '../state/select';
import type {BattleState, Slot} from '../state/types';
import {legalJoints, actionLabel} from './actions';
import {resolveTurnConfig} from './config';
import {effectiveLevels} from './levels';
import {moveId, targetClass} from './movedata';
import {oppPolicy, policyPrefetch, recordingTable, runPrefetch, topOf, type OppActionInfo, type PrefetchTask} from './opponent';
import {onPsychicTerrain, orderCtx} from './order';
import {aggregate, byEvThenKey, type SearchOutcomes} from './rescore';
import {resolvePair, type PairOutcome, type ResolveCtx} from './resolve';
import {RISK_RULES, pickNote, riskContext, type MixEntry, type RiskContext} from './risk';
import {DamageTable} from './table';
import {
  LEVELS, type Action, type FirstCaps, type JointAction, type Level, type OppJointProb, type Posterior, type Recommendation,
  type RecommendationPart, type RiskNote, type SearchResult, type TurnConfig, type TurnJob, type TurnJobOptions, type TurnJobPhase,
  type TurnJobProgress, type TurnWarning,
} from './types';
import {valueOf} from './value';
import {withTopCandidates} from './view';

const SLOTS: readonly Slot[] = [0, 1];
/** Joints scored in one unit. */
const SCORE_CHUNK = 20;
const TOP = 3;
const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');
const live = (state: BattleState, side: 'me' | 'opp'): number[] =>
  SLOTS.flatMap(s => { const i = state.sides[side].actives[s]; return i === null || i === undefined || state.sides[side].team[i].fainted ? [] : [i]; });

/** Cheap score for ordering my joints before the pair search. Uses the table only. */
export function preScore(state: BattleState, table: DamageTable, cfg: TurnConfig, j: JointAction): number {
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

/** Every DamageTable call `preScore` makes over `joints`. Each action is scored alone, with a pass beside it. */
export function preScorePrefetch(state: BattleState, table: DamageTable, cfg: TurnConfig, joints: readonly JointAction[]): PrefetchTask[] {
  const actions = new Set<Action>();
  for (const j of joints) for (const a of j.actions) actions.add(a);
  const tasks: PrefetchTask[] = [];
  const recorder = recordingTable(table, tasks);
  for (const a of actions) preScore(state, recorder, cfg, {actions: [a, {kind: 'pass', slot: a.slot}], key: ''});
  return tasks;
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

/** The two parts of a recommendation: labels, and the damage and KO range of each attack. `state` is the job's input. */
function partsOf(state: BattleState, view: BattleState, table: DamageTable, j: JointAction, mix: readonly MixEntry[]): [RecommendationPart, RecommendationPart] {
  return SLOTS.map((slot): RecommendationPart => {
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
}

/** The caps of the first answer. A key or value that cannot be used is left out and adds a `BadConfig` warning. */
function firstCaps(given: unknown, warnings: TurnWarning[]): FirstCaps | undefined {
  if (given === undefined || given === null) return undefined;
  const bad = (path: string, why: string) => warnings.push({code: 'BadConfig', message: `${path}: ${why}; ignored`});
  if (typeof given !== 'object' || Array.isArray(given)) { bad('first', 'not an object'); return undefined; }
  const out: FirstCaps = {};
  for (const [k, v] of Object.entries(given)) {
    if (k !== 'maxMyJoints' && k !== 'oppTopK' && k !== 'maxPairs') bad(`first.${k}`, 'unknown key');
    else if (v === undefined) continue;
    else if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) bad(`first.${k}`, `${String(v)} is not a non-negative finite number`);
    else out[k] = v;
  }
  return out;
}

/** What `setup` builds and every later phase reads. */
interface Base {
  cfg: TurnConfig;
  view: BattleState;
  table: DamageTable;
  rc: ResolveCtx;
  weights: Posterior;
  used: Level[];
  first?: FirstCaps;
  warnings: TurnWarning[];
}

/** One search over the shared pair memo: which joints it evaluates against which opponent joints. */
interface Search {
  dists: Partial<Record<Level, OppJointProb[]>>;
  oppKeys: string[];
  myJoints: number;
  evaluated: JointAction[];
  /** Its distinct pairs, in the order `advise` first meets them. */
  pairs: {j: JointAction; ok: string; key: string}[];
  truncated: boolean;
  warnings: TurnWarning[];
}

/**
 * Which of `joints` a search evaluates under its pair cap. This runs before any pair does, so the order in which the pairs
 * run cannot change the answer.
 */
function planSearch(
  joints: readonly JointAction[], dists: Search['dists'], used: readonly Level[], maxPairs: number, warnings: TurnWarning[],
): Search {
  const keys = new Set<string>();
  for (const l of used) for (const e of dists[l] ?? []) keys.add(e.joint.key);
  const oppKeys = [...keys].sort();
  const seen = new Set<string>();
  const s: Search = {dists, oppKeys, myJoints: joints.length, evaluated: [], pairs: [], truncated: false, warnings: [...warnings]};
  for (const j of joints) {
    const need = oppKeys.filter(ok => !seen.has(`${j.key}#${ok}`)).length;
    if (s.pairs.length + need > maxPairs) {
      if (!s.truncated) s.warnings.push({code: 'SearchTruncated', message: `pair cap ${maxPairs} reached`});
      s.truncated = true;
      continue;
    }
    for (const ok of oppKeys) {
      const key = `${j.key}#${ok}`;
      if (!seen.has(key)) { seen.add(key); s.pairs.push({j, ok, key}); }
    }
    s.evaluated.push(j);
  }
  return s;
}

/** An answer being built: rank, then per recommendation its parts, each risk rule and the pick, then the result. */
interface Answer {
  search: Search;
  ranked?: {j: JointAction; ev: number; byLevel: Partial<Record<Level, number>>}[];
  kept?: SearchOutcomes;
  top: Recommendation[];
  /** 0: parts and mix. 1 to the number of rules: that rule. After that: pick the note. */
  stage: number;
  open?: {parts: [RecommendationPart, RecommendationPart]; risk?: RiskContext; notes: RiskNote[]};
}

/** A job for one decision. It does no work here: all of it is in `step`. */
export function createTurnJob(state: BattleState, opts: TurnJobOptions = {}): TurnJob {
  let phase: TurnJobPhase = 'setup';
  let units = 0;
  /** Position in the list the current phase walks. */
  let cursor = 0;
  let base: Base;
  let provisional: SearchResult | undefined;
  let result: SearchResult | undefined;

  // policy
  let level = 0;
  let tasks: PrefetchTask[] | undefined;
  const full: Partial<Record<Level, OppJointProb[]>> = {};
  const infoByKey = new Map<string, [OppActionInfo, OppActionInfo]>();
  // joints
  let jointStep: 'list' | 'prefetch' | 'score' | 'sort' = 'list';
  let joints: JointAction[] = [];
  const scored: {j: JointAction; s: number}[] = [];
  // pairs and answers
  let firstSearch: Search | undefined;
  let fullSearch: Search;
  const memo = new Map<string, PairOutcome>();
  let fullKeys = new Set<string>();
  let pairsDone = 0;
  let pending: Search['pairs'] = [];
  let answer: Answer;

  // calc counters: the sum of what moved during the steps, so that other work between steps is not counted.
  let spent = {calls: 0, computed: 0};
  let mark = calcStats();
  const calcs = () => {
    const now = calcStats();
    return {calls: spent.calls + now.calls - mark.calls, computed: spent.computed + now.computed - mark.computed};
  };

  const outcomeOf = (j: JointAction, ok: string): PairOutcome => memo.get(`${j.key}#${ok}`) as PairOutcome;

  const enterAnswer = (next: 'firstAnswer' | 'fullAnswer', search: Search) => {
    phase = next;
    answer = {search, top: [], stage: 0};
  };
  /** Start the pairs of a search that are not in the memo yet. With none, go straight to its answer. */
  const enterPairs = (next: 'firstPairs' | 'fullPairs') => {
    const search = next === 'firstPairs' ? firstSearch! : fullSearch;
    pending = search.pairs.filter(p => !memo.has(p.key));
    cursor = 0;
    if (pending.length) phase = next;
    else enterAnswer(next === 'firstPairs' ? 'firstAnswer' : 'fullAnswer', search);
  };

  const setup = () => {
    const resolved = resolveTurnConfig(opts);
    const cfg = resolved.config;
    const warnings: TurnWarning[] = [...resolved.warnings];
    const first = firstCaps(opts.first, warnings);
    if (!live(state, 'me').length || !live(state, 'opp').length) {
      result = {
        top: [], ranked: [], opponent: {posterior: cfg.prior, mode: cfg.mode, byLevel: {}},
        stats: {myJoints: 0, oppJoints: 0, pairs: 0, truncated: false, tableEntries: 0, calcCalls: 0, calcComputed: 0},
        warnings: [...warnings, {code: 'NoDecision', message: 'no live active Pokémon on one side'}],
      };
      phase = 'done';
      return;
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
    const weights = weightsFor(st, cfg);
    const used: Level[] = LEVELS.filter(l => cfg.levels[l].implemented && (cfg.mode.kind === 'worstCase' || weights[l] > 0));
    base = {cfg, view, table, rc: {state: view, cfg, table, order}, weights, used, first, warnings};
    phase = used.length ? 'policy' : 'joints';
  };

  /** Per level: list its table calls, make one per unit, then run the policy on the filled table. */
  const policy = () => {
    const {view, cfg, table, used} = base;
    const l = used[level];
    if (!tasks) {
      tasks = policyPrefetch(view, l, cfg, table);
      cursor = 0;
    } else if (cursor < tasks.length) {
      runPrefetch(table, tasks[cursor++]);
    } else {
      const pol = oppPolicy(view, l, cfg, table);
      full[l] = pol.full;
      for (const [k, v] of pol.info) if (!infoByKey.has(k)) infoByKey.set(k, v);
      tasks = undefined;
      if (++level === used.length) phase = 'joints';
    }
  };

  const orderJoints = () => {
    const {view, cfg, table, used, first, warnings} = base;
    if (jointStep === 'list') {
      joints = legalJoints(view, cfg, warnings);
      jointStep = 'prefetch';
    } else if (jointStep === 'prefetch') {
      if (!tasks) {
        tasks = preScorePrefetch(view, table, cfg, joints);
        cursor = 0;
      } else runPrefetch(table, tasks[cursor++]);
      if (cursor >= tasks.length) { tasks = undefined; cursor = 0; jointStep = 'score'; }
    } else if (jointStep === 'score') {
      for (const j of joints.slice(cursor, cursor + SCORE_CHUNK)) scored.push({j, s: preScore(view, table, cfg, j)});
      cursor += SCORE_CHUNK;
      if (cursor >= joints.length) jointStep = 'sort';
    } else {
      const sorted = scored.sort((a, b) => b.s - a.s || (a.j.key < b.j.key ? -1 : a.j.key > b.j.key ? 1 : 0)).map(x => x.j);
      const plan = (maxMyJoints: number, oppTopK: number, maxPairs: number): Search => {
        const dists: Search['dists'] = {};
        for (const l of used) dists[l] = topOf(full[l]!, oppTopK);
        return planSearch(sorted.slice(0, maxMyJoints), dists, used, maxPairs, warnings);
      };
      const {maxMyJoints, oppTopK, maxPairs} = cfg.search;
      fullSearch = plan(maxMyJoints, oppTopK, maxPairs);
      fullKeys = new Set(fullSearch.pairs.map(p => p.key));
      if (first) {
        firstSearch = plan(first.maxMyJoints ?? maxMyJoints, first.oppTopK ?? oppTopK, first.maxPairs ?? maxPairs);
        enterPairs('firstPairs');
      } else enterPairs('fullPairs');
    }
  };

  const pair = (search: Search, next: 'firstAnswer' | 'fullAnswer') => {
    const {j, ok, key} = pending[cursor++];
    memo.set(key, resolvePair(base.rc, j, infoByKey.get(ok) as [OppActionInfo, OppActionInfo]));
    if (fullKeys.has(key)) pairsDone++;
    if (cursor === pending.length) enterAnswer(next, search);
  };

  /** One unit of the current answer. Returns the result after the last one. */
  const answerUnit = (): SearchResult | undefined => {
    const {cfg, view, table, rc, weights, used} = base;
    const {dists, oppKeys, evaluated, pairs, myJoints, truncated, warnings} = answer.search;
    if (!answer.ranked) {
      const ranked = evaluated.map(j => {
        const v = new Map<string, number>();
        for (const ok of oppKeys) v.set(ok, valueOf(outcomeOf(j, ok), cfg.value));
        return {j, ...aggregate(v, used, dists, weights, cfg.mode)};
      });
      if (opts.keepOutcomes) {
        answer.kept = {
          joints: ranked.map(e => e.j), oppKeys, used, dists, weights, mode: cfg.mode, value: cfg.value,
          pairs: ranked.map(e => oppKeys.map(ok => outcomeOf(e.j, ok))),
        };
      }
      answer.ranked = ranked.sort((a, b) => byEvThenKey({key: a.j.key, ev: a.ev}, {key: b.j.key, ev: b.ev}));
      return undefined;
    }
    const at = answer.top.length;
    if (at < Math.min(TOP, answer.ranked.length)) {
      const {j, ev, byLevel} = answer.ranked[at];
      const open = answer.open;
      if (!open) {
        const p = new Map<string, number>();
        for (const l of used) for (const e of dists[l] ?? []) p.set(e.joint.key, (p.get(e.joint.key) ?? 0) + weights[l] * e.p);
        const mix: MixEntry[] = oppKeys.filter(k => (p.get(k) ?? 0) > 0).map(k => ({
          key: k, p: p.get(k) as number, info: infoByKey.get(k) as [OppActionInfo, OppActionInfo], outcome: outcomeOf(j, k),
        }));
        answer.open = {parts: partsOf(state, view, table, j, mix), risk: riskContext(rc, j, mix), notes: []};
        answer.stage = 1;
      } else if (open.risk && answer.stage <= RISK_RULES.length) {
        open.notes.push(...RISK_RULES[answer.stage - 1](open.risk));
        answer.stage++;
      } else {
        const risk = pickNote(open.notes);
        answer.top.push({joint: j, key: j.key, ev, evByLevel: byLevel, parts: open.parts, ...(risk ? {risk} : {})});
        answer.open = undefined;
        answer.stage = 0;
      }
      return undefined;
    }
    const c = calcs();
    return {
      top: answer.top,
      ranked: answer.ranked.map(e => ({key: e.j.key, ev: e.ev})),
      opponent: {posterior: weights, mode: cfg.mode, byLevel: dists},
      stats: {
        myJoints, oppJoints: oppKeys.length, pairs: pairs.length, truncated, tableEntries: table.entries,
        calcCalls: c.calls, calcComputed: c.computed,
      },
      warnings,
      ...(answer.kept ? {outcomes: answer.kept} : {}),
    };
  };

  const unit = () => {
    switch (phase) {
      case 'setup': setup(); break;
      case 'policy': policy(); break;
      case 'joints': orderJoints(); break;
      case 'firstPairs': pair(firstSearch!, 'firstAnswer'); break;
      case 'firstAnswer': {
        const r = answerUnit();
        if (r) { provisional = {...r, provisional: true}; enterPairs('fullPairs'); }
        break;
      }
      case 'fullPairs': pair(fullSearch, 'fullAnswer'); break;
      case 'fullAnswer': {
        const r = answerUnit();
        if (r) { result = r; phase = 'done'; }
        break;
      }
    }
  };

  const done = (): boolean => phase === 'done';
  const progress = (): TurnJobProgress => ({
    phase, units, provisionalReady: !!provisional, done: done(), pairsTotal: fullKeys.size, pairsDone,
  });

  return {
    state,
    step(maxUnits: number): TurnJobProgress {
      let left = typeof maxUnits === 'number' && maxUnits > 0 ? Math.floor(maxUnits) : 0;
      if (left > 0 && !done()) {
        mark = calcStats();
        for (; left > 0 && !done(); left--) {
          unit();
          units++;
        }
        spent = calcs();
      }
      return progress();
    },
    progress,
    provisional: () => provisional,
    result: () => result,
  };
}
