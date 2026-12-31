import {calcDamage} from '../../calc/damage';
import type {CalcMon} from '../../calc/types';
import {lookupMove} from '../../dex';
import {findMon, isDisguiseIntact} from '../../state/reducer';
import {faintedCount, toMyCalcMon} from '../../state/select';
import type {EventSource} from '../../events';
import {oppAttacker, oppDefender} from '../calcmon';
import type {InferConfig} from '../config';
import {setMon, warn, type Ctx} from '../ctx';
import {softUpdate} from '../normalize';
import {moveCategory} from '../rules';

/**
 * The range of true HP% that can show as `pct`, under the configured rounding rule, widened for the
 * input source (`hpTolerance` minus the half point the rounding rule already covers).
 */
export function hpInterval(pct: number, source: EventSource, cfg: InferConfig): [number, number] {
  const extra = Math.max(0, cfg.hpTolerance[source] - 0.5);
  let lo: number, hi: number;
  if (cfg.hpRounding === 'floor') { lo = pct; hi = pct + 1; }
  else if (cfg.hpRounding === 'ceil') { lo = pct - 1; hi = pct; }
  else if (cfg.hpRounding === 'round') { lo = pct - 0.5; hi = pct + 0.5; }
  else { lo = pct - 1; hi = pct + 1; }
  if (pct <= 0) lo = 0;
  return [Math.max(0, lo - extra), Math.min(100, hi + extra)];
}

const share = (rolls: readonly number[], ok: (r: number) => boolean) => rolls.filter(ok).length / Math.max(1, rolls.length);

/** Observed damage window plus a KO flag, in the unit of the rolls it is compared with. */
interface Window { lo: number; hi: number; ko: boolean; koFloor: number }

function likelihood(c: Ctx, w: Window, rolls: readonly number[], critRolls: readonly number[], crit?: boolean): number {
  const ok = (r: number) => (w.ko ? r >= w.koFloor : r >= w.lo && r <= w.hi);
  const rate = crit === undefined ? c.cfg.critRate : crit ? 1 : 0;
  return Math.max(c.cfg.damageFloor, (1 - rate) * share(rolls, ok) + rate * share(critRolls, ok));
}

/**
 * Damage evidence for one HpChanged that follows a damaging move. Dealt to me: the 16 rolls of each
 * candidate (HP% of my mon) are compared with the observed drop, with a crit allowance. Taken by the
 * opponent: one-sided, only item and ability (defensive items and abilities) change, never the spread.
 */
export function damageEvidence(c: Ctx): void {
  const ev = c.ev;
  const p = c.inf.pending;
  if (ev.type !== 'HpChanged' || !p || p.ambiguous) return;
  if (ev.from) return; // residual or item damage, not the move's hit: leave the pending hit for the real drop
  const tSide = p.attackerSide === 'me' ? 'opp' : 'me';
  if (ev.side !== tSide) return;
  const t = findMon(c.before, tSide, ev.species);
  if (t < 0 || !p.targets.includes(t) || p.used.includes(t)) return;
  const prev = p.hpBefore[t];
  const target = c.before.sides[tSide].team[t];
  c.inf = {...c.inf, pending: {...p, used: [...p.used, t]}};
  const hpAfter = ev.hpPct;
  if (prev === undefined || !(hpAfter < prev)) return;
  if (target.usedProtectThisTurn) return;
  if (isDisguiseIntact(target)) return; // the drop is Disguise's 1/8 chip, not the move's damage
  const info = lookupMove(p.move) as {multihit?: unknown} | undefined;
  if (info?.multihit) return;
  const cat = moveCategory(p.move);
  if (cat !== 'Physical' && cat !== 'Special') return;
  const slack = 4 * (1 - ev.confidence);
  try {
    if (p.attackerSide === 'opp') dealtToMe(c, p, t, prev, hpAfter, slack);
    else takenByOpp(c, p, t, cat, prev, hpAfter, slack);
  } catch (e) {
    warn(c, 'EvidenceSkipped', `damage evidence skipped for ${ev.species}: ${(e as Error).message}`);
  }
}

type Pending = NonNullable<Ctx['inf']['pending']>;

function dealtToMe(c: Ctx, p: Pending, t: number, prev: number, hpAfter: number, slack: number): void {
  const ev = c.ev as Extract<typeof c.ev, {type: 'HpChanged'}>;
  const mon = c.inf.opp[p.attackerIdx];
  if (!mon) return;
  const me: CalcMon = {...toMyCalcMon(c.before.sides.me.team[t], {alliesFainted: faintedCount(c.before, 'me')}), hpPct: prev};
  const prevPts = c.inf.myHp[t];
  const exact = prevPts !== undefined && ev.hp !== undefined;
  const [bLo, bHi] = hpInterval(prev, ev.source, c.cfg);
  const [aLo, aHi] = hpInterval(hpAfter, ev.source, c.cfg);
  const like = mon.candidates.map(cand => {
    const atk = oppAttacker(c.before, p.attackerIdx, cand);
    const r = calcDamage(atk, p.move, me, p.field, {attackerSide: 'opp', targets: p.targetCount});
    const rc = calcDamage(atk, p.move, me, p.field, {attackerSide: 'opp', targets: p.targetCount, isCrit: true});
    const maxHp = r.defenderMaxHp;
    if (exact) {
      const s = slack / 100 * maxHp;
      const w: Window = {lo: prevPts - ev.hp! - s, hi: prevPts - ev.hp! + s, ko: ev.hp === 0, koFloor: prevPts};
      return likelihood(c, w, r.rolls, rc.rolls, ev.crit);
    }
    const pct = (x: number) => x / maxHp * 100;
    const w: Window = {lo: bLo - aHi - slack, hi: bHi - aLo + slack, ko: hpAfter <= 0, koFloor: bLo};
    return likelihood(c, w, r.rolls.map(pct), rc.rolls.map(pct), ev.crit);
  });
  if (like.every(x => x === like[0])) return;
  const r = softUpdate(mon, like, ev.confidence, c.cfg, p.attackerIdx);
  c.warnings.push(...r.warnings);
  setMon(c, p.attackerIdx, r.mon);
}

function takenByOpp(c: Ctx, p: Pending, t: number, cat: 'Physical' | 'Special', prev: number, hpAfter: number, slack: number): void {
  const ev = c.ev as Extract<typeof c.ev, {type: 'HpChanged'}>;
  const mon = c.inf.opp[t];
  if (!mon || !p.attackerCalc || hpAfter <= 0) return;
  const [bLo] = hpInterval(prev, ev.source, c.cfg);
  const [, aHi] = hpInterval(hpAfter, ev.source, c.cfg);
  const observedMax = prev - hpAfter + (prev - bLo) + (aHi - hpAfter) + slack;
  const like = mon.candidates.map(cand => {
    const def = {...oppDefender(c.before, t, cat, cand), hpPct: prev};
    const r = calcDamage(p.attackerCalc!, p.move, def, p.field, {attackerSide: 'me', targets: p.targetCount, isCrit: ev.crit});
    const minPct = r.rolls[0] / r.defenderMaxHp * 100;
    return observedMax < minPct ? 0.05 : 1;
  });
  if (like.every(x => x === like[0])) return;
  const r = softUpdate(mon, like, ev.confidence, c.cfg, t);
  c.warnings.push(...r.warnings);
  setMon(c, t, r.mon);
}
