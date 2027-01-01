import {compareOrder, effectiveSpeed, movePriority} from '../../calc/speed';
import {fieldKey} from '../../calc/damage';
import type {CalcMon, FieldState} from '../../calc/types';
import {toMyCalcMon} from '../../state/select';
import {oppAttacker} from '../calcmon';
import {setMon, warn, type Ctx} from '../ctx';
import {inferField} from '../field';
import {softUpdate} from '../normalize';
import type {TurnMove} from '../types';

const memo = new Map<string, number>();
const MEMO_MAX = 20000;
const speedKey = (m: CalcMon, f: FieldState, side: string) =>
  [m.species, m.nature ?? '', m.statPoints ? JSON.stringify(m.statPoints) : '', m.item ?? '', m.ability ?? '', m.boosts?.spe ?? 0, m.status ?? '', m.itemConsumed ? 1 : 0, side, fieldKey(f)].join('|');

/** effectiveSpeed memoized on the CalcMon fields and field key that affect it. */
export function speedOf(m: CalcMon, f: FieldState, side: 'me' | 'opp'): number {
  const k = speedKey(m, f, side);
  let v = memo.get(k);
  if (v === undefined) {
    v = effectiveSpeed(m, f, side);
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(k, v);
  }
  return v;
}

/**
 * Turn-order evidence. `L` is the move that just happened; every earlier move this turn by the other
 * side was observed before it. For each candidate the likelihood is 1 when its speed predicts that order,
 * 0.5 on an exact tie, and `orderEpsilon` when it contradicts it. Only my-vs-opponent pairs with the same
 * priority are informative (opponent-vs-opponent speeds are both unknown). Called and copied moves, moves a partner's Round pulled forward,
 * Pokémon that left the field since, and moves made before an Encore changed L's queued move, are skipped.
 */
export function speedEvidence(c: Ctx, L: TurnMove): void {
  if (c.applyWarnings.some(w => w.code === 'MoveNotInSet')) return;
  if (L.outOfOrder) return;
  const earlier = c.inf.turn.moves.filter(e => e.side !== L.side && !e.outOfOrder && !e.requeued?.some(r => r.side === L.side && r.idx === L.idx));
  if (!earlier.length) return;
  const field = inferField(c.before);
  const tr = !!field.trickRoom;
  const team = c.before.sides;
  // Priority is fixed when the turn starts, so HP lost since then does not remove Gale Wings.
  const atStart = (m: CalcMon, t: TurnMove): CalcMon => ({...m, hpPct: c.inf.turn.notFull?.includes(`${t.side}:${t.idx}`) ? 99 : 100});
  for (const E of earlier) {
    const opp = L.side === 'opp' ? L : E;
    const me = L.side === 'me' ? L : E;
    const oppMon = team.opp.team[opp.idx];
    const myMon = team.me.team[me.idx];
    if (!oppMon || !myMon || oppMon.fainted || myMon.fainted || !oppMon.active || !myMon.active) continue;
    const mon = c.inf.opp[opp.idx];
    if (!mon) continue;
    let myCalc: CalcMon;
    try { myCalc = toMyCalcMon(myMon); } catch { continue; }
    try {
      const myMover = {priority: movePriority(atStart(myCalc, me), me.move, field), speed: speedOf(myCalc, field, 'me')};
      const oppFirst = E.side === 'opp';
      const like = mon.candidates.map(cand => {
        const oc = oppAttacker(c.before, opp.idx, cand);
        const o = compareOrder({priority: movePriority(atStart(oc, opp), opp.move, field), speed: speedOf(oc, field, 'opp')}, myMover, tr);
        if (o === 'tie') return 0.5;
        return (o === 'a') === oppFirst ? 1 : c.cfg.orderEpsilon;
      });
      // Every candidate agrees: no information, unless they all call the order impossible (a contradiction to report).
      if (like.every(x => x === like[0]) && like[0] >= c.cfg.contradictionLikelihood) continue;
      const r = softUpdate(mon, like, Math.min(L.confidence, E.confidence), c.cfg, opp.idx);
      c.warnings.push(...r.warnings);
      setMon(c, opp.idx, r.mon);
    } catch (e) {
      warn(c, 'EvidenceSkipped', `speed evidence skipped for ${mon.species}: ${(e as Error).message}`, opp.idx);
    }
  }
}
