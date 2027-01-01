import {expectedDamage, moveProbs, outspeedProb} from '../infer/query';
import {currentForme} from '../state/select';
import type {BattleState, MonState, Slot} from '../state/types';
import {FLINCH_IMMUNE, STALL_MOVES, moveId, targetClass} from './movedata';
import type {OppActionInfo} from './opponent';
import {oppAbilities} from './oppability';
import {onPsychicTerrain, protectSuccess} from './order';
import {resolvePair, type PairOutcome, type ResolveCtx} from './resolve';
import {valueOf} from './value';
import type {JointAction, RiskNote} from './types';

export interface MixEntry {key: string; p: number; info: [OppActionInfo, OppActionInfo]; outcome: PairOutcome}

const plain = (state: BattleState, side: 'me' | 'opp', idx: number): string => currentForme(state.sides[side].team[idx]).replace(/-Mega(-[XYZ])?$/, '');
const pct = (p: number): number => Math.round(p * 100);
const SLOTS: readonly Slot[] = [0, 1];

/** Same species with only the candidates that pass `pred`, renormalized. Undefined when none pass. */
function onlyCandidates(state: BattleState, idx: number, pred: (item: string | undefined) => boolean): BattleState | undefined {
  const inf = state.inference;
  const m = inf?.opp[idx];
  if (!inf || !m) return undefined;
  const kept = m.candidates.filter(c => pred(c.item));
  const tot = kept.reduce((a, c) => a + c.w, 0);
  if (!kept.length || tot <= 0) return undefined;
  const opp = inf.opp.map((x, i) => (i === idx ? {...x, candidates: kept.map(c => ({...c, w: c.w / tot}))} : x));
  return {...state, inference: {...inf, opp}};
}

/** What every risk rule reads. */
export interface RiskContext {
  rc: ResolveCtx;
  my: JointAction;
  mix: readonly MixEntry[];
  /** The most likely opponent joint in `mix`. */
  top: MixEntry;
  oppActives: {slot: Slot; idx: number}[];
  myMon: (slot: Slot) => {idx: number; mon: MonState} | undefined;
  /** Rough value of one of my attacks into the foes, in HP% points. */
  attackValue: (slot: Slot) => number;
}

/** One rule gives its notes, possibly none. The order of `RISK_RULES` breaks ties. */
export type RiskRule = (c: RiskContext) => RiskNote[];

/** The shared inputs of the rules, or undefined with an empty `mix`. */
export function riskContext(rc: ResolveCtx, my: JointAction, mix: readonly MixEntry[]): RiskContext | undefined {
  if (!mix.length) return undefined;
  const {state, cfg, table} = rc;
  const w = cfg.value;
  const top = mix.reduce((a, b) => (b.p > a.p ? b : a));
  const myMon = (slot: Slot) => {
    const i = state.sides.me.actives[slot];
    return i === null || i === undefined ? undefined : {idx: i, mon: state.sides.me.team[i]};
  };
  const oppActives = SLOTS.flatMap(s => { const i = state.sides.opp.actives[s]; return i === null || i === undefined || state.sides.opp.team[i].fainted ? [] : [{slot: s, idx: i}]; });
  const attackValue = (slot: Slot): number => {
    const a = my.actions[slot], m = myMon(slot);
    if (a.kind !== 'move' || !m) return 0;
    const spread = a.target.kind === 'spreadFoes' || a.target.kind === 'spreadAll';
    let v = 0;
    for (const o of oppActives) {
      if (a.target.kind === 'foe' && a.target.slot !== o.slot) continue;
      const d = table.mine(m.idx, a.move, o.idx, {targets: spread ? 2 : 1, mega: a.mega});
      v += w.hp * Math.min(d.meanPct, state.sides.opp.team[o.idx].hpPct) + w.ko * d.koProb;
    }
    return v;
  };
  return {rc, my, mix, top, oppActives, myMon, attackValue};
}

/** Rule 1: Wide Guard. */
const wideGuard: RiskRule = ({rc: {state}, my, oppActives, attackValue}) => {
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || targetClass(a.move, state.sides.me.actives[slot] != null && onPsychicTerrain(state, {side: 'me', idx: state.sides.me.actives[slot]!})) !== 'spreadFoes') continue;
    for (const o of oppActives) {
      const p = Math.min(1, moveProbs(state, o.idx)['Wide Guard'] ?? 0);
      if (p >= 0.15) notes.push({code: 'WideGuard', text: `Loses to Wide Guard (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * attackValue(slot)});
    }
  }
  return notes;
};

/** Rule 2: Outsped if Scarf. */
const outspedIfScarf: RiskRule = ({rc, my, top, oppActives, myMon, attackValue}) => {
  const {state, cfg} = rc;
  const notes: RiskNote[] = [];
  if (top.outcome.flags.koNeedsOutspeed) {
    for (const o of oppActives) for (const slot of SLOTS) {
      const m = myMon(slot);
      if (!m || my.actions[slot].kind !== 'move') continue;
      const all = outspeedProb(state, o.idx, {side: 'me', idx: m.idx}, {forms: cfg.view, field: rc.order.field}).oppFirst;
      const sc = onlyCandidates(state, o.idx, it => /choice scarf/i.test(it ?? ''));
      const ps = (state.inference?.opp[o.idx]?.candidates ?? []).filter(c => /choice scarf/i.test(c.item ?? '')).reduce((a, c) => a + c.w, 0);
      if (!sc || all < 0.05 || all > 0.6) continue;
      const first = outspeedProb(sc, o.idx, {side: 'me', idx: m.idx}, {forms: cfg.view, field: rc.order.field}).oppFirst;
      if (ps * first / all >= 0.5) notes.push({code: 'OutspedIfScarf', text: `Outsped if Scarf (${plain(state, 'opp', o.idx)} ${pct(ps)}%)`, evLoss: ps * attackValue(slot)});
    }
  }
  return notes;
};

/** Rule 3: Protect fails. */
const protectFails: RiskRule = ({rc, my, top, myMon}) => {
  const {state, cfg} = rc;
  const w = cfg.value;
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const a = my.actions[slot], m = myMon(slot);
    if (a.kind !== 'move' || !m || !STALL_MOVES.has(moveId(a.move)) || moveId(a.move) === 'endure' || m.mon.protectStreak < 1) continue;
    const fail = 1 - protectSuccess(m.mon.protectStreak);
    const team = state.sides.me.team.map((x, i) => (i === m.idx ? {...x, protectStreak: 0} : x));
    const fresh = resolvePair({...rc, state: {...state, sides: {...state.sides, me: {...state.sides.me, team}}}}, my, top.info);
    notes.push({code: 'ProtectFail', text: `Protect fails ${pct(fail)}%; a fail resets the chance`, evLoss: Math.max(0, valueOf(fresh, w) - valueOf(top.outcome, w))});
  }
  return notes;
};

/** Rule 4: Redirected. */
const redirected: RiskRule = ({rc: {state}, my, mix, top, oppActives, attackValue}) => {
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || a.target.kind !== 'foe') continue;
    for (const o of oppActives) {
      let p = 0;
      for (const e of mix) { const x = e.info[o.slot].action; if (x.kind === 'move' && /^(followme|ragepowder)$/.test(moveId(x.move))) p += e.p; }
      if (p >= 0.15) notes.push({code: 'Redirected', text: `Redirected by ${/rage/i.test(moveId(top.info[o.slot].kind === 'move' ? (top.info[o.slot].action as {move: string}).move : '')) ? 'Rage Powder' : 'Follow Me'} (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * attackValue(slot)});
    }
  }
  return notes;
};

/** Rule 5: KO'd before moving. */
const koFirst: RiskRule = ({rc: {state}, my, top, myMon, attackValue}) => {
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const m = myMon(slot);
    const k = top.outcome.koBefore.me[slot];
    if (m && my.actions[slot].kind === 'move' && k >= 0.25) notes.push({code: 'KOdFirst', text: `${plain(state, 'me', m.idx)} KO'd before moving ${pct(k)}%`, evLoss: k * attackValue(slot)});
  }
  return notes;
};

/** Rule 6: Fake Out blocked. */
const fakeOutBlocked: RiskRule = ({rc, my, oppActives, attackValue}) => {
  const {state} = rc;
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || moveId(a.move) !== 'fakeout' || a.target.kind !== 'foe') continue;
    const o = oppActives.find(x => x.slot === (a.target as {slot: Slot}).slot);
    if (!o) continue;
    const ap = oppAbilities(state, o.idx, 1);
    let p = 0;
    for (const n of FLINCH_IMMUNE) p += ap[n] ?? 0;
    if (p >= 0.15) notes.push({code: 'FakeOutBlocked', text: `Fake Out blocked by Inner Focus (${plain(state, 'opp', o.idx)} ${pct(Math.min(1, p))}%)`, evLoss: p * (attackValue(slot) + 10)});
    else if (/psychic/i.test(rc.order.field.terrain ?? '')) notes.push({code: 'FakeOutBlocked', text: 'Fake Out fails in Psychic Terrain', evLoss: attackValue(slot) + 10});
  }
  return notes;
};

/** Rule 7: Feint. */
const feint: RiskRule = ({rc: {state}, my, oppActives, myMon}) => {
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const a = my.actions[slot], m = myMon(slot);
    if (a.kind !== 'move' || !m || !(STALL_MOVES.has(moveId(a.move)) || /^(wideguard|quickguard)$/.test(moveId(a.move)))) continue;
    for (const o of oppActives) {
      const p = Math.min(1, moveProbs(state, o.idx)['Feint'] ?? 0);
      if (p >= 0.15) notes.push({code: 'FeintRisk', text: `Feint breaks Protect (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * 10});
    }
  }
  return notes;
};

/** Rule 8: A crit KOs. */
const critRisk: RiskRule = ({rc: {state, cfg}, top, myMon}) => {
  const w = cfg.value;
  const notes: RiskNote[] = [];
  for (const slot of SLOTS) {
    const m = myMon(slot);
    if (!m) continue;
    const left = m.mon.hpPct - top.outcome.taken[slot];
    if (left >= 10 || m.mon.hpPct <= 0) continue;
    for (const e of top.info) {
      const x = e.action;
      if (x.kind !== 'move') continue;
      const hitsMe = x.target.kind === 'spreadFoes' || x.target.kind === 'spreadAll' || (x.target.kind === 'foe' && x.target.slot === slot);
      if (!hitsMe) continue;
      const base = expectedDamage(state, {side: 'opp', idx: x.idx}, x.move, {side: 'me', idx: m.idx}, {forms: cfg.view});
      const crit = expectedDamage(state, {side: 'opp', idx: x.idx}, x.move, {side: 'me', idx: m.idx}, {forms: cfg.view, isCrit: true});
      if (base.koProb < 0.5 && crit.koProb >= 0.5) notes.push({code: 'CritRisk', text: `A crit KOs ${plain(state, 'me', m.idx)}`, evLoss: (1 / 24) * (w.ko + m.mon.hpPct)});
    }
  }
  return notes;
};

export const RISK_RULES: readonly RiskRule[] = [wideGuard, outspedIfScarf, protectFails, redirected, koFirst, fakeOutBlocked, feint, critRisk];

/** The note with the largest EV loss; ties go to the earlier note. */
export function pickNote(notes: readonly RiskNote[]): RiskNote | undefined {
  if (!notes.length) return undefined;
  let best = notes[0];
  for (const n of notes) if (n.evLoss > best.evLoss + 1e-12) best = n;
  return best;
}

/** One risk note for a recommendation: the rule with the largest EV loss (ties go in rule order). */
export function riskNote(rc: ResolveCtx, my: JointAction, mix: readonly MixEntry[]): RiskNote | undefined {
  const c = riskContext(rc, my, mix);
  return c && pickNote(RISK_RULES.flatMap(rule => rule(c)));
}
