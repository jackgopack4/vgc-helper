import {lookupMove, lookupSpecies} from '../dex';
import {moveProbs} from '../infer/query';
import {moveCategory, typeEffectiveness} from '../infer/rules';
import {currentForme, toMyCalcMon} from '../state/select';
import type {BattleState, MonState, Slot} from '../state/types';
import {canMega, isCommanding, megaFormeOf, trappedByShadowTag} from './actions';
import {TURN_CONFIG} from './config';
import {
  FLINCH_IMMUNE, PRIORITY_BLOCKERS, SPEED_CONTROL, STALL_MOVES, STATUS_VALUE, moveId, targetClass,
} from './movedata';
import {hitInterval, isGrounded, onPsychicTerrain, oppPositivePriorityProb, orderCtx, protectSuccess, sumUniformTail, type OrderCtx} from './order';
import {speedGain, speedValue} from './speedcontrol';
import {DamageTable} from './table';
import type {DamageSummary} from '../infer/query';
import type {Level, LevelConfig, OppAction, OppJoint, OppJointProb, TargetRef, TurnConfig} from './types';
import {withTopCandidates} from './view';

const SLOTS: readonly Slot[] = [0, 1];

const CODE = (t: TargetRef): string =>
  t.kind === 'foe' ? `f${t.slot}` : t.kind === 'ally' ? 'a' : t.kind === 'spreadFoes' ? 'sf' : t.kind === 'spreadAll' ? 'sa' : t.kind;

/** Stable key of one opponent action: `m:<moveId>:<target>`, `s:<idx|u>` or `p`. */
export function oppActionKey(a: OppAction): string {
  return a.kind === 'pass' ? 'p' : a.kind === 'switch' ? `s:${a.to === 'unknown' ? 'u' : a.to}` : `m:${moveId(a.move)}:${CODE(a.target)}`;
}
export const oppJointKey = (a: readonly [OppAction, OppAction]): string => `${oppActionKey(a[0])}|${oppActionKey(a[1])}`;

/** One hit of an opponent attack on one of my mons. */
export interface OppHit {mySlot: Slot; myIdx: number; d: DamageSummary; hp: number}

/** An opponent action with what the policy and the resolver need to know about it. */
export interface OppActionInfo {
  action: OppAction;
  /** P(the mon has this move), or the switch weight. */
  weight: number;
  kind: 'move' | 'protect' | 'switch' | 'pass';
  hits: OppHit[];
  /** Policy score in HP% points (moves only). */
  score: number;
}

const myOccupied = (state: BattleState): {slot: Slot; idx: number; mon: MonState}[] =>
  SLOTS.flatMap(slot => {
    const idx = state.sides.me.actives[slot];
    const mon = idx === null || idx === undefined ? undefined : state.sides.me.team[idx];
    return mon && !mon.fainted ? [{slot, idx: idx!, mon}] : [];
  });

const typesOf = (mon: MonState): string[] => (lookupSpecies(currentForme(mon)) as {types?: string[]} | undefined)?.types ?? [];
const log2eff = (e: number): number => (e <= 0 ? -3 : Math.log2(e));

/** Targets a spread move hits while both of my slots are occupied. */
const spreadCount = (state: BattleState): 1 | 2 => (myOccupied(state).length >= 2 ? 2 : 1);

interface Ctx {
  state: BattleState;
  cfg: TurnConfig;
  c: LevelConfig;
  table: DamageTable;
  order: OrderCtx;
}

/** Damage of an opponent move on my mon. With `aware.myMega`, a Mega-capable mon counts as the sturdier of its two formes. */
function hitOn(x: Ctx, i: number, move: string, mine: {slot: Slot; idx: number; mon: MonState}, targets: 1 | 2): OppHit {
  let d = x.table.opp(i, move, mine.idx, {targets});
  if (x.c.aware.myMega && canMega(x.state, mine.mon)) {
    const m = x.table.opp(i, move, mine.idx, {targets, myForm: megaFormeOf(mine.mon)});
    if (m.meanPct < d.meanPct) d = m;
  }
  return {mySlot: mine.slot, myIdx: mine.idx, d, hp: mine.mon.hpPct};
}

/** The best expected damage `mine` does to the opponent's side (what a Fake Out flinch takes away). */
function flinchValue(x: Ctx, mineIdx: number): number {
  const set = x.state.sides.me.team[mineIdx]?.set;
  if (!set) return 0;
  const targets = x.state.sides.opp.actives.filter((i): i is number => i !== null && !x.state.sides.opp.team[i].fainted);
  let best = 0;
  for (const m of set.moves) {
    if (!lookupMove(m) || moveCategory(m) === 'Status') continue;
    for (const o of targets) best = Math.max(best, Math.min(x.table.mine(mineIdx, m, o, {targets: targetClass(m, onPsychicTerrain(x.state, {side: 'me', idx: mineIdx})) === 'foe' ? 1 : spreadCount(x.state)}).meanPct, x.state.sides.opp.team[o].hpPct));
  }
  return best;
}

/** Highest KO probability any of my attacks has on opponent mon `i`. */
function threatKO(x: Ctx, i: number): number {
  let best = 0;
  for (const mine of myOccupied(x.state)) {
    const set = mine.mon.set;
    if (!set) continue;
    for (const m of set.moves) {
      if (!lookupMove(m) || moveCategory(m) === 'Status') continue;
      const cls = targetClass(m, onPsychicTerrain(x.state, {side: 'me', idx: mine.idx}));
      if (cls !== 'foe' && cls !== 'spreadFoes' && cls !== 'spreadAll') continue;
      best = Math.max(best, x.table.mine(mine.idx, m, i, {targets: cls === 'foe' ? 1 : spreadCount(x.state)}).koProb);
    }
  }
  return best;
}

function listActions(x: Ctx, slot: Slot): {infos: OppActionInfo[]; hasProtect: number; protectMove?: string} {
  const {state, cfg} = x;
  const idx = state.sides.opp.actives[slot];
  const mon = idx === null || idx === undefined ? undefined : state.sides.opp.team[idx];
  if (idx === null || idx === undefined || !mon || mon.fainted || isCommanding(state, 'opp', slot)) return {infos: [{action: {kind: 'pass', slot}, weight: 1, kind: 'pass', hits: [], score: 0}], hasProtect: 0};
  const mine = myOccupied(state);
  const partnerAlive = (() => { const o = state.sides.opp.actives[slot === 0 ? 1 : 0]; return o !== null && o !== undefined && !state.sides.opp.team[o].fainted; })();
  const probs = {...moveProbs(state, idx)};
  const revealed = new Set(mon.revealed.moves.map(moveId));
  // Volatile restrictions (M7b A4): Encore locks the mon to the move it showed; Taunt and Disable remove moves.
  const vol = mon.volatiles;
  if (vol?.encore) {
    const locked = Object.keys(probs).find(m => moveId(m) === moveId(vol.encore!.move)) ?? vol.encore.move;
    for (const m of Object.keys(probs)) delete probs[m];
    probs[locked] = 1;
  }
  // M7c C10: a mon that charged a two-turn move uses it, and does not switch (the mover list below reads the flag).
  const lockedCharge = vol?.charging;
  if (lockedCharge) {
    const locked = Object.keys(probs).find(m => moveId(m) === moveId(lockedCharge.move)) ?? lockedCharge.move;
    for (const m of Object.keys(probs)) delete probs[m];
    probs[locked] = 1;
  }
  let restricted = false;
  const myImprisoned = new Set(state.sides.me.actives.flatMap(i => {
    const t = i === null ? undefined : state.sides.me.team[i];
    return t?.volatiles?.imprison && !t.fainted ? (t.set?.moves ?? []).map(moveId) : [];
  }));
  for (const m of Object.keys(probs)) {
    if ((vol?.taunt && moveCategory(m) === 'Status') || (vol?.disable && moveId(m) === moveId(vol.disable.move))) { delete probs[m]; restricted = true; }
    // M7c C6: Throat Chop blocks sound moves, Torment the move used last, and my Imprison every move my mon has.
    else if ((vol?.throatChop && (lookupMove(m) as {flags?: {sound?: number}} | undefined)?.flags?.sound)
      || (vol?.torment && mon.lastMove && moveId(m) === moveId(mon.lastMove))
      || myImprisoned.has(moveId(m))) { delete probs[m]; restricted = true; }
  }

  let hasProtect = 0, protectMove: string | undefined;
  const cand: {move: string; p: number}[] = [];
  for (const [move, p] of Object.entries(probs)) {
    if (!lookupMove(move)) continue;
    const id = moveId(move);
    if (STALL_MOVES.has(id)) { if (p > hasProtect) { hasProtect = p; protectMove = move; } continue; }
    if (p < cfg.search.minOppMoveProb && !revealed.has(id)) continue;
    if ((id === 'fakeout' || id === 'firstimpression') && mon.turnsActive > 0) continue;
    cand.push({move, p});
  }
  // Every move removed by Taunt, Disable or Encore and no Protect left: the mon uses Struggle (a 50 power typeless physical move; zero damage if the calc lacks it) (M7c C4).
  if (restricted && !cand.length && !protectMove && !Object.keys(probs).length) cand.push({move: 'Struggle', p: 1});
  cand.sort((a, b) => b.p - a.p || (a.move < b.move ? -1 : a.move > b.move ? 1 : 0));
  const infos: OppActionInfo[] = [];
  for (const {move, p} of cand.slice(0, cfg.search.maxOppMoves)) {
    const cls = targetClass(move, onPsychicTerrain(state, {side: 'opp', idx}));
    const damaging = moveCategory(move) !== 'Status';
    const push = (target: TargetRef, hits: OppHit[]) => infos.push({action: {kind: 'move', slot, idx, move, target}, weight: p, kind: 'move', hits, score: 0});
    if (cls === 'foe' || cls === 'allyOptional') {
      // The target of a charged move was fixed when it was charged, unless that slot has emptied.
      const fixed = lockedCharge?.target !== undefined && mine.some(q => q.slot === lockedCharge.target) ? lockedCharge.target : undefined;
      for (const m of mine) if (fixed === undefined || m.slot === fixed) push({kind: 'foe', slot: m.slot}, damaging ? [hitOn(x, idx, move, m, 1)] : []);
    } else if (cls === 'spreadFoes' || cls === 'spreadAll') {
      const n = spreadCount(state);
      push({kind: cls}, mine.map(m => hitOn(x, idx, move, m, n)));
    } else if (cls === 'self' || cls === 'side' || cls === 'field') push({kind: cls}, []);
    else if (cls === 'ally' && partnerAlive) push({kind: 'ally'}, []);
  }
  if (protectMove) infos.push({action: {kind: 'move', slot, idx, move: protectMove, target: {kind: 'self'}}, weight: hasProtect, kind: 'protect', hits: [], score: 0});

  const bench = state.sides.opp.team.map((m, i) => ({m, i})).filter(({m}) => m.brought && !m.fainted && !m.active);
  const trapped = !!lockedCharge || trappedByShadowTag(state, 'opp', mon);
  if (!trapped) for (const {i} of bench) infos.push({action: {kind: 'switch', slot, idx, to: i}, weight: 1, kind: 'switch', hits: [], score: 0});
  const broughtN = state.sides.opp.team.filter(m => m.brought).length;
  const unseen = state.sides.opp.team.filter(m => !m.brought && !m.fainted).length;
  if (!trapped && broughtN < 4 && unseen > 0) infos.push({action: {kind: 'switch', slot, idx, to: 'unknown'}, weight: Math.min(2, unseen), kind: 'switch', hits: [], score: 0});
  // The search never sees an empty list: a mon that can neither move nor switch passes.
  if (!infos.length) infos.push({action: {kind: 'pass', slot}, weight: 1, kind: 'pass', hits: [], score: 0});
  return {infos, hasProtect, protectMove};
}

function scoreMove(x: Ctx, info: OppActionInfo): number {
  const {c, state, cfg} = x;
  const a = info.action;
  if (a.kind !== 'move') return 0;
  const f = c.features;
  const id = moveId(a.move);
  const md = lookupMove(a.move) as {type?: string} | undefined;
  const damaging = moveCategory(a.move) !== 'Status';
  let s = 0;
  if (damaging && info.hits.length && a.target.kind !== 'ally') {
    const pPos = oppPositivePriorityProb(state, a.idx, a.move, x.table.baseField);
    // P(this level knows that the hit on my mon is blocked): the whole side's ability, or Psychic Terrain under a grounded target.
    const psychic = /psychic/i.test(x.table.baseField.terrain ?? '');
    const guarded = c.aware.abilities && myOccupied(state).some(m => PRIORITY_BLOCKERS.has(toMyCalcMon(m.mon).ability ?? ''));
    const blocked = info.hits.map(h => pPos > 0 && (guarded || (c.aware.terrain && psychic && isGrounded(state, {side: 'me', idx: h.myIdx}) > 0.5)));
    /** The part of a hit that is still worth something. */
    const worth = (i: number): number => (blocked[i] ? 1 - pPos : 1);
    info.hits.forEach((h, i) => {
      s += worth(i) * (f.damage * Math.min(h.d.meanPct, h.hp) + f.ko * h.d.koProb);
      if (f.typeEff && md?.type) s += f.typeEff * log2eff(typeEffectiveness(md.type, typesOf(state.sides.me.team[h.myIdx])));
    });
    if (blocked.some(Boolean)) s -= f.damage * 50 * pPos;
    if (id === 'fakeout') {
      const flinchBlocked = c.aware.abilities && info.hits.every(h => FLINCH_IMMUNE.has(toMyCalcMon(state.sides.me.team[h.myIdx]).ability ?? ''));
      if (flinchBlocked) s -= f.damage * 50;
      else if (f.fakeOut) s += f.fakeOut * Math.max(...info.hits.map((h, i) => worth(i) * flinchValue(x, h.myIdx)));
    }
  } else if (!damaging || a.target.kind === 'ally') {
    s += f.statusBase;
    const sv = STATUS_VALUE[id];
    if (sv && a.target.kind === 'foe') {
      const t = myOccupied(state).find(m => m.slot === (a.target as {slot: Slot}).slot);
      if (t && !t.mon.status) s += sv.value;
    }
  }
  const kind = SPEED_CONTROL[id];
  if (kind && f.speedControl) {
    const targets = kind === 'tailwind' || kind === 'trickRoom' ? undefined
      : a.target.kind === 'foe' ? myOccupied(state).filter(m => m.slot === (a.target as {slot: Slot}).slot).map(m => m.idx)
      : myOccupied(state).map(m => m.idx);
    s += f.speedControl * speedValue(kind, speedGain(x.order, 'opp', kind, targets), cfg.value);
  }
  return s;
}

/** The per-slot distribution: actions with P, summing to 1. */
function slotPolicy(x: Ctx, slot: Slot): {info: OppActionInfo; p: number}[] {
  const {infos, hasProtect} = listActions(x, slot);
  if (infos.length === 1 && infos[0].kind === 'pass') return [{info: infos[0], p: 1}];
  const c = x.c;
  const idx = (infos.find(i => i.action.kind !== 'pass')!.action as {idx: number}).idx;
  const mon = x.state.sides.opp.team[idx];
  const moves = infos.filter(i => i.kind === 'move');
  const protect = infos.find(i => i.kind === 'protect');
  const switches = infos.filter(i => i.kind === 'switch');

  let pProtect = 0;
  if (protect) {
    const base = Math.min(c.protectMax, c.protectBase + (c.features.protectThreat ? c.features.protectThreat * threatKO(x, idx) : 0));
    pProtect = base * hasProtect * protectSuccess(mon.protectStreak);
  }
  // The threat term is computed only when it has a weight, so a preset without one pays nothing for it.
  const threatened = switches.length && c.features.switchThreat ? c.features.switchThreat * threatKO(x, idx) : 0;
  const pSwitch = switches.length ? Math.min(Math.max(c.switchMax, c.switchRate), c.switchRate + threatened) : 0;
  let moveShare = 1 - pProtect - pSwitch;
  if (!moves.length) { pProtect += moveShare * (protect ? 1 : 0); moveShare = 0; }
  const out: {info: OppActionInfo; p: number}[] = [];
  if (moves.length) {
    for (const m of moves) m.score = scoreMove(x, m);
    const top = Math.max(...moves.map(m => m.score));
    const ws = moves.map(m => m.weight * Math.exp((m.score - top) / c.temperature));
    const tot = ws.reduce((a, b) => a + b, 0) || 1;
    moves.forEach((m, k) => out.push({info: m, p: moveShare * ws[k] / tot}));
  }
  if (protect) out.push({info: protect, p: pProtect});
  const sw = switches.reduce((a, b) => a + b.weight, 0) || 1;
  for (const s of switches) out.push({info: s, p: pSwitch * s.weight / sw});
  const total = out.reduce((a, b) => a + b.p, 0) || 1;
  return out.map(o => ({info: o.info, p: o.p / total})).filter(o => o.p > 0);
}

function jointTerm(x: Ctx, a: OppActionInfo, b: OppActionInfo): number {
  const f = x.c.features;
  let t = 0;
  if (f.doubleProtect && a.kind === 'protect' && b.kind === 'protect') t -= f.doubleProtect;
  if ((f.focusFire || f.overkill) && a.kind === 'move' && b.kind === 'move' && a.hits.length && b.hits.length) {
    for (const ha of a.hits) {
      const hb = b.hits.find(h => h.myIdx === ha.myIdx);
      if (!hb) continue;
      const ka = ha.d.koProb, kb = hb.d.koProb;
      if (ka < 0.5 && kb < 0.5 && f.focusFire) t += f.focusFire * sumUniformTail(ha.hp, hitInterval(ha.d), hitInterval(hb.d));
      if (f.overkill && (ka >= 0.9 || kb >= 0.9)) t -= f.overkill;
    }
  }
  return t;
}

const byChance = (a: OppJointProb, b: OppJointProb): number => b.p - a.p || (a.joint.key < b.joint.key ? -1 : a.joint.key > b.joint.key ? 1 : 0);

/**
 * The `k` plays (at least one) that the search weighs, standing for the whole of `full`, which is sorted by chance and then key.
 * The likeliest `k` pairs leave out actions that are likely alone, so the pick is by slot: `k` times, take the play whose two
 * actions still have the most of their own chance uncovered, each counted up to 1/k, and take 1/k off both. A tie goes to the
 * likelier play. Each pick weighs 1/k, so a play picked twice weighs twice. With `k` plays or fewer the list is kept as it is.
 */
export function topOf(full: readonly OppJointProb[], k: number): OppJointProb[] {
  const n = Math.max(1, Math.floor(k));
  const total = full.reduce((a, b) => a + b.p, 0) || 1;
  if (full.length <= n) return full.map(e => ({joint: e.joint, p: e.p / total}));
  const share = 1 / n;
  /** Per slot, the chance of each action that no pick covers yet. */
  const left = [new Map<string, number>(), new Map<string, number>()];
  const keys = full.map(e => e.joint.key.split('|'));
  full.forEach((e, i) => {
    for (const s of SLOTS) left[s].set(keys[i][s], (left[s].get(keys[i][s]) ?? 0) + e.p / total);
  });
  const picks = new Map<number, number>();
  for (let j = 0; j < n; j++) {
    let best = 0, most = -Infinity;
    for (let i = 0; i < full.length; i++) {
      const covers = Math.min(left[0].get(keys[i][0])!, share) + Math.min(left[1].get(keys[i][1])!, share);
      if (covers > most + 1e-12) { most = covers; best = i; }
    }
    picks.set(best, (picks.get(best) ?? 0) + 1);
    for (const s of SLOTS) left[s].set(keys[best][s], left[s].get(keys[best][s])! - share);
  }
  return [...picks].map(([i, times]) => ({joint: full[i].joint, p: times / n})).sort(byChance);
}

/** One DamageTable call, to be made ahead of the code that reads it. */
export interface PrefetchTask {kind: 'opp' | 'mine' | 'oppAlly'; args: unknown[]}

export function runPrefetch(table: DamageTable, t: PrefetchTask): void {
  (table[t.kind] as (...args: unknown[]) => unknown).apply(table, t.args);
}

const NO_DAMAGE: DamageSummary = {meanPct: 0, minPct: 0, maxPct: 0, koProb: 0, warnings: []};

/**
 * A stand-in for `table` that lists the calls made on it and calculates nothing. The code that reads the table runs
 * against it, so the list cannot differ from what that code asks for. Each distinct call is listed once.
 */
export function recordingTable(table: DamageTable, tasks: PrefetchTask[]): DamageTable {
  const seen = new Set<string>();
  const record = (kind: PrefetchTask['kind']) => (...args: unknown[]): DamageSummary => {
    const key = `${kind}${JSON.stringify(args)}`;
    if (!seen.has(key)) { seen.add(key); tasks.push({kind, args}); }
    return NO_DAMAGE;
  };
  return {baseField: table.baseField, opp: record('opp'), mine: record('mine'), oppAlly: record('oppAlly')} as unknown as DamageTable;
}

/**
 * Every DamageTable call `oppPolicy(view, level, cfg, table)` makes: the hits `listActions` builds, and the `threatKO`
 * and `flinchValue` queries under the conditions of `slotPolicy` and `scoreMove`. A call missed or added here changes
 * only speed, never a result, because the table memo is keyed by its inputs.
 */
export function policyPrefetch(view: BattleState, level: Level, cfg: TurnConfig, table: DamageTable): PrefetchTask[] {
  const tasks: PrefetchTask[] = [];
  const c = cfg.levels[level];
  const x: Ctx = {state: view, cfg, c, table: recordingTable(table, tasks), order: orderCtx(view, cfg, table.baseField)};
  for (const slot of SLOTS) {
    const {infos} = listActions(x, slot);
    const first = infos.find(i => i.action.kind !== 'pass');
    if (!first) continue;
    const idx = (first.action as {idx: number}).idx;
    const protect = infos.some(i => i.kind === 'protect');
    const switches = infos.some(i => i.kind === 'switch');
    if ((protect && c.features.protectThreat) || (switches && c.features.switchThreat)) threatKO(x, idx);
    if (!c.features.fakeOut) continue;
    for (const i of infos) {
      const a = i.action;
      if (i.kind !== 'move' || a.kind !== 'move' || moveId(a.move) !== 'fakeout' || a.target.kind === 'ally' || moveCategory(a.move) === 'Status') continue;
      for (const h of i.hits) flinchValue(x, h.myIdx);
    }
  }
  return tasks;
}

export interface OppPolicy {
  /** Every joint, p descending then key ascending. Sums to 1. */
  full: OppJointProb[];
  /** The `search.oppTopK` plays the search weighs (`topOf`). */
  top: OppJointProb[];
  /** Per-slot actions with what the resolver needs, keyed by joint key. */
  info: Map<string, [OppActionInfo, OppActionInfo]>;
}

/**
 * The opponent's joint action distribution at level `level` (beginner or intermediate). Pure and deterministic.
 * Pass `table` when `state` is already the truncated view and the table is shared with the search.
 */
export function oppPolicy(state: BattleState, level: Level, cfg: TurnConfig = TURN_CONFIG, table?: DamageTable): OppPolicy {
  const view = table ? state : withTopCandidates(state, cfg.search.candidateMass, cfg.search.maxCandidates);
  const t = table ?? new DamageTable(view, cfg);
  const x: Ctx = {state: view, cfg, c: cfg.levels[level], table: t, order: orderCtx(view, cfg, t.baseField)};
  const s0 = slotPolicy(x, 0), s1 = slotPolicy(x, 1);
  const raw: {joint: OppJoint; w: number; infos: [OppActionInfo, OppActionInfo]}[] = [];
  const logw: number[] = [];
  for (const a of s0) for (const b of s1) {
    const ax = a.info.action, bx = b.info.action;
    if (ax.kind === 'switch' && bx.kind === 'switch' && ax.to !== 'unknown' && ax.to === bx.to) continue;
    const actions: [OppAction, OppAction] = [ax, bx];
    raw.push({joint: {actions, key: oppJointKey(actions)}, w: a.p * b.p, infos: [a.info, b.info]});
    logw.push(jointTerm(x, a.info, b.info) / x.c.temperature);
  }
  const top = Math.max(...logw);
  const ws = raw.map((r, k) => r.w * Math.exp(logw[k] - top));
  const tot = ws.reduce((a, b) => a + b, 0) || 1;
  const rows = raw.map((r, k) => ({r, p: ws[k] / tot})).sort((a, b) => b.p - a.p || (a.r.joint.key < b.r.joint.key ? -1 : a.r.joint.key > b.r.joint.key ? 1 : 0));
  const full = rows.map(({r, p}) => ({joint: r.joint, p}));
  const info = new Map<string, [OppActionInfo, OppActionInfo]>();
  for (const {r} of rows) info.set(r.joint.key, r.infos);
  return {full, top: topOf(full, cfg.search.oppTopK), info};
}
