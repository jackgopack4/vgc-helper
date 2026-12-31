// Frozen copy of turn/risk.ts as of commit 34fdbca, before the stepped search. The equality tests compare against it.
// Never edit this file. Only the import paths differ from the original.
import {abilityProbs, expectedDamage, moveProbs, outspeedProb} from '../../../packages/vgc-core/src/infer/query';
import {currentForme} from '../../../packages/vgc-core/src/state/select';
import type {BattleState, Slot} from '../../../packages/vgc-core/src/state/types';
import {FLINCH_IMMUNE, STALL_MOVES, moveId, targetClass} from '../../../packages/vgc-core/src/turn/movedata';
import type {OppActionInfo} from '../../../packages/vgc-core/src/turn/opponent';
import {onPsychicTerrain, protectSuccess} from '../../../packages/vgc-core/src/turn/order';
import {resolvePair, type PairOutcome, type ResolveCtx} from '../../../packages/vgc-core/src/turn/resolve';
import {valueOf} from '../../../packages/vgc-core/src/turn/value';
import type {JointAction, RiskNote} from '../../../packages/vgc-core/src/turn/types';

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

/** One risk note for a recommendation: the rule with the largest EV loss (ties go in rule order). */
export function riskNote(rc: ResolveCtx, my: JointAction, mix: readonly MixEntry[]): RiskNote | undefined {
  if (!mix.length) return undefined;
  const {state, cfg, table} = rc;
  const w = cfg.value;
  const top = mix.reduce((a, b) => (b.p > a.p ? b : a));
  const notes: RiskNote[] = [];
  const myMon = (slot: Slot) => {
    const i = state.sides.me.actives[slot];
    return i === null || i === undefined ? undefined : {idx: i, mon: state.sides.me.team[i]};
  };
  const oppActives = SLOTS.flatMap(s => { const i = state.sides.opp.actives[s]; return i === null || i === undefined || state.sides.opp.team[i].fainted ? [] : [{slot: s, idx: i}]; });
  /** Rough value of one of my attacks into the foes, in HP% points. */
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

  // 1. Wide Guard
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || targetClass(a.move, state.sides.me.actives[slot] != null && onPsychicTerrain(state, {side: 'me', idx: state.sides.me.actives[slot]!})) !== 'spreadFoes') continue;
    for (const o of oppActives) {
      const p = Math.min(1, moveProbs(state, o.idx)['Wide Guard'] ?? 0);
      if (p >= 0.15) notes.push({code: 'WideGuard', text: `Loses to Wide Guard (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * attackValue(slot)});
    }
  }
  // 2. Outsped if Scarf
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
  // 3. Protect fails
  for (const slot of SLOTS) {
    const a = my.actions[slot], m = myMon(slot);
    if (a.kind !== 'move' || !m || !STALL_MOVES.has(moveId(a.move)) || moveId(a.move) === 'endure' || m.mon.protectStreak < 1) continue;
    const fail = 1 - protectSuccess(m.mon.protectStreak);
    const team = state.sides.me.team.map((x, i) => (i === m.idx ? {...x, protectStreak: 0} : x));
    const fresh = resolvePair({...rc, state: {...state, sides: {...state.sides, me: {...state.sides.me, team}}}}, my, top.info);
    notes.push({code: 'ProtectFail', text: `Protect fails ${pct(fail)}%; a fail resets the chance`, evLoss: Math.max(0, valueOf(fresh, w) - valueOf(top.outcome, w))});
  }
  // 4. Redirected
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || a.target.kind !== 'foe') continue;
    for (const o of oppActives) {
      let p = 0;
      for (const e of mix) { const x = e.info[o.slot].action; if (x.kind === 'move' && /^(followme|ragepowder)$/.test(moveId(x.move))) p += e.p; }
      if (p >= 0.15) notes.push({code: 'Redirected', text: `Redirected by ${/rage/i.test(moveId(top.info[o.slot].kind === 'move' ? (top.info[o.slot].action as {move: string}).move : '')) ? 'Rage Powder' : 'Follow Me'} (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * attackValue(slot)});
    }
  }
  // 5. KO'd before moving
  for (const slot of SLOTS) {
    const m = myMon(slot);
    const k = top.outcome.koBefore.me[slot];
    if (m && my.actions[slot].kind === 'move' && k >= 0.25) notes.push({code: 'KOdFirst', text: `${plain(state, 'me', m.idx)} KO'd before moving ${pct(k)}%`, evLoss: k * attackValue(slot)});
  }
  // 6. Fake Out blocked
  for (const slot of SLOTS) {
    const a = my.actions[slot];
    if (a.kind !== 'move' || moveId(a.move) !== 'fakeout' || a.target.kind !== 'foe') continue;
    const o = oppActives.find(x => x.slot === (a.target as {slot: Slot}).slot);
    if (!o) continue;
    const ap = abilityProbs(state, o.idx);
    let p = 0;
    for (const n of FLINCH_IMMUNE) p += ap[n] ?? 0;
    if (p >= 0.15) notes.push({code: 'FakeOutBlocked', text: `Fake Out blocked by Inner Focus (${plain(state, 'opp', o.idx)} ${pct(Math.min(1, p))}%)`, evLoss: p * (attackValue(slot) + 10)});
    else if (/psychic/i.test(rc.order.field.terrain ?? '')) notes.push({code: 'FakeOutBlocked', text: 'Fake Out fails in Psychic Terrain', evLoss: attackValue(slot) + 10});
  }
  // 7. Feint
  for (const slot of SLOTS) {
    const a = my.actions[slot], m = myMon(slot);
    if (a.kind !== 'move' || !m || !(STALL_MOVES.has(moveId(a.move)) || /^(wideguard|quickguard)$/.test(moveId(a.move)))) continue;
    for (const o of oppActives) {
      const p = Math.min(1, moveProbs(state, o.idx)['Feint'] ?? 0);
      if (p >= 0.15) notes.push({code: 'FeintRisk', text: `Feint breaks Protect (${plain(state, 'opp', o.idx)} ${pct(p)}%)`, evLoss: p * 10});
    }
  }
  // 8. A crit KOs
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
  if (!notes.length) return undefined;
  let best = notes[0];
  for (const n of notes) if (n.evLoss > best.evLoss + 1e-12) best = n;
  return best;
}
