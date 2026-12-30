import {lookupItem, lookupMove, lookupSpecies} from '../dex';
import {abilityProbs} from '../infer/query';
import {isChoiceItem, moveCategory} from '../infer/rules';
import {currentForme, heldItem, isMegaForme, megaUsed, toMyCalcMon} from '../state/select';
import type {BattleState, MonState, Slot} from '../state/types';
import type {SideId, Warning} from '../types';
import {TURN_CONFIG} from './config';
import {moveId, targetClass} from './movedata';
import {onPsychicTerrain} from './order';
import {SELF_SWITCH} from './pivot';
import type {Action, JointAction, TargetRef, TurnConfig} from './types';

const SLOTS: readonly Slot[] = [0, 1];

/** Moves that fail unless the user entered this turn. */
const FIRST_TURN_ONLY = new Set(['fakeout', 'firstimpression']);

function myMonAt(state: BattleState, slot: Slot): MonState | undefined {
  const idx = state.sides.me.actives[slot];
  if (idx === null || idx === undefined) return undefined;
  const m = state.sides.me.team[idx];
  return m && !m.fainted ? m : undefined;
}

/** Foe slots with a live Pokémon. */
export function occupiedFoeSlots(state: BattleState): Slot[] {
  return SLOTS.filter(s => {
    const i = state.sides.opp.actives[s];
    return i !== null && i !== undefined && !state.sides.opp.team[i]?.fainted;
  });
}

const partnerOf = (state: BattleState, slot: Slot): MonState | undefined => myMonAt(state, slot === 0 ? 1 : 0);

/** Can this Pokémon Mega Evolve this turn? (a stone it can use, base forme now, none used yet, item not consumed) */
export function canMega(state: BattleState, mon: MonState): boolean {
  const set = mon.set;
  if (!set?.item || mon.revealed.itemConsumed) return false;
  const form = currentForme(mon);
  if (isMegaForme(form) || megaUsed(state, 'me')) return false;
  const stones = (lookupItem(set.item) as {megaStone?: Record<string, string>} | undefined)?.megaStone;
  return !!stones && !!stones[form];
}

/** The forme `mon` takes when it Mega Evolves, or undefined when it cannot. */
export function megaFormeOf(mon: MonState): string | undefined {
  const stones = mon.set?.item ? (lookupItem(mon.set.item) as {megaStone?: Record<string, string>} | undefined)?.megaStone : undefined;
  return stones?.[currentForme(mon)];
}

/** Does a live active of `holder` hold Shadow Tag now? Only a Pokémon that is already in its Mega forme counts: a Mega Evolution later in the turn cannot trap a switch chosen earlier. */
function hasShadowTag(state: BattleState, holder: SideId): boolean {
  const side = state.sides[holder];
  return SLOTS.some(s => {
    const i = side.actives[s];
    const m = i === null || i === undefined ? undefined : side.team[i];
    if (!m || m.fainted || !isMegaForme(currentForme(m))) return false;
    if (holder === 'me') return !!m.set && toMyCalcMon(m).ability === 'Shadow Tag';
    return m.revealed.ability === 'Shadow Tag' || (i !== null && i !== undefined && SHADOW_TAG_SPECIES.has(currentForme(m)) && (abilityProbs(state, i)['Shadow Tag'] ?? 0) >= 0.5);
  });
}
const SHADOW_TAG_SPECIES = new Set(['Gengar-Mega']);

/** Can this Pokémon not switch out because an opposing Shadow Tag holds it? Ghost types, other Shadow Tag holders and Shed Shell carriers are free. */
export function trappedByShadowTag(state: BattleState, side: SideId, mon: MonState): boolean {
  if (!hasShadowTag(state, side === 'me' ? 'opp' : 'me')) return false;
  const form = currentForme(mon);
  if (lookupSpecies(form)?.types.includes('Ghost')) return false;
  if (!mon.revealed.itemConsumed && (mon.set ? heldItem(mon) : mon.revealed.item) === 'Shed Shell') return false;
  if (side === 'me' ? !!mon.set && toMyCalcMon(mon).ability === 'Shadow Tag' : mon.revealed.ability === 'Shadow Tag') return false;
  return true;
}

/**
 * Is the Pokémon in `slot` of `side` inside its Dondozo's mouth? Tatsugiri with Commander enters when Dondozo is its live
 * active partner. It then cannot act or switch, and moves cannot hit it. Mega Tatsugiri has Special Order, so it never commands.
 */
export function isCommanding(state: BattleState, side: SideId, slot: Slot): boolean {
  const s = state.sides[side];
  const i = s.actives[slot];
  const j = s.actives[slot === 0 ? 1 : 0];
  const m = i === null || i === undefined ? undefined : s.team[i];
  const p = j === null || j === undefined ? undefined : s.team[j];
  if (!m || !p || m.fainted || p.fainted || !currentForme(m).startsWith('Tatsugiri') || isMegaForme(currentForme(m)) || currentForme(p) !== 'Dondozo') return false;
  if (side === 'me') return !!m.set && toMyCalcMon(m).ability === 'Commander';
  return m.revealed.ability === 'Commander' || (i !== null && i !== undefined && (abilityProbs(state, i).Commander ?? 0) >= 0.5);
}

/** Legal actions of my active in `slot`. Unknown moves are skipped with an UnknownEntity warning. */
export function legalActions(state: BattleState, slot: Slot, cfg: TurnConfig = TURN_CONFIG, warnings?: Warning[]): Action[] {
  const mon = myMonAt(state, slot);
  if (!mon?.set || isCommanding(state, 'me', slot)) return [{kind: 'pass', slot}];
  const set = mon.set;
  const foes = occupiedFoeSlots(state);
  const partner = partnerOf(state, slot);
  const item = heldItem(mon);

  let moves = set.moves.filter(m => {
    if (lookupMove(m)) return true;
    warnings?.push({code: 'UnknownEntity', message: `move "${m}" is not in Champions data; skipping it`});
    return false;
  });
  if (isChoiceItem(item) && mon.lastMove) {
    const locked = moves.filter(m => moveId(m) === moveId(mon.lastMove!));
    if (locked.length) moves = locked;
  }
  if (item && /assault vest/i.test(item)) moves = moves.filter(m => moveCategory(m) !== 'Status');
  // Volatile restrictions (M7b A4). Encore beats a Choice lock: it sets the move.
  const vol = mon.volatiles;
  if (vol?.taunt) moves = moves.filter(m => moveCategory(m) !== 'Status');
  if (vol?.disable) moves = moves.filter(m => moveId(m) !== moveId(vol.disable!.move));
  // M7c C6: Throat Chop blocks sound moves, Torment the move used last, and a foe's Imprison every move that foe has shown.
  if (vol?.throatChop) moves = moves.filter(m => !(lookupMove(m) as {flags?: {sound?: number}} | undefined)?.flags?.sound);
  if (vol?.torment && mon.lastMove) moves = moves.filter(m => moveId(m) !== moveId(mon.lastMove!));
  const imprisoned = new Set(state.sides.opp.actives.flatMap(i => (i === null || !state.sides.opp.team[i].volatiles?.imprison ? [] : state.sides.opp.team[i].revealed.moves.map(moveId))));
  if (imprisoned.size) moves = moves.filter(m => !imprisoned.has(moveId(m)));
  // An encored move that Taunt or Disable also blocks leaves nothing to use (the game would play Struggle, which is not modelled).
  if (vol?.encore && set.moves.some(m => moveId(m) === moveId(vol.encore!.move))) moves = moves.filter(m => moveId(m) === moveId(vol.encore!.move));
  if (cfg.search.pruneFailing && mon.turnsActive > 0) moves = moves.filter(m => !FIRST_TURN_ONLY.has(moveId(m)));
  // M7c C10: a mon that charged a two-turn move has no choice: it uses the move, and cannot switch (`sim/pokemon.ts:1104` `getMoveRequestData` sets `trapped`).
  const charging = vol?.charging;
  const hardLocked = !!charging && moves.length > 0 && set.moves.some(m => moveId(m) === moveId(charging.move));
  if (hardLocked) moves = set.moves.filter(m => moveId(m) === moveId(charging!.move) && !!lookupMove(m));

  const mega = canMega(state, mon);
  const out: Action[] = [];
  const bench = state.sides.me.team.flatMap((t, i) => (t.brought && !t.fainted && !t.active ? [i] : []));
  for (const m of moves) {
    const targets: TargetRef[] = [];
    const cls = targetClass(m, onPsychicTerrain(state, {side: 'me', idx: state.sides.me.actives[slot]!}));
    const damaging = moveCategory(m) !== 'Status';
    // The target was fixed when the move was charged; it moves to the other foe if that slot has emptied.
    const lockedSlot = hardLocked && charging!.target !== undefined && foes.includes(charging!.target) ? charging!.target : undefined;
    if (cls === 'foe' || cls === 'allyOptional') for (const s of foes) if (lockedSlot === undefined || s === lockedSlot) targets.push({kind: 'foe', slot: s});
    if (cls === 'allyOptional' && partner && !hardLocked) targets.push({kind: 'ally'});
    if (cls === 'foe' && damaging && cfg.search.allowAllyAttacks && partner && !hardLocked) targets.push({kind: 'ally'});
    if (cls === 'spreadFoes' && foes.length) targets.push({kind: 'spreadFoes'});
    if (cls === 'spreadAll') targets.push({kind: 'spreadAll'});
    if (cls === 'self') targets.push({kind: 'self'});
    if (cls === 'side') targets.push({kind: 'side'});
    if (cls === 'field') targets.push({kind: 'field'});
    if (cls === 'ally' && partner) targets.push({kind: 'ally'});
    // A pivot move comes once for each bench mon it can switch to; with an empty bench it is a plain move.
    const thens: (number | undefined)[] = SELF_SWITCH.has(moveId(m)) && bench.length ? bench : [undefined];
    for (const target of targets) {
      for (const then of thens) {
        out.push({kind: 'move', slot, move: m, target, ...(then === undefined ? {} : {then})});
        if (mega) out.push({kind: 'move', slot, move: m, target, mega: true, ...(then === undefined ? {} : {then})});
      }
    }
  }
  const trapped = hardLocked || trappedByShadowTag(state, 'me', mon);
  for (let i = 0; !trapped && i < state.sides.me.team.length; i++) {
    const t = state.sides.me.team[i];
    if (t.brought && !t.fainted && !t.active) out.push({kind: 'switch', slot, to: i});
  }
  return out.length ? out : [{kind: 'pass', slot}];
}

const TARGET_CODE = (t: TargetRef): string =>
  t.kind === 'foe' ? `f${t.slot}` : t.kind === 'ally' ? 'a' : t.kind === 'spreadFoes' ? 'sf' : t.kind === 'spreadAll' ? 'sa' : t.kind;

/** Stable key of one action: `m:<moveId>:<target>[:M]`, `s:<teamIdx>` or `p`. */
export function actionKey(a: Action): string {
  if (a.kind === 'pass') return 'p';
  if (a.kind === 'switch') return `s:${a.to}`;
  return `m:${moveId(a.move)}:${TARGET_CODE(a.target)}${a.mega ? ':M' : ''}${a.then === undefined ? '' : `>${a.then}`}`;
}

/** Stable key of a joint action: `slot0|slot1`. Keys are the tie-break everywhere. */
export const jointKey = (actions: readonly [Action, Action]): string => `${actionKey(actions[0])}|${actionKey(actions[1])}`;

/** All legal joint actions, in a stable order. */
export function legalJoints(state: BattleState, cfg: TurnConfig = TURN_CONFIG, warnings?: Warning[]): JointAction[] {
  const a0 = legalActions(state, 0, cfg, warnings);
  const a1 = legalActions(state, 1, cfg, warnings);
  const out: JointAction[] = [];
  for (const x of a0) {
    for (const y of a1) {
      if (x.kind === 'switch' && y.kind === 'switch' && x.to === y.to) continue;
      if (x.kind === 'move' && y.kind === 'move' && x.mega && y.mega) continue;
      // Two of my mons cannot both go to the same bench mon.
      const xs = x.kind === 'switch' ? x.to : x.kind === 'move' ? x.then : undefined;
      const ys = y.kind === 'switch' ? y.to : y.kind === 'move' ? y.then : undefined;
      if (xs !== undefined && xs === ys) continue;
      const actions: [Action, Action] = [x, y];
      out.push({actions, key: jointKey(actions)});
    }
  }
  return out;
}

const plainName = (mon: MonState): string => currentForme(mon).replace(/-Mega(-[XYZ])?$/, '');

/** Short text for one action: "Heat Wave (Mega)", "Switch to Kingambit", "Protect". */
export function actionLabel(state: BattleState, a: Action): string {
  if (a.kind === 'pass') return 'Pass';
  if (a.kind === 'switch') return `Switch to ${plainName(state.sides.me.team[a.to])}`;
  const name = a.mega ? `${a.move} (Mega)` : a.move;
  return a.then === undefined ? name : `${name} → ${plainName(state.sides.me.team[a.then])}`;
}

/** One slot of a partly observed joint. Missing fields match anything. */
export type ObservedMine =
  | {kind: 'move'; move: string; target?: TargetRef; mega?: boolean; then?: number}
  | {kind: 'switch'; to?: number};

const sameTarget = (a: TargetRef, b: TargetRef): boolean => TARGET_CODE(a) === TARGET_CODE(b);

/**
 * Does `joint` agree with a partly observed joint? An unobserved slot matches anything, a missing target or
 * `mega` flag matches any.
 */
export function matchJoint(observed: readonly [ObservedMine | undefined, ObservedMine | undefined], joint: JointAction): boolean {
  return observed.every((o, i) => {
    if (!o) return true;
    const a = joint.actions[i];
    if (o.kind === 'switch') return a.kind === 'switch' && (o.to === undefined || o.to === a.to);
    if (a.kind !== 'move' || moveId(a.move) !== moveId(o.move)) return false;
    if (o.target && !sameTarget(o.target, a.target)) return false;
    if (o.mega !== undefined && !!a.mega !== o.mega) return false;
    if (o.then !== undefined && a.then !== o.then) return false;
    return true;
  });
}
