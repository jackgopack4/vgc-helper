import {canonicalName, lookupSpecies} from '../../dex';
import {toId} from '../../format';
import type {BattleEvent} from '../../events';
import {applyConflict, sameId, setMon, warn, type Ctx} from '../ctx';
import {softUpdate} from '../normalize';
import {isChoiceItem, itemForbidsMove, silentTriggers, triggerApplies} from '../rules';
import type {Candidate} from '../types';

const isMegaForme = (f: string | undefined): f is string => !!f && /-Mega(-[XYZ])?$/.test(f);
const oppIdx = (c: Ctx, species: string): number => {
  const team = c.after.sides.opp.team;
  const id = toId(species);
  let i = team.findIndex(m => toId(m.species) === id || (m.form && toId(m.form) === id));
  if (i < 0) {
    const base = toId((lookupSpecies(species) as {baseSpecies?: string} | undefined)?.baseSpecies ?? species);
    i = team.findIndex(m => toId((lookupSpecies(m.species) as {baseSpecies?: string} | undefined)?.baseSpecies ?? m.species) === base);
  }
  return i;
};

/** Open-sheet Pokémon have their item and ability fixed by the sheet; reveals never override it. */
const sheetFixed = (c: Ctx, idx: number): boolean => c.inf.opp[idx].mode === 'open';

/** An item is unique across the opponent's team: remove it from every other Pokémon. */
function itemClause(c: Ctx, from: number, item: string, confidence: number): void {
  c.inf.opp.forEach((m, j) => {
    if (j === from || m.mode === 'open') return;
    if (sameId(c.after.sides.opp.team[j].revealed.item, item)) return; // input already breaks the clause
    applyConflict(c, j, cand => sameId(cand.item, item), confidence);
  });
}

export function onItemRevealed(c: Ctx, ev: Extract<BattleEvent, {type: 'ItemRevealed'}>): void {
  if (ev.side !== 'opp') return;
  const idx = oppIdx(c, ev.species);
  if (idx < 0) return;
  const item = canonicalName('item', ev.item) ?? ev.item;
  c.inf = {...c.inf, armed: c.inf.armed.filter(a => a.idx !== idx)};
  if (!sheetFixed(c, idx)) applyConflict(c, idx, cand => !sameId(cand.item, item), ev.confidence, {item});
  itemClause(c, idx, item, ev.confidence);
}

export function onAbilityRevealed(c: Ctx, ev: Extract<BattleEvent, {type: 'AbilityRevealed'}>): void {
  if (ev.side !== 'opp') return;
  const idx = oppIdx(c, ev.species);
  if (idx < 0 || sheetFixed(c, idx)) return;
  const ability = canonicalName('ability', ev.ability) ?? ev.ability;
  applyConflict(c, idx, cand => !sameId(cand.ability, ability), ev.confidence, {ability});
}

/** An opponent move: record it, then rule out items that cannot have chosen it. */
export function onOppMove(c: Ctx, ev: Extract<BattleEvent, {type: 'MoveUsed'}>): void {
  const idx = oppIdx(c, ev.species);
  if (idx < 0) return;
  const move = canonicalName('move', ev.move) ?? ev.move;
  const called = c.applyWarnings.some(w => w.code === 'MoveNotInSet');
  const mon = c.inf.opp[idx];
  if (called) return; // a called or copied move says nothing about the held item
  const known = mon.revealedMoves.some(m => sameId(m, move));
  const stint = mon.stint.movesSinceSwitch.some(m => sameId(m, move)) ? mon.stint.movesSinceSwitch : [...mon.stint.movesSinceSwitch, move];
  setMon(c, idx, {...mon, revealedMoves: known ? mon.revealedMoves : [...mon.revealedMoves, move], stint: {movesSinceSwitch: stint}});
  if (sheetFixed(c, idx)) return;
  applyConflict(c, idx, cand => itemForbidsMove(cand.item, move), ev.confidence);
  if (stint.length >= 2) applyConflict(c, idx, cand => isChoiceItem(cand.item), ev.confidence);
}

export function onOppSwitchIn(c: Ctx, idx: number): void {
  const mon = c.inf.opp[idx];
  if (mon.stint.movesSinceSwitch.length) setMon(c, idx, {...mon, stint: {movesSinceSwitch: []}});
}

/** A Mega forme appeared on opponent mon `idx`: only that forme's candidates remain, and the one Mega is used. */
export function onMegaEvolved(c: Ctx, idx: number, forme: string): void {
  if (c.inf.megaUsed !== undefined && c.inf.megaUsed !== idx) {
    warn(c, 'MegaAlreadyUsed', `${c.after.sides.opp.team[idx].species} Mega Evolved, but ${c.after.sides.opp.team[c.inf.megaUsed].species} already did`, idx);
  } else {
    c.inf = {...c.inf, megaUsed: idx};
  }
  const conf = c.ev.confidence;
  applyConflict(c, idx, cand => !sameId(cand.forme, forme), conf, {item: undefined});
  const stones = new Set(c.inf.opp[idx].candidates.map(x => x.item));
  if (stones.size === 1) {
    const stone = [...stones][0];
    if (stone) itemClause(c, idx, stone, conf);
  }
}

/** Mega-capable Pokémon that act in base forme while the opponent's Mega is unused: a delay is possible but less likely. */
export function megaDelayEvidence(c: Ctx): void {
  if (c.inf.megaUsed !== undefined) return;
  const moved = new Set(c.inf.turn.moves.filter(m => m.side === 'opp').map(m => m.idx));
  c.inf.opp.forEach((mon, i) => {
    const t = c.after.sides.opp.team[i];
    if (!moved.has(i) || t.fainted || isMegaForme(t.form)) return;
    if (!mon.candidates.some(x => x.forme !== x.baseForme)) return;
    const r = softUpdate(mon, mon.candidates.map(x => (x.forme !== x.baseForme ? c.cfg.megaDelayLikelihood : 1)), c.ev.confidence, c.cfg, i);
    c.warnings.push(...r.warnings);
    setMon(c, i, r.mon);
  });
}

/** Items that should have shown a message but did not: down-weight, never eliminate. */
export function resolveArmed(c: Ctx): void {
  const armed = c.inf.armed;
  if (!armed.length) return;
  c.inf = {...c.inf, armed: []};
  for (const a of armed) {
    const mon = c.inf.opp[a.idx];
    const t = c.after.sides.opp.team[a.idx];
    if (!mon || t.fainted || t.revealed.itemConsumed || mon.mode === 'open') continue;
    const hit = (cand: Candidate) => sameId(cand.item, a.item) && triggerApplies(a.item, cand.ability);
    if (!mon.candidates.some(hit)) continue;
    const r = softUpdate(mon, mon.candidates.map(cand => (hit(cand) ? c.cfg.missedRevealLikelihood : 1)), a.confidence, c.cfg, a.idx);
    c.warnings.push(...r.warnings);
    setMon(c, a.idx, r.mon);
  }
}

/** Arm the items that `ev` should have revealed. Focus Sash is evidence at once: a KO from 100% in one hit. */
export function armTriggers(c: Ctx): void {
  const found = silentTriggers({before: c.before, after: c.after, ev: c.ev, pending: c.inf.pending});
  if (found.length) {
    const have = new Set(c.inf.armed.map(a => `${a.idx}|${a.item}`));
    const add = found.filter(f => !have.has(`${f.idx}|${f.item}`)).map(f => ({idx: f.idx, item: f.item, confidence: c.ev.confidence}));
    c.inf = {...c.inf, armed: [...c.inf.armed, ...add]};
  }
  const ev = c.ev;
  if (ev.type === 'HpChanged' && ev.side === 'opp' && ev.hpPct <= 0) {
    const idx = oppIdx(c, ev.species);
    const was = idx >= 0 ? c.before.sides.opp.team[idx].hpPct : 0;
    const hit = c.inf.pending && !c.inf.pending.ambiguous && c.inf.pending.targets.includes(idx);
    const mon = idx >= 0 ? c.inf.opp[idx] : undefined;
    if (mon && mon.mode !== 'open' && hit && was >= 100 && mon.candidates.some(x => sameId(x.item, 'Focus Sash'))) {
      const r = softUpdate(mon, mon.candidates.map(x => (sameId(x.item, 'Focus Sash') ? c.cfg.missedRevealLikelihood : 1)), ev.confidence, c.cfg, idx);
      c.warnings.push(...r.warnings);
      setMon(c, idx, r.mon);
    }
  }
}

export {isMegaForme, oppIdx};
