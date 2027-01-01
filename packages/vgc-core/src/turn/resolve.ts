import type {FieldState, Hazards} from '../calc/types';
import {lookupItem, lookupMove, lookupSpecies} from '../dex';
import {itemProbs, moveProbs, type Boost, type DamageSummary} from '../infer/query';
import {isChoiceItem, moveCategory, typeEffectiveness} from '../infer/rules';
import {movePriority} from '../calc/speed';
import {currentForme, heldItem, isMegaForme, toMyCalcMon} from '../state/select';
import type {BattleState, Slot} from '../state/types';
import {needsCharge} from '../state/reducer';
import type {SideId} from '../types';
import {isCommanding, megaFormeOf, trappedByShadowTag} from './actions';
import {
  BYPASS_PROTECT, SEMI_INVULNERABLE, DRAW_ABILITY, GOOD_AS_GOLD, NO_GUARD, PRANKSTER, FIELD_SETTERS, HOSPITALITY, HOSPITALITY_HEAL, INTIMIDATE, INTIMIDATE_RESPONSE, MEGA_SOL, POWDER_IMMUNE, POWDER_MOVES, PIERCE_DAMAGE, PRIORITY_BLOCKERS, REDIRECT, REDIRECT_IMMUNE, SPEED_CONTROL,
  STALL_MOVES, STATUS_VALUE, TARGET_DROP, FLINCH_IMMUNE, FIELD_MOVE_EFFECT, WEATHER_ACCURACY, accuracyOf, moveId, targetClass, type SpeedKind,
} from './movedata';
import type {OppActionInfo} from './opponent';
import {beforeProb, berryTail, sameSideBeforeProb, hitInterval, isGrounded, onPsychicTerrain, oppPositivePriorityProb, protectSuccess, sumUniformTail, thresholdHit, type OrderCtx} from './order';
import {oppAbilitySplit, oppMegaShare, type AbilityDist} from './oppability';
import {speedGain, tailwindSwapGain} from './speedcontrol';
import {
  BREAKABLE_READ, COMPOUND_EYES, COMPOUND_EYES_ACC, CONTACT_STATUS, DARK_AURA, FAIRY_AURA, FRIEND_GUARD, LONG_REACH, MAGIC_BOUNCE, GUTS, MOLD_BREAKER, DAMP, INFILTRATOR, MOXIE, OWN_TEMPO,
  MUMMY_SET, WANDERING_SPIRIT_SET, POISON_TOUCH, POISON_TOUCH_CHANCE, REFLECTABLE, ROUGH_SKIN, ROUGH_SKIN_SHARE, SOUNDPROOF, STICKY_HOLD, WIDE_LENS_ACC,
} from './abilityfx';
import {ABILITY_CHANGERS, COUNTER_MOVES, REST_BLOCKERS, hpCostSetup, SACRIFICE, SPIKY_SHIELD_SHARE, TRICK_MOVES, PERISH_SONG, COACHING, HEAL_SHARE, LIFE_DEW, SCREENS_VS, SCREEN_MOVES, SELF_BOOSTS, STATUS_DROPS, WEATHER_HEAL, WISH_SHARE, isSnow, sapHealPct, weatherHeal} from './selffx';
import {HAZARD_ON_HIT, HAZARD_SETTERS, NO_ENTRY, POISON_BLOCKERS, SHEER_FORCE, SPIN_CLEARS, SWEEP_BOTH, TOXIC_DEBRIS, entryEffect, hasHazard, hazardCost, withHazard, type EntryEffect, type FutureEntry, type HazardKind} from './hazards';
import {EJECT_ITEM, FORCE_IMMUNE, FORCE_SWITCH, RED_CARD_ITEM, SELF_SWITCH} from './pivot';
import {BREAKS_PROTECT, DIRE_CLAW, accuracyStages, SCREEN_BREAKERS, SECONDARY, SECONDARY_IMMUNE, SERENE_GRACE, SHIELD_DUST, dropResponse, dropStages} from './secondary';
import {statusActs, confusionHit, FULL_PARALYSIS, STATUS_BLOCKERS, SWEET_VEIL, type StatusActs} from './status';
import type {DamageTable} from './table';
import {ITEM_FX, ON_HIT_STAGE, RATTLED, SPEED_BOOST, TERRAIN_SEEDS, UNBURDEN, UNBURDEN_STAGES, WEAKNESS_POLICY} from './itemfx';
import {CONTRARY, DRAIN, HEATPROOF, MAGIC_GUARD, NATURAL_CURE, POISON_HEAL, RECOIL, RECOIL_IMMUNE, REGENERATOR, RESIDUAL, SAND_IMMUNE_ABILITIES, SAND_IMMUNE_TYPES, SELF_STAGE, USER_HP_COST} from './residual';
import type {Action, JointAction, StageDelta, StageStat, TargetRef, TurnConfig} from './types';

export interface ResolveCtx {
  /** The truncated view the table was built on. */
  state: BattleState;
  cfg: TurnConfig;
  table: DamageTable;
  order: OrderCtx;
  /**
   * Mid-turn occupant changes (M7b A6): the mon in `side`/`slot` leaves right after `after` has acted and `to` takes its
   * place. `p` is the chance the exchange happens (default 1). Pivot and Eject actions set these in A9.
   */
  leavers?: readonly Leaver[];
}

export interface Leaver {
  side: SideId; slot: Slot;
  after: {side: SideId; slot: Slot};
  to: number | 'unknown';
  /** A random replacement on my side (Roar, Dragon Tail, Red Card): damage to the replacement is the mean over these bench mons; `to` is the first (M7c C3). */
  mix?: number[];
  p?: number;
}

export interface PairFlags {
  /** A spread move of mine was zeroed by the opponent's Wide Guard. */
  spreadBlockedByWideGuard: boolean;
  /** A single-target attack was pulled to a Follow Me or Rage Powder user. */
  redirected: boolean;
  /** One of my KOs needs me to act before an opposing attack that could KO the attacker. */
  koNeedsOutspeed: boolean;
  /** P(each of my mons is flinched by Fake Out). */
  flinchMe: [number, number];
  /** My Protect-family move fails because every other mon this turn switches or passes: nothing is left to protect from (M7c C3). */
  protectFailsLast: [boolean, boolean];
}

/** All four of dealt, taken, koOpp, koMe are indexed by the slot of the mon that is hit. */
export interface PairOutcome {
  dealt: [number, number];
  taken: [number, number];
  koOpp: [number, number];
  koMe: [number, number];
  /** P(the mon in this slot is KO'd by an attack before it acts), excluding flinch. */
  koBefore: Record<SideId, [number, number]>;
  /** In units of speed gain (Σ of P(first) changes): Icy Wind and paralysis count in `tailwind`. Positive helps me. */
  fieldDelta: {tailwind: number; trickRoom: number};
  statusValue: number;
  flags: PairFlags;
  /** End-of-turn HP change per slot in % of max HP, positive is healing (M7b A5). Missing reads as zero. */
  eot?: Record<SideId, [number, number]>;
  /** Stat stage changes this turn per slot, from the move table and abilities (M7b A5). Positive is good for the slot's side. Missing reads as zero. */
  stages?: Record<SideId, [StageDelta, StageDelta]>;
  /** Future entry-hazard cost to the opponent minus to me, after this turn's sets and clears, in value points (M7c C8). Missing reads as zero. */
  hazardValue?: number;
}

type Kind = 'attack' | 'status' | 'protect' | 'wide' | 'quick' | 'redirect' | 'helping' | 'switch' | 'pass';
interface Actor {
  side: SideId; slot: Slot;
  /** Team index of the mon that was in the slot at turn start (-1 when empty). */
  idx: number;
  kind: Kind;
  move?: string; id?: string; mega?: boolean;
  target?: {kind: string; slot?: Slot};
  switchTo?: number | 'unknown';
  /** The bench mon a pivot move brings in (my side only; M7b A9). */
  then?: number;
  prio: number;
  /** P(priority above 0), counting the holder's ability (Prankster, Gale Wings). */
  pPos: number;
}
/** Variants of the defender for one extra calc: its item gone (Knock Off, C12c), or Roost used (C12e). */
interface Alt {noItem?: boolean; roost?: boolean}
/** `entry`: HP% the hazards take on arrival, already out of `hp`; `pre` is the HP before them (M7c C8). */
interface Occ {idx: number | 'unknown'; hp: number; entry?: number; pre?: number}
/** `rep`: the hit lands on the replacement of a slot whose occupant leaves mid-turn (M7b A6). */
interface Hit {X: Actor; tSlot: Slot; tSide: SideId; share: number; ally?: boolean; rep?: true}

const SLOTS: readonly Slot[] = [0, 1];
/** Taunt fails against these (Oblivious, Aroma Veil). */
const TAUNT_IMMUNE: ReadonlySet<string> = new Set(['Oblivious', 'Aroma Veil']);
/** Abilities that stop a stat drop of the move (Mirror Armor reflects it: Parting Shot still switches, an Icy Wind speed drop on the foe is lost). */
const DROP_PROOF: ReadonlySet<string> = new Set(['Clear Body', 'White Smoke']);
const DROP_PROOF_ALL: ReadonlySet<string> = new Set(['Clear Body', 'White Smoke', 'Mirror Armor']);
const CONTACT_SETS: [ReadonlySet<string>, (typeof CONTACT_STATUS)[string]][] = Object.entries(CONTACT_STATUS).map(([ab, e]) => [new Set([ab]), e]);
const SETTERS: [ReadonlySet<string>, {weather?: string; terrain?: string}][] = Object.entries(FIELD_SETTERS).map(([n, e]) => [new Set([n]), e]);
const other = (s: SideId): SideId => (s === 'me' ? 'opp' : 'me');
const partner = (s: Slot): Slot => (s === 0 ? 1 : 0);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const STATUS_IMMUNE: Record<string, string[]> = {
  burn: ['Fire'], paralysis: ['Electric'], sleep: [], poison: ['Poison', 'Steel'], leechseed: ['Grass'],
};

export function resolvePair(ctx: ResolveCtx, my: JointAction, opp: readonly [OppActionInfo, OppActionInfo]): PairOutcome {
  const {state, table, order} = ctx;

  // ---- opposing abilities ----
  /** The opposing Pokémon that use a move this turn: they may Mega Evolve first. */
  const oppActing = SLOTS.flatMap(s => {
    const i = state.sides.opp.actives[s];
    return opp[s].action.kind === 'move' && i !== null && i !== undefined && !isCommanding(state, 'opp', s) ? [i] : [];
  });
  const megaShare = oppMegaShare(state, oppActing);
  /** 0 for a mon that only stands or switches in (`oppability.ts`). */
  const shareOf = (idx: number): number => (oppActing.includes(idx) ? megaShare : 0);
  const splitMemo = new Map<number, ReturnType<typeof oppAbilitySplit>>();
  const oppSplit = (idx: number): ReturnType<typeof oppAbilitySplit> => {
    let s = splitMemo.get(idx);
    if (!s) { s = oppAbilitySplit(state, idx, shareOf(idx)); splitMemo.set(idx, s); }
    return s;
  };
  const oppAbil = (idx: number): AbilityDist => oppSplit(idx).all;

  // ---- actors ----
  const mk = (side: SideId, slot: Slot, idx: number): Actor => ({side, slot, idx, kind: 'pass', prio: 0, pPos: 0});
  const myAct = (slot: Slot): Actor => {
    const idx = state.sides.me.actives[slot];
    const a = mk('me', slot, idx ?? -1);
    const mon = idx === null || idx === undefined ? undefined : state.sides.me.team[idx];
    const act = my.actions[slot];
    if (!mon || mon.fainted || act.kind === 'pass' || isCommanding(state, 'me', slot)) return a;
    if (act.kind === 'switch') return {...a, kind: 'switch', switchTo: act.to};
    return classify({...a, move: act.move, mega: !!act.mega, target: act.target, then: act.then}, mon.species);
  };
  const oppAct = (slot: Slot): Actor => {
    const info = opp[slot];
    const act = info.action;
    const idx = state.sides.opp.actives[slot];
    const a = mk('opp', slot, idx ?? -1);
    if (act.kind === 'pass' || idx === null || idx === undefined || isCommanding(state, 'opp', slot)) return a;
    if (act.kind === 'switch') return {...a, kind: 'switch', switchTo: act.to};
    return classify({...a, move: act.move, target: act.target}, state.sides.opp.team[idx].species);
  };
  function classify(a: Actor, species: string): Actor {
    const id = moveId(a.move!);
    const cat = moveCategory(a.move!);
    let kind: Kind = 'status';
    if (STALL_MOVES.has(id) && id !== 'endure') kind = 'protect';
    else if (id === 'wideguard') kind = 'wide';
    else if (id === 'quickguard') kind = 'quick';
    else if (REDIRECT.has(id)) kind = 'redirect';
    else if (id === 'helpinghand') kind = 'helping';
    else if (cat !== 'Status' && a.target?.kind !== 'ally') kind = 'attack';
    const mon = a.side === 'me' ? state.sides.me.team[a.idx] : state.sides.opp.team[a.idx];
    const calc = a.side === 'me' ? toMyCalcMon(mon) : {species};
    const prio = movePriority(calc, a.move!, undefined);
    const pPos = a.side === 'me' || prio !== 0 ? (prio > 0 ? 1 : 0) : oppPositivePriorityProb(state, a.idx, a.move!, undefined, shareOf(a.idx));
    return {...a, id, kind, prio, pPos};
  }
  const actors: Record<SideId, [Actor, Actor]> = {me: [myAct(0), myAct(1)], opp: [oppAct(0), oppAct(1)]};

  const myFormOf = (slot: Slot): string | undefined => {
    const a = actors.me[slot];
    return a.mega && a.kind !== 'switch' ? megaFormeOf(state.sides.me.team[a.idx]) : undefined;
  };

  // ---- occupants at the time of the hit ----
  /** Leavers from the caller plus the ones this turn's actions cause: pivots, forced switches, Eject Button, Red Card (M7b A9). */
  const leaversAll: Leaver[] = [...(ctx.leavers ?? [])];
  const leaverAt = (side: SideId, slot: Slot): Leaver | undefined => leaversAll.find(l => l.side === side && l.slot === slot);
  /** A mon that enters this turn has already taken the hazard damage when anything hits it (M7c C8). */
  const arrive = (side: SideId, slot: Slot, rep: boolean, o: Occ, pick?: number): Occ => {
    const x = entryAt(side, slot, rep, pick);
    return x && x.e.hpPct > 0 ? {...o, hp: Math.max(0.5, o.hp - x.e.hpPct), entry: x.e.hpPct, pre: o.hp} : o;
  };
  /** `pick`: one bench mon of a random replacement (`Leaver.mix`), read on its own instead of the first (M7c C10). */
  const occ = (side: SideId, slot: Slot, rep = false, pick?: number): Occ | undefined => {
    if (rep) {
      const l = leaverAt(side, slot);
      if (!l) return undefined;
      const to = pick ?? l.to;
      return arrive(side, slot, true, to === 'unknown' ? {idx: 'unknown', hp: 100} : {idx: to, hp: state.sides[side].team[to].hpPct}, pick);
    }
    const a = actors[side][slot];
    if (a.kind === 'switch') {
      if (a.switchTo === 'unknown') return arrive(side, slot, false, {idx: 'unknown', hp: 100});
      return arrive(side, slot, false, {idx: a.switchTo as number, hp: state.sides[side].team[a.switchTo as number].hpPct});
    }
    if (a.idx < 0) return undefined;
    const m = state.sides[side].team[a.idx];
    return m.fainted ? undefined : {idx: a.idx, hp: m.hpPct};
  };
  /**
   * The mon whose ability is in the slot when moves go off: the one that switches in, not the one that leaves (switches come
   * before every move). Undefined for an empty slot and for a replacement that is not known.
   */
  const here = (side: SideId, slot: Slot): {idx: number; mega: boolean} | undefined => {
    const o = occ(side, slot);
    return !o || o.idx === 'unknown' ? undefined : {idx: o.idx, mega: actors[side][slot].kind !== 'switch' && !!actors[side][slot].mega};
  };
  /** The highest P(one of the abilities) among the mons in the side's slots, as `read` gives it for one. */
  const anyHere = (side: SideId, read: (m: {idx: number; mega: boolean}) => number): number =>
    Math.max(0, ...SLOTS.map(s => { const m = here(side, s); return m ? read(m) : 0; }));
  const live = (side: SideId): Slot[] => SLOTS.filter(s => actors[side][s].idx >= 0 && !state.sides[side].team[actors[side][s].idx].fainted);
  /** Team indices that are not on the field and not fainted. */
  const benchOf = (side: SideId): number[] =>
    state.sides[side].team.map((_, i) => i).filter(i => !state.sides[side].actives.includes(i) && !state.sides[side].team[i].fainted);

  // ---- small probability helpers ----
  /** `mega`: my mon Mega Evolves this turn, so it has the Mega forme's ability. */
  /** The most likely ability of a mon: mine from the calc set, the opponent's from the posterior. */
  const topAbility = (side: SideId, idx: number): string => {
    if (side === 'me') return toMyCalcMon(state.sides.me.team[idx], {}).ability ?? '';
    const p = oppAbil(idx);
    let best = '', bp = 0;
    for (const [n, v] of Object.entries(p)) if (v > bp) { best = n; bp = v; }
    return best;
  };
  /** In-turn ability changes (M7c C7): per mon, P(its ability is `name` after the move that changes it). `''` is a suppressed ability (Gastro Acid). */
  const abilityOver = new Map<string, {name: string; p: number}[]>();
  const setAbility = (side: SideId, idx: number, name: string, p: number) => {
    if (p <= 0 || idx < 0) return;
    const k = `${side}:${idx}`;
    abilityOver.set(k, [...(abilityOver.get(k) ?? []), {name, p: clamp01(p)}]);
  };
  const abilityIs = (side: SideId, idx: number, names: ReadonlySet<string>, mega = false): number => {
    const over = abilityOver.get(`${side}:${idx}`);
    if (over?.length) {
      const base = abilityBase(side, idx, names, mega);
      return over.reduce((acc, o) => acc * (1 - o.p) + o.p * (names.has(o.name) ? 1 : 0), base);
    }
    return abilityBase(side, idx, names, mega);
  };
  const abilityBase = (side: SideId, idx: number, names: ReadonlySet<string>, mega = false): number => {
    if (side === 'me') {
      const mon = state.sides.me.team[idx];
      return names.has(toMyCalcMon(mon, mega ? {myForm: megaFormeOf(mon)} : {}).ability ?? '') ? 1 : 0;
    }
    const p = oppAbil(idx);
    let t = 0;
    for (const n of names) t += p[n] ?? 0;
    return clamp01(t);
  };
  /** P(the attacker's move meets the ability): Mold Breaker and its kin skip abilities flagged `breakable` (M7b A10). */
  const abilityVs = (X: Actor, side: SideId, idx: number, names: ReadonlySet<string>, mega = false): number => {
    const p = abilityIs(side, idx, names, mega);
    if (p <= 0 || X.idx < 0) return p;
    let breakable = 0;
    for (const n of names) if (BREAKABLE_READ.has(n)) breakable = 1;
    return breakable ? p * (1 - abilityIs(X.side, X.idx, MOLD_BREAKER, X.mega)) : p;
  };
  /** P(a bench mon of the side has one of these abilities), averaged over the bench (the replacement is not known). */
  const benchRate = (side: SideId, names: ReadonlySet<string>): number => {
    const b = benchOf(side);
    return b.length ? b.reduce((s, i) => s + abilityIs(side, i, names), 0) / b.length : 0;
  };
  /** P(the mon holds `name` and it is not used up). */
  const itemIs = (side: SideId, idx: number, name: string): number => {
    const m = state.sides[side].team[idx];
    if (m.revealed.itemConsumed || state.field.magicRoom) return 0; // Magic Room turns every item off (M7b A12)
    return side === 'me' ? (heldItem(m) === name ? 1 : 0) : clamp01(itemProbs(state, idx)[name] ?? 0);
  };
  /** P(the mon holds an item), P(it is a Choice item) and P(it is a Mega Stone). */
  const itemTraits = (side: SideId, idx: number): {has: number; choice: number; stone: number} => {
    if (side === 'me') {
      const it = heldItem(state.sides.me.team[idx]) ?? undefined;
      return {has: it ? 1 : 0, choice: isChoiceItem(it) ? 1 : 0, stone: it && (lookupItem(it) as {megaStone?: unknown} | undefined)?.megaStone ? 1 : 0};
    }
    const probs = itemProbs(state, idx);
    let choice = 0, stone = 0;
    for (const [n, w] of Object.entries(probs)) {
      if (isChoiceItem(n)) choice += w;
      if ((lookupItem(n) as {megaStone?: unknown} | undefined)?.megaStone) stone += w;
    }
    return {has: 1 - clamp01(probs['(none)'] ?? 0), choice: clamp01(choice), stone: clamp01(stone)};
  };
  /** HP% change at the end of the turn per slot (positive heals) and stage changes this turn per slot (M7b A5). */
  const eot: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  const stages: Record<SideId, [StageDelta, StageDelta]> = {me: [{}, {}], opp: [{}, {}]};
  /** P(a stat drop lands on the mon in this slot this turn): self drops and Intimidate. White Herb and Unburden read it. */
  const dropP: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  const addStage = (side: SideId, slot: Slot, stat: StageStat, v: number) => { stages[side][slot][stat] = (stages[side][slot][stat] ?? 0) + v; };
  /** Unburden: an item used up this turn doubles the holder's Speed from the next turn on (M7b A8), valued as Speed stages. */
  const unburdenGain = (side: SideId, slot: Slot, idx: number, p: number): void => {
    if (p > 0) addStage(side, slot, 'spe', UNBURDEN_STAGES * p * abilityIs(side, idx, UNBURDEN));
  };
  // ---- field after switch-ins and Mega Evolutions ----
  // Later setters win: opposing Megas, opposing switch-ins, my switch-ins, my Mega.
  let field: FieldState | undefined;
  const setField = (e: {weather?: string; terrain?: string} | undefined) => {
    if (e) field = {...(field ?? order.field), ...(e.weather ? {weather: e.weather} : {}), ...(e.terrain ? {terrain: e.terrain} : {})};
  };
  const setterOf = (side: SideId, idx: number, mega = false) => {
    for (const [names, e] of SETTERS) if (abilityIs(side, idx, names, mega) >= 0.5) return e;
    return undefined;
  };
  for (const s of SLOTS) {
    const a = actors.opp[s];
    if (a.idx < 0 || a.kind === 'pass' || a.kind === 'switch') continue;
    const mon = state.sides.opp.team[a.idx];
    if (mon.fainted) continue;
    // An unrevealed Mega set Mega Evolves before moves: only what the Mega brings counts here.
    const brought = oppSplit(a.idx).mega;
    for (const [names, e] of SETTERS) if ([...names].reduce((t, n) => t + (brought[n] ?? 0), 0) >= 0.5) setField(e);
  }
  for (const side of ['opp', 'me'] as SideId[]) {
    for (const s of SLOTS) {
      const a = actors[side][s];
      if (a.kind === 'switch' && typeof a.switchTo === 'number') setField(setterOf(side, a.switchTo));
    }
  }
  const megaActor = actors.me.find(a => a.mega && a.kind !== 'switch');
  if (megaActor) setField(setterOf('me', megaActor.idx, true));
  // Fairy Aura and Dark Aura raise the moves of that type for everyone while a holder is on the field (A10).
  const holds = (a: Actor, names: ReadonlySet<string>): boolean => {
    if (a.kind === 'pass') return false;
    if (a.kind === 'switch') return typeof a.switchTo === 'number' && abilityIs(a.side, a.switchTo, names) >= 0.5;
    if (a.idx < 0 || state.sides[a.side].team[a.idx].fainted) return false;
    return abilityIs(a.side, a.idx, names, a.mega) >= 0.5;
  };
  const onField = [...actors.me, ...actors.opp];
  const fairyAura = onField.some(a => holds(a, FAIRY_AURA)), darkAura = onField.some(a => holds(a, DARK_AURA));
  if (fairyAura || darkAura) field = {...(field ?? order.field), ...(fairyAura ? {fairyAura: true} : {}), ...(darkAura ? {darkAura: true} : {})};
  /** The holder of Mega Sol attacks as if it were sunny. */
  const fieldFor = (X: Actor): FieldState | undefined =>
    abilityIs(X.side, X.idx, MEGA_SOL, X.mega) >= 0.5 ? {...(field ?? order.field), weather: 'Sun'} : field;
  const fieldNow = field ?? order.field;
  /** The seed item eaten before any move because a terrain started this turn (Unburden then doubles the holder's Speed). */
  function seedNow(): string | undefined {
    const t = fieldNow.terrain ?? '';
    if (t === (order.field.terrain ?? '')) return undefined;
    return TERRAIN_SEEDS[(/(electric|grassy|psychic|misty)/i.exec(t)?.[1] ?? '').toLowerCase()]?.item;
  }
  const typesOf = (side: SideId, idx: number): string[] => (lookupSpecies(currentForme(state.sides[side].team[idx])) as {types?: string[]} | undefined)?.types ?? [];
  /** P(the mon survives one hit from full HP): Sturdy always, Focus Sash only while the item is not used up. */
  const sashP = (side: SideId, idx: number, by?: Actor, chip: {item: number; any: number} = {item: 0, any: 0}): number => {
    const m = state.sides[side].team[idx];
    const used = m.revealed.itemConsumed;
    const ignored = by ? abilityIs(by.side, by.idx, MOLD_BREAKER, by.mega) : 0;
    // Both only hold from full HP (M7c C10): `chip.item` is P(already chipped) given the Sash, `chip.any` given Sturdy (a Life Orb holder is not a Sash holder).
    if (side === 'me') {
      const sashHolds = !used && heldItem(m) === 'Focus Sash' ? 1 - chip.item : 0;
      const sturdyHolds = m.set?.ability === 'Sturdy' && ignored < 1 ? 1 - chip.any : 0;
      return Math.max(sashHolds, sturdyHolds);
    }
    const sash = (used ? 0 : itemProbs(state, idx)['Focus Sash'] ?? 0) * (1 - chip.item);
    return clamp01(1 - (1 - sash) * (1 - (oppAbil(idx)['Sturdy'] ?? 0) * (1 - ignored) * (1 - chip.any)));
  };
  // ---- entry hazards (M7c C8) ----
  const sideHz = (side: SideId): Hazards | undefined => state.field.sides[side].hazards;
  const hzKey = (h: Hazards | undefined): string => (h ? `${h.stealthRock ? 1 : 0}${h.spikes ?? 0}${h.toxicSpikes ?? 0}${h.stickyWeb ? 1 : 0}` : '0000');
  const entryMemo = new Map<string, EntryEffect>();
  /** What the hazards do to team mon `idx` when it enters (grounding, types and abilities of the entering forme). */
  const entryOne = (side: SideId, idx: number, hz: Hazards | undefined = sideHz(side)): EntryEffect => {
    if (!hasHazard(hz)) return NO_ENTRY;
    const key = `${side}${idx}|${hzKey(hz)}`;
    let e = entryMemo.get(key);
    if (!e) {
      const m = state.sides[side].team[idx];
      e = entryEffect({
        types: typesOf(side, idx), grounded: isGrounded(state, {side, idx}), magicGuard: abilityIs(side, idx, MAGIC_GUARD),
        poisonBlocked: m.status ? 1 : abilityIs(side, idx, POISON_BLOCKERS), misty: /misty/i.test(order.field.terrain ?? ''),
      }, hz);
      entryMemo.set(key, e);
    }
    return e;
  };
  const entryMean = (side: SideId, ids: readonly number[], hz?: Hazards): EntryEffect => {
    if (!ids.length) return NO_ENTRY;
    const t = {hpPct: 0, psn: 0, tox: 0, web: 0, absorbs: 0};
    for (const i of ids) {
      const e = hz === undefined ? entryOne(side, i) : entryOne(side, i, hz);
      t.hpPct += e.hpPct; t.psn += e.psn; t.tox += e.tox; t.web += e.web; t.absorbs += e.absorbs;
    }
    return {hpPct: t.hpPct / ids.length, psn: t.psn / ids.length, tox: t.tox / ids.length, web: t.web / ids.length, absorbs: t.absorbs / ids.length};
  };
  /** Opposing species not seen yet: the replacement of an opposing switch or pivot is one of them. */
  const unseenOpp = (): number[] => {
    const u = state.sides.opp.team.map((m, i) => (!m.brought && !m.fainted ? i : -1)).filter(i => i >= 0);
    return u.length ? u : benchOf('opp');
  };
  /**
   * Hazards a foe sets on `side` before the leaver's exit this turn (M7c C11): each foe status setter that goes off, weighted by P(it acts
   * before the actor whose move sends the mon out). Two mons of one side are a 50/50 split, as for U-turn. Magic Bounce is not read here.
   */
  const laidBefore = (side: SideId, l: Leaver): {kind: HazardKind; p: number}[] => {
    const cause = actors[l.after.side][l.after.slot];
    const out: {kind: HazardKind; p: number}[] = [];
    for (const Y of actors[other(side)]) {
      const kind = Y.kind === 'status' && Y.idx >= 0 && Y.id && !HAZARD_ON_HIT.has(Y.id) ? HAZARD_SETTERS[Y.id] : undefined;
      if (!kind || state.sides[Y.side].team[Y.idx].fainted) continue;
      const first = Y === cause ? 1 : Y.side === cause.side ? 0.5 : before(Y, cause);
      const p = clamp01(tryEst(Y) * first);
      if (p > 1e-9) out.push({kind, p});
    }
    return out;
  };
  /** The entry effect is the first-order mix `e0 + sum p (e(hz + kind) - e0)` over the early setters. */
  const entryAt = (side: SideId, slot: Slot, rep: boolean, pick?: number): {e: EntryEffect; w: number} | undefined => {
    if (rep) {
      const l = leaverAt(side, slot);
      if (!l) return undefined;
      const hz0 = sideHz(side), early = laidBefore(side, l);
      if (!hasHazard(hz0) && !early.length) return undefined;
      const ids = pick !== undefined ? [pick] : l.mix ?? (l.to === 'unknown' ? (side === 'opp' ? unseenOpp() : benchOf(side)) : [l.to]);
      const at = (hz: Hazards | undefined): EntryEffect => (hasHazard(hz) ? entryMean(side, ids, hz) : NO_ENTRY);
      const e0 = at(hz0), t = {...e0};
      for (const {kind, p} of early) {
        const d = at(withHazard(hz0, kind));
        t.hpPct += p * (d.hpPct - e0.hpPct); t.psn += p * (d.psn - e0.psn); t.tox += p * (d.tox - e0.tox);
        t.web += p * (d.web - e0.web); t.absorbs += p * (d.absorbs - e0.absorbs);
      }
      return {e: t, w: l.p ?? 1};
    }
    if (!hasHazard(sideHz(side))) return undefined;
    const a = actors[side][slot];
    if (a.kind !== 'switch' || a.switchTo === undefined) return undefined;
    return {e: a.switchTo === 'unknown' ? entryMean(side, side === 'opp' ? unseenOpp() : benchOf(side)) : entryOne(side, a.switchTo), w: 1};
  };
  /** P(opponent actor `o` acts before my actor `m`), moves included. */
  const oppBeforeMe = (o: Actor, m: Actor): number =>
    beforeProb(order, o.idx, m.idx, o.move, m.move, myFormOf(m.slot), field, seedNow());
  /** P(X acts before A) for X, A on opposite sides. */
  const before = (X: Actor, A: Actor): number => (X.side === 'opp' ? oppBeforeMe(X, A) : 1 - oppBeforeMe(A, X));

  const nTargets = (X: Actor): 1 | 2 => {
    const cls = targetClass(X.move!, X.idx >= 0 && onPsychicTerrain(state, {side: X.side, idx: X.idx}));
    if (cls === 'spreadFoes') return live(other(X.side)).length >= 2 ? 2 : 1;
    if (cls === 'spreadAll') return live(other(X.side)).length + live(X.side).length - 1 >= 2 ? 2 : 1;
    return 1;
  };
  const isSpread = (X: Actor): boolean => {
    const c = targetClass(X.move!, X.idx >= 0 && onPsychicTerrain(state, {side: X.side, idx: X.idx}));
    return c === 'spreadFoes' || c === 'spreadAll';
  };
  const contact = (X: Actor): boolean => !!(lookupMove(X.move!) as {flags?: {contact?: number}} | undefined)?.flags?.contact && abilityIs(X.side, X.idx, LONG_REACH, X.mega) < 0.5;
  const SOUND_MOVE = (name: string): boolean => !!(lookupMove(name) as {flags?: {sound?: number}} | undefined)?.flags?.sound;
  const helped = (X: Actor): boolean => actors[X.side][partner(X.slot)].kind === 'helping';

  /** P(a mon is forced out or stopped before it acts): forced switches, Eject Button (M7b A9), Throat Chop and Taunt (A11). */
  const forcedP = new Map<Actor, number>();
  /** P(the mon is paralysed / burned by a faster move before it acts this turn) (M7c C12b). Sleep joins `forcedP`: it never wakes the same turn. */
  const parP = new Map<Actor, number>();
  const burnP = new Map<Actor, number>();
  /** Encore locks that land before the target acts: the repeated move's own effect is added at the end (M7c C12d). */
  const encoreRuns: {V: Actor; move: string; p: number; lastTarget?: 0 | 1}[] = [];
  // ---- Substitute (M7c C7) ----
  /** P(the move goes through a Substitute): sound moves, `bypasssub` moves and Infiltrator. */
  const bypassesSub = (X: Actor): number => {
    const m = lookupMove(X.move!) as {flags?: {sound?: number; bypasssub?: number}} | undefined;
    return m?.flags?.sound || m?.flags?.bypasssub ? 1 : abilityIs(X.side, X.idx, INFILTRATOR, X.mega);
  };
  /** The actor that sets up a new Substitute in a slot this turn (the user has more than 25% HP). */
  const subSetter = (side: SideId, slot: Slot): Actor | undefined => {
    const T = actors[side][slot];
    return T.kind === 'status' && T.id === 'substitute' && T.idx >= 0 && state.sides[side].team[T.idx].hpPct > 25 ? T : undefined;
  };
  /** HP% (of max) of the Substitute that stands in the slot when `X` hits: the one up at turn start, plus a new one that goes up first (weighted). */
  const subPool = (X: Actor, side: SideId, slot: Slot, idx: number | 'unknown'): number => {
    const old = idx === 'unknown' ? 0 : state.sides[side].team[idx].volatiles?.substitute ?? 0;
    const T = subSetter(side, slot);
    return old + (T && old === 0 ? 25 * tryEst(T) * before(T, X) : 0);
  };
  /** P(a hit of `X` lands on the Substitute, so its secondary effects and its status are blocked). */
  const subCover = (X: Actor, side: SideId, slot: Slot, idx: number | 'unknown'): number => {
    if (idx === 'unknown') return 0;
    const old = (state.sides[side].team[idx].volatiles?.substitute ?? 0) > 0 ? 1 : 0;
    const T = subSetter(side, slot);
    return (old || (T ? clamp01(tryEst(T) * before(T, X)) : 0)) * (1 - bypassesSub(X));
  };

  // ---- weather and terrain changed by moves this turn (M7c C11) ----
  type FieldPatch = {weather?: string; terrain?: string | null};
  const SAME_WEATHER: Readonly<Record<string, RegExp>> = {Sun: /sun|desolate/i, Rain: /rain|primordial/i, Sand: /sand/i, Snow: /snow|hail/i};
  const fcMemo = new Map<Actor, number>();
  /** P(the actor's move changes the field): it goes off, the field is not already as set, a terrain clear needs a terrain up, and Defog must land. */
  const fieldChangeP = (Y: Actor): number => {
    const spec = Y.kind === 'status' && Y.idx >= 0 && Y.id ? FIELD_MOVE_EFFECT[Y.id] : undefined;
    if (!spec || state.sides[Y.side].team[Y.idx].fainted) return 0;
    let p = fcMemo.get(Y);
    if (p !== undefined) return p;
    const wxNow = fieldNow.weather ?? '', tNow = fieldNow.terrain ?? '';
    if (spec.weather && SAME_WEATHER[spec.weather].test(wxNow)) p = 0;
    else if (spec.terrain && new RegExp(spec.terrain, 'i').test(tNow)) p = 0;
    else if (spec.terrain === null && !tNow) p = 0;
    else p = clamp01(tryEst(Y) * (Y.id === 'defog' ? hitsOf(Y).reduce((t, h) => t + h.share * landed(landsCore(Y, h.tSide, h.tSlot)), 0) : 1));
    fcMemo.set(Y, p);
    return p;
  };
  /** The strongest field change that goes off before `X` acts, and P(it does). One change per hit (a first-order mix). Two mons of one side are a 50/50 split. */
  const fieldChangeBefore = (X: Actor): {p: number; patch: FieldPatch} | undefined => {
    let best: {p: number; patch: FieldPatch} | undefined;
    for (const Y of actors4) {
      if (Y === X || !Y.id || !FIELD_MOVE_EFFECT[Y.id]) continue;
      const base = fieldChangeP(Y);
      if (base <= 1e-9) continue;
      const p = clamp01(base * (Y.side === X.side ? 0.5 : before(Y, X)));
      if (p > (best?.p ?? 1e-9)) best = {p, patch: FIELD_MOVE_EFFECT[Y.id]};
    }
    return best;
  };
  /** The field with a change on it. A Mega Sol attacker keeps its sun. */
  const patchField = (f: FieldState, patch: FieldPatch, keepSun: boolean): FieldState =>
    ({...f, ...(patch.weather && !keepSun ? {weather: patch.weather} : {}), ...('terrain' in patch ? {terrain: patch.terrain} : {})});

  // ---- the lands-core: everything that stops a hit except redirection and being KO'd ----
  const flags: PairFlags = {spreadBlockedByWideGuard: false, redirected: false, koNeedsOutspeed: false, flinchMe: [0, 0], protectFailsLast: [false, false]};

  /** A Protect-family move fails when no other mon is going to move after it: the others all switch or pass (the reducer's `TurnEnded` rule, M7c C3). */
  const lastMover = (g: Actor): boolean => ![...actors.me, ...actors.opp].some(a => a !== g && a.idx >= 0 && a.kind !== 'switch' && a.kind !== 'pass');
  const NO_LAND = {full: 0, pierce: 0};
  /** The mon charged this move last turn, so it strikes now (M7c C10). */
  const striking = (A: Actor): boolean => {
    const c = A.idx >= 0 && A.id ? state.sides[A.side].team[A.idx].volatiles?.charging : undefined;
    return !!c && moveId(c.move) === A.id;
  };
  /** The actor's move is the first turn of a two-turn move: it charges and deals nothing yet (Solar Beam in sun and Electro Shot in rain skip it). */
  const chargesNow = (A: Actor): boolean => {
    if (!A.id || striking(A)) return false;
    // `fieldFor` already gives a Mega Sol attacker its sun, by the chance that it has the ability.
    return needsCharge(A.id, (fieldFor(A) ?? fieldNow).weather ?? '', false);
  };
  /**
   * P(X's move finds the target of the slot out of reach): the target is in the air, underground, underwater or in the shadows. On the charge
   * turn that holds when the target's move goes first and is not stopped; on the strike turn, until the target's own move comes (M7c C10).
   * A move on the list of exceptions, and No Guard on either mon, go through.
   */
  const outOfReach = (X: Actor, tSide: SideId, tSlot: Slot): number => {
    const T = actors[tSide][tSlot];
    if (T === X || T.idx < 0 || T.kind !== 'attack' || !T.id || !SEMI_INVULNERABLE[T.id] || !X.id) return 0;
    const sa = statusActs(state, T.side, T.idx, T.move, shareOf(T.idx));
    const moves = (1 - (forcedP.get(T) ?? 0)) * (1 - flinch[T.side][T.slot]) * sa.pass * (1 - sa.selfHit) * sa.par;
    const held = striking(T) ? 1 - before(T, X) : chargesNow(T) ? before(T, X) * moves : 0;
    if (held <= 0 || SEMI_INVULNERABLE[T.id].includes(X.id)) return 0;
    const noGuard = 1 - (1 - abilityIs(X.side, X.idx, NO_GUARD, X.mega)) * (1 - abilityIs(tSide, T.idx, NO_GUARD, T.mega));
    return clamp01(held * (1 - noGuard));
  };
  /**
   * `full`: P(the hit lands at full strength). `pierce`: P(it lands through Protect or a guard at 1/4 damage:
   * Unseen Fist, Piercing Drill).
   */
  function landsCore(X: Actor, tSide: SideId, tSlot: Slot, ally = false): {full: number; pierce: number} {
    const o = occ(tSide, tSlot);
    if (!o) return NO_LAND;
    const id = X.id!;
    const wx = (fieldFor(X) ?? fieldNow).weather ?? '';
    let l = accuracyOf(X.move!, {weather: wx});
    // Thunder, Hurricane and Blizzard after a weather move that goes off first (M7c C11).
    if (WEATHER_ACCURACY[id] && X.idx >= 0 && abilityIs(X.side, X.idx, MEGA_SOL, X.mega) < 0.5) {
      const fc = fieldChangeBefore(X);
      if (fc?.patch.weather) l = (1 - fc.p) * l + fc.p * accuracyOf(X.move!, {weather: fc.patch.weather});
    }
    if (l < 1 && X.idx >= 0) {
      l = Math.min(1, l * (1 + (COMPOUND_EYES_ACC - 1) * abilityIs(X.side, X.idx, COMPOUND_EYES, X.mega)) * (1 + (WIDE_LENS_ACC - 1) * itemIs(X.side, X.idx, 'Wide Lens')));
    }
    if (l < 1 && o.idx !== 'unknown') {
      const ng = 1 - (1 - abilityIs(X.side, X.idx, NO_GUARD, X.mega)) * (1 - abilityIs(tSide, o.idx, NO_GUARD));
      l += (1 - l) * ng;
    }
    if (X.kind === 'status' && !ally && o.idx !== 'unknown') {
      l *= 1 - subCover(X, tSide, tSlot, o.idx);
      l *= 1 - abilityVs(X, tSide, o.idx, GOOD_AS_GOLD);
      if (typesOf(tSide, o.idx).includes('Dark')) l *= 1 - abilityIs(X.side, X.idx, PRANKSTER, X.mega);
    }
    if (SOUND_MOVE(X.move!) && o.idx !== 'unknown') l *= 1 - abilityVs(X, tSide, o.idx, SOUNDPROOF);
    // Powder moves: Grass types and Overcoat are immune (M7c C3).
    if (POWDER_MOVES.has(id) && !ally && o.idx !== 'unknown') l *= 1 - Math.max(typesOf(tSide, o.idx).includes('Grass') ? 1 : 0, abilityVs(X, tSide, o.idx, POWDER_IMMUNE));
    // Armor Tail and Queenly Majesty stop a priority move aimed at either mon of their side.
    if (!ally && X.pPos > 0) {
      const blk = anyHere(tSide, m => abilityVs(X, tSide, m.idx, PRIORITY_BLOCKERS, m.mega));
      l *= 1 - X.pPos * blk;
    }
    // A two-turn move deals nothing on its charge turn; the strike turn lands as usual (M7c C10). Champions has no Power Herb (`lookupItem` finds none).
    if (chargesNow(X)) return NO_LAND;
    if (!ally) l *= 1 - outOfReach(X, tSide, tSlot);
    if (!ally && X.pPos > 0 && /psychic/i.test(fieldNow.terrain ?? '') && o.idx !== 'unknown') l *= 1 - X.pPos * isGrounded(state, {side: tSide, idx: o.idx}, tSide === 'opp' ? shareOf(o.idx) : 0);
    const bypass = contact(X) ? abilityIs(X.side, X.idx, BYPASS_PROTECT, X.mega) : 0;
    let open = 1, through = 1;
    const block = (b: number) => { open *= 1 - b; through *= 1 - b * (1 - bypass); };
    const target = actors[tSide][tSlot];
    // Feint and the other `breaksProtect` moves go through Protect and the guards (A11). A Taunted mon's status move fails.
    // A guard user also fails when Fake Out flinches it first or its status stops it (M7c C3). `stat` is not built yet, so ask `statusActs`.
    const notStopped = (g: Actor): number => {
      if (g.idx < 0) return 1 - (forcedP.get(g) ?? 0);
      if (lastMover(g)) return 0;
      const sa = statusActs(state, g.side, g.idx, g.move, shareOf(g.idx));
      return (1 - (forcedP.get(g) ?? 0)) * (1 - flinch[g.side][g.slot]) * sa.pass * (1 - sa.selfHit) * sa.par;
    };
    if (target.kind === 'protect' && target.idx >= 0 && !BREAKS_PROTECT.has(id)) block(protectSuccess(state.sides[tSide].team[target.idx].protectStreak) * notStopped(target));
    for (const g of actors[tSide]) {
      if (BREAKS_PROTECT.has(id)) break;
      if (g.kind === 'wide' && isSpread(X)) {
        block(notStopped(g));
        if (X.side === 'me' && tSide === 'opp') flags.spreadBlockedByWideGuard = true;
      }
      if (g.kind === 'quick' && X.pPos > 0) block(X.pPos * clamp01(before(g, X)) * notStopped(g));
    }
    let tail = 1;
    // Upper Hand works only against a damaging priority move; it fails against status moves, Protect and non-priority moves (M7c C3; data/moves.ts upperhand onTry).
    if (id === 'upperhand') {
      const t = actors[tSide][tSlot];
      tail = t.kind === 'attack' ? t.pPos : 0;
    }
    if (id === 'suckerpunch') {
      const t = actors[tSide][tSlot];
      if (t.kind !== 'attack') return NO_LAND;
      tail = 1 - clamp01(before(t, X));
    }
    return {full: Math.max(0, l * open * tail), pierce: Math.max(0, l * (through - open) * tail)};
  }
  const landed = (c: {full: number; pierce: number}): number => c.full + c.pierce;

  // ---- Fake Out flinch ----
  const flinch: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const F of actors[side]) {
      if (F.kind !== 'attack' || F.id !== 'fakeout') continue;
      const tSide = other(side);
      const slotsHit = F.target?.kind === 'foe' ? [F.target.slot!] : [];
      for (const ts of slotsHit) {
        const T = actors[tSide][ts];
        const o = occ(tSide, ts);
        if (!o || T.kind === 'switch' || T.kind === 'pass' || o.idx === 'unknown') continue;
        const imm = abilityVs(F, tSide, o.idx, FLINCH_IMMUNE, T.mega);
        // Armor Tail and Queenly Majesty stop the move itself, so the lands-core already counts them.
        const f = landed(landsCore(F, tSide, ts)) * before(F, T) * (1 - imm);
        flinch[tSide][ts] = 1 - (1 - flinch[tSide][ts]) * (1 - f);
      }
    }
  }
  flags.flinchMe = [flinch.me[0], flinch.me[1]];

  // ---- hits: targets with redirection ----
  const attackers = [...actors.me, ...actors.opp].filter(a => a.kind === 'attack' || (a.kind === 'status' && (a.target?.kind === 'foe' || a.target?.kind === 'spreadFoes' || a.target?.kind === 'spreadAll')));
  /** Ally Switch (+2): the user and its partner swap places before the hit, so a single-target move aimed at either goes to the other (M7c C7). */
  const viaAllySwitch = (X: Actor, hits: Hit[]): Hit[] => {
    const S = actors[other(X.side)];
    const A = S.find(g => g.id === 'allyswitch' && g.kind === 'status' && g.idx >= 0);
    if (!A || X.target?.kind === 'spreadFoes' || X.target?.kind === 'spreadAll') return hits;
    const mon = state.sides[A.side].team[A.idx];
    const streak = mon.lastMove && moveId(mon.lastMove) === 'allyswitch' ? mon.allySwitchStreak ?? 1 : 0;
    const p = clamp01(tryEst(A) * Math.pow(1 / 3, streak) * before(A, X));
    if (p <= 0 || !occ(A.side, 0) || !occ(A.side, 1)) return hits;
    const out: Hit[] = [];
    for (const h of hits) {
      if (h.ally || h.tSide !== A.side || h.rep) { out.push(h); continue; }
      out.push({...h, share: h.share * (1 - p)}, {...h, tSlot: partner(h.tSlot), share: h.share * p});
    }
    return out.filter(h => h.share > 1e-12);
  };
  const hitsOf = (X: Actor): Hit[] => viaAllySwitch(X, hitsRaw(X));
  const hitsRaw = (X: Actor): Hit[] => {
    const t = X.target!;
    const tSide = other(X.side);
    const out: Hit[] = [];
    if (t.kind === 'spreadFoes' || t.kind === 'spreadAll') {
      for (const s of SLOTS) if (occ(tSide, s) && !isCommanding(state, tSide, s)) out.push({X, tSide, tSlot: s, share: 1});
      if (t.kind === 'spreadAll') {
        const p = partner(X.slot);
        if (live(X.side).includes(p)) out.push({X, tSide: X.side, tSlot: p, share: 1, ally: true});
      }
      return out;
    }
    if (t.kind !== 'foe') return out;
    let ts = t.slot as Slot;
    if (!occ(tSide, ts)) {
      const alt = partner(ts);
      if (occ(tSide, alt)) ts = alt; else return out;
    }
    // A Tatsugiri inside Dondozo cannot be hit: the move fails.
    if (isCommanding(state, tSide, ts)) return out;
    // Follow Me / Rage Powder on the partner of the target.
    const R = actors[tSide][partner(ts)];
    if (R.kind === 'redirect' && R.idx >= 0 && occ(tSide, partner(ts)) && X.id !== 'snipeshot') {
      const stalwart = abilityIs(X.side, X.idx, REDIRECT_IMMUNE, X.mega);
      const powder = R.id === 'ragepowder'
        ? Math.max(typesOf(X.side, X.idx).includes('Grass') ? 1 : 0, abilityIs(X.side, X.idx, POWDER_IMMUNE, X.mega)) : 0;
      const rFirst = R.side === 'opp' ? oppBeforeMe(R, X) : 1 - oppBeforeMe(X, R);
      const pr = clamp01(rFirst * (1 - flinch[tSide][R.slot]) * (1 - stalwart) * (1 - powder));
      if (pr > 0) {
        flags.redirected = true;
        out.push({X, tSide, tSlot: partner(ts), share: pr});
        if (pr < 1) out.push({X, tSide, tSlot: ts, share: 1 - pr});
        return out;
      }
    }
    // Lightning Rod and Storm Drain draw single-target moves of their type, from either side.
    const drawers = DRAW_ABILITY[(lookupMove(X.move!) as {type?: string} | undefined)?.type ?? ''];
    if (drawers && X.id !== 'snipeshot') {
      const free = 1 - abilityIs(X.side, X.idx, REDIRECT_IMMUNE, X.mega);
      let left = 1;
      const cands: {side: SideId; slot: Slot; p: number}[] = [];
      for (const s of SLOTS) {
        const o = occ(tSide, s);
        if (s !== ts && o && o.idx !== 'unknown') cands.push({side: tSide, slot: s, p: abilityVs(X, tSide, o.idx, drawers)});
      }
      {
        // The user's own partner draws too, from either side (M7c C10): the opponent's ally is read from the ability posterior.
        const p = partner(X.slot), o = occ(X.side, p);
        if (o && o.idx !== 'unknown' && actors[X.side][p].idx >= 0 && !state.sides[X.side].team[actors[X.side][p].idx].fainted) cands.push({side: X.side, slot: p, p: abilityIs(X.side, o.idx, drawers)});
      }
      const drawn: Hit[] = [];
      for (const c of cands) {
        const share = left * c.p * free;
        if (share <= 0) continue;
        drawn.push(c.side === tSide ? {X, tSide, tSlot: c.slot, share} : {X, tSide: X.side, tSlot: c.slot, share, ally: true});
        left -= share;
      }
      if (drawn.length) {
        out.push(...drawn);
        if (left > 1e-9) out.push({X, tSide, tSlot: ts, share: left});
        return out;
      }
    }
    out.push({X, tSide, tSlot: ts, share: 1});
    return out;
  };
  /** P(X acts after the leaver's slot has changed hands): 0 for a hit from the leaver's own side or from the actor it leaves after. */
  const afterLeave = (X: Actor, l: Leaver): number => {
    if (X.side === l.side) return 0;
    const A = actors[l.after.side][l.after.slot];
    if (A === X) return 0;
    if (A.kind === 'pass' || A.kind === 'switch' || A.idx < 0) return (l.p ?? 1);
    // Order between two mons of the same side is not modelled: an even split (M7b A9 may refine it).
    if (A.side === X.side) return (l.p ?? 1) * 0.5;
    return (l.p ?? 1) * clamp01(1 - before(X, A));
  };
  /** A hit on a slot whose occupant leaves goes to the replacement for the part of the time the hitter acts later. */
  const splitLeaves = (X: Actor, hits: Hit[]): Hit[] => {
    if (!leaversAll.length) return hits;
    const out: Hit[] = [];
    for (const h of hits) {
      const l = h.ally ? undefined : leaverAt(h.tSide, h.tSlot);
      const w = l ? afterLeave(X, l) : 0;
      if (w <= 0) { out.push(h); continue; }
      if (w < 1) out.push({...h, share: h.share * (1 - w)});
      out.push({...h, share: h.share * w, rep: true});
    }
    return out;
  };
  const actors4 = [...actors.me, ...actors.opp];
  // Sleep, freeze, paralysis and confusion (M7b A4). Order in the game: sleep and freeze, flinch, confusion, paralysis.
  const stat = new Map<Actor, StatusActs>();
  for (const a of actors4) if (a.kind !== 'switch' && a.kind !== 'pass' && a.idx >= 0 && !state.sides[a.side].team[a.idx].fainted) stat.set(a, statusActs(state, a.side, a.idx, a.move, shareOf(a.idx)));
  /** P(the mon gets to try its move): not asleep or frozen, not flinched, not KO'd first, not forced out. */
  const actsGiven = (A: Actor, tryP: number): number => {
    const s = stat.get(A);
    return s ? tryP * (1 - s.selfHit) * s.par * (1 - FULL_PARALYSIS * (parP.get(A) ?? 0)) : tryP;
  };
  const tryOf = (A: Actor, ko: number): number => (stat.get(A)?.pass ?? 1) * (1 - flinch[A.side][A.slot]) * (1 - ko) * (1 - (forcedP.get(A) ?? 0));
  /** P(the actor's move goes off), before any KO by an attack: the chance a pivot happens needs it. */
  const tryEst = (A: Actor): number => actsGiven(A, tryOf(A, 0));
  /** Chance of a secondary effect landing on the hit's target: Serene Grace doubles it, Shield Dust stops it (M7b A11). */
  const secChance = (X: Actor, h: Hit, c: number): number => {
    const o = occ(h.tSide, h.tSlot, h.rep);
    if (!o || o.idx === 'unknown' || h.ally) return 0;
    const base = Math.min(1, c / 100 * (1 + abilityIs(X.side, X.idx, SERENE_GRACE, X.mega)));
    return base * (1 - abilityVs(X, h.tSide, o.idx, SHIELD_DUST)) * (1 - subCover(X, h.tSide, h.tSlot, o.idx));
  };
  // Flinch from a damaging move: the target must not have moved yet. Fake Out is counted above (A11).
  for (const X of [...actors.me, ...actors.opp]) {
    const sec = X.kind === 'attack' && X.id && X.id !== 'fakeout' ? SECONDARY[X.id]?.find(e => e.flinch) : undefined;
    if (!sec) continue;
    const t = tryEst(X);
    for (const h of hitsOf(X)) {
      const T = actors[h.tSide][h.tSlot];
      const o = occ(h.tSide, h.tSlot);
      if (!o || T.kind === 'switch' || T.kind === 'pass' || h.ally || o.idx === 'unknown') continue;
      const imm = abilityVs(X, h.tSide, o.idx, FLINCH_IMMUNE, T.mega);
      const f = secChance(X, h, sec.c) * t * h.share * landed(landsCore(X, h.tSide, h.tSlot)) * before(X, T) * (1 - imm);
      flinch[h.tSide][h.tSlot] = 1 - (1 - flinch[h.tSide][h.tSlot]) * (1 - f);
    }
  }
  flags.flinchMe = [flinch.me[0], flinch.me[1]];
  for (const g of actors.me) if (g.idx >= 0 && (g.kind === 'protect' || g.kind === 'wide' || g.kind === 'quick') && lastMover(g)) flags.protectFailsLast[g.slot] = true;
  const allHits = new Map<Actor, Hit[]>();

  const dmgWith = (h: Hit, boost: Boost | undefined, friendGuard: boolean, idxOverride?: number, screen?: 'reflect' | 'lightScreen', chg?: FieldPatch, alt?: Alt): DamageSummary => {
    const X = h.X;
    if (idxOverride === undefined && h.rep && !h.ally) {
      const mix = leaverAt(h.tSide, h.tSlot)?.mix;
      if (mix && mix.length > 1) {
        const parts = mix.map(i => dmgWith(h, boost, friendGuard, i, screen, chg, alt));
        const avg = (f: (d: DamageSummary) => number) => parts.reduce((t, d) => t + f(d), 0) / parts.length;
        return {meanPct: avg(d => d.meanPct), minPct: Math.min(...parts.map(d => d.minPct)), maxPct: Math.max(...parts.map(d => d.maxPct)), koProb: avg(d => d.koProb), hpRatio: parts[0].hpRatio, warnings: parts[0].warnings};
      }
    }
    const o = idxOverride === undefined ? occ(h.tSide, h.tSlot, h.rep)! : {idx: idxOverride, hp: state.sides[h.tSide].team[idxOverride].hpPct};
    const n = nTargets(X);
    if (h.ally) {
      const j = o.idx as number;
      return X.side === 'me' ? table.ally(X.idx, X.move!, j) : table.oppAlly(X.idx, X.move!, j);
    }
    let fx = fieldFor(X);
    if (chg) fx = patchField(fx ?? order.field, chg, abilityIs(X.side, X.idx, MEGA_SOL, X.mega) >= 0.5);
    if (SCREEN_BREAKERS.has(X.id!)) {
      // Brick Break, Psychic Fangs and Raging Bull remove the target side's screens before the hit.
      const base = fx ?? order.field;
      fx = {...base, sides: {...base.sides, [h.tSide]: {...base.sides?.[h.tSide], reflect: false, lightScreen: false, auroraVeil: false}}};
    }
    if (friendGuard) {
      const base = fx ?? order.field;
      fx = {...base, sides: {...base.sides, [h.tSide]: {...base.sides?.[h.tSide], friendGuard: true}}};
    }
    if (screen) {
      const base = fx ?? order.field;
      fx = {...base, sides: {...base.sides, [h.tSide]: {...base.sides?.[h.tSide], [screen]: true}}};
    }
    if (X.side === 'me') return table.mine(X.idx, X.move!, o.idx, {targets: n, hh: helped(X), field: fx, mega: X.mega, boost, ...alt});
    return table.opp(X.idx, X.move!, o.idx as number, {targets: n, hh: helped(X), field: fx, boost, ...alt, myForm: o.idx === actors.me[h.tSlot].idx ? myFormOf(h.tSlot) : undefined});
  };
  /**
   * P(a screen that cuts this hit is set on the target's side before the hit lands, this turn): a setter on that side that
   * acts first, and no such screen up already. Aurora Veil needs snow. A screen breaker removes them first (M7c C5).
   */
  const screenP = (h: Hit): number => {
    const cat = moveCategory(h.X.move!);
    if (h.ally || h.rep || SCREEN_BREAKERS.has(h.X.id!) || (cat !== 'Physical' && cat !== 'Special')) return 0;
    const kinds = SCREENS_VS[cat];
    const up = state.field.sides[h.tSide];
    if (kinds.some(k => up[k])) return 0;
    let miss = 1;
    for (const Y of actors[h.tSide]) {
      const k = Y.kind === 'status' && Y.idx >= 0 && Y.id ? SCREEN_MOVES[Y.id] : undefined;
      if (!k || !kinds.includes(k) || (k === 'auroraVeil' && !isSnow(fieldNow.weather))) continue;
      miss *= 1 - clamp01(tryEst(Y) * before(Y, h.X));
    }
    return 1 - miss;
  };
  const mixDmg = (parts: [number, DamageSummary][]): DamageSummary => {
    if (parts.length === 1) return parts[0][1];
    const avg = (f: (d: DamageSummary) => number) => parts.reduce((t, [w, d]) => t + w * f(d), 0);
    return {
      meanPct: avg(d => d.meanPct), minPct: Math.min(...parts.map(x => x[1].minPct)), maxPct: Math.max(...parts.map(x => x[1].maxPct)),
      koProb: avg(d => d.koProb), hpRatio: parts[parts.length - 1][1].hpRatio, warnings: parts[parts.length - 1][1].warnings,
    };
  };
  /** Friend Guard on the target's partner cuts the damage to 0.75x; for an unknown partner the two results are mixed by P(Friend Guard). A screen set earlier this turn is mixed the same way. */
  const dmg = (h: Hit, boost?: Boost, alt?: Alt): DamageSummary => {
    const P = here(h.tSide, partner(h.tSlot));
    const pf = h.ally || !P ? 0 : abilityVs(h.X, h.tSide, P.idx, FRIEND_GUARD, P.mega);
    const ps = screenP(h);
    const sk = moveCategory(h.X.move!) === 'Physical' ? 'reflect' : 'lightScreen';
    const fc = h.ally ? undefined : fieldChangeBefore(h.X);
    const parts: [number, DamageSummary][] = [];
    for (const [wf, fg] of [[pf, true], [1 - pf, false]] as const) {
      for (const [ws, sc] of [[ps, true], [1 - ps, false]] as const) {
        for (const [wc, cg] of [[fc?.p ?? 0, fc?.patch], [1 - (fc?.p ?? 0), undefined]] as const) {
          const w = wf * ws * wc;
          if (w > 1e-9 || (w > 0 && !parts.length)) parts.push([w, dmgWith(h, boost, fg, undefined, sc ? sk : undefined, cg, alt)]);
        }
      }
    }
    const tot = parts.reduce((t, [w]) => t + w, 0) || 1;
    return mixDmg(parts.map(([w, d]) => [w / tot, d] as [number, DamageSummary]));
  };
  const coreMemo = new Map<Hit, {full: number; pierce: number}>();
  const coreAll = (h: Hit) => { let c = coreMemo.get(h); if (!c) { c = landsCore(h.X, h.tSide, h.tSlot, h.ally); coreMemo.set(h, c); } return c; };
  const coreOf = (h: Hit): number => landed(coreAll(h));
  /** Share of the landing hits that pass through protection. */
  const pierceFracOf = (h: Hit): number => { const c = coreAll(h), t = landed(c); return t > 0 ? c.pierce / t : 0; };
  /** The hit's damage, blended with the 1/4 damage of the part that goes through protection. */
  const blend = (d: DamageSummary, h: Hit): DamageSummary => {
    const f = pierceFracOf(h);
    if (f <= 0) return d;
    const s = 1 - (1 - PIERCE_DAMAGE) * f;
    const [lo, hi] = hitInterval(d);
    const kq = sumUniformTail(occ(h.tSide, h.tSlot, h.rep)!.hp, [lo * PIERCE_DAMAGE, hi * PIERCE_DAMAGE], [0, 0]);
    return {...d, meanPct: d.meanPct * s, minPct: d.minPct * s, maxPct: d.maxPct * s, koProb: (1 - f) * d.koProb + f * kq};
  };
  // ---- Intimidate this turn: Intimidates that enter against each side, before any move ----
  const intimidates: Record<SideId, number> = {me: 0, opp: 0};
  /** Chances that an opponent Mega Evolution brings in Intimidate this turn, keyed by the side it lands on (M7c C3). */
  const megaIntimidate: Record<SideId, number[]> = {me: [], opp: []};
  for (const holder of ['me', 'opp'] as SideId[]) {
    for (const s of SLOTS) {
      const a = actors[holder][s];
      if (a.kind === 'switch' && typeof a.switchTo === 'number' && abilityIs(holder, a.switchTo, INTIMIDATE) >= 0.5) intimidates[other(holder)]++;
      else if (holder === 'me' && a.mega && a.kind !== 'switch' && abilityIs('me', a.idx, INTIMIDATE, true) >= 0.5) intimidates.opp++;
      else if (holder === 'opp' && a.idx >= 0 && a.kind !== 'pass' && a.kind !== 'switch') {
        // P(Mega this turn with Intimidate).
        const mass = oppSplit(a.idx).mega['Intimidate'] ?? 0;
        if (mass > 1e-9) megaIntimidate.me.push(clamp01(mass));
      }
    }
  }
  /** The attacker's damage with the Attack drop of this turn's Intimidates, mixed over what the attacker's ability does with it. */
  /** Chances that each replacement with Intimidate has entered before X acts (M7b A6). */
  const lateIntimidate = (X: Actor): number[] => {
    const out: number[] = [...megaIntimidate[X.side]];
    for (const l of leaversAll) {
      if (l.side === X.side) continue;
      const hasIt = typeof l.to === 'number' ? (abilityIs(l.side, l.to, INTIMIDATE) >= 0.5 ? 1 : 0) : benchRate(l.side, INTIMIDATE);
      if (hasIt <= 0) continue;
      const w = afterLeave(X, l) * hasIt;
      if (w > 0) out.push(w);
    }
    return out;
  };
  /** A stat drop on X's attacker before it moves: Parting Shot and the drops that attacks cause (M7b A11). */
  interface Drop { w: number; atk: number; spa: number }
  const dropMemo = new Map<Actor, Drop[]>();
  /** Drops that land on X before it acts, each with its chance, from the opposing actors' moves. Capped at the 3 likeliest. */
  const lateDrops = (X: Actor): Drop[] => {
    const memo = dropMemo.get(X);
    if (memo) return memo;
    const out: Drop[] = [];
    for (const A of [...actors.me, ...actors.opp]) {
      if (A.side === X.side || !A.id || A.idx < 0) continue;
      const base: {c: number; atk: number; spa: number}[] = [];
      const sd = A.kind === 'status' ? STATUS_DROPS[A.id] ?? TARGET_DROP[A.id] : undefined;
      if (sd && ((sd.atk ?? 0) < 0 || (sd.spa ?? 0) < 0)) base.push({c: 100, atk: Math.min(0, sd.atk ?? 0), spa: Math.min(0, sd.spa ?? 0)});
      else if (A.kind === 'attack') {
        for (const e of SECONDARY[A.id] ?? []) {
          const atk = e.boosts?.atk ?? 0, spa = e.boosts?.spa ?? 0;
          if (atk < 0 || spa < 0) base.push({c: e.c, atk: Math.min(0, atk), spa: Math.min(0, spa)});
        }
      }
      if (!base.length) continue;
      const hit = hitsOf(A).filter(h => h.tSide === X.side && h.tSlot === X.slot);
      for (const b of base) {
        const w = hit.reduce((t, h) => t + h.share * landed(landsCore(A, h.tSide, h.tSlot)) * (A.kind === 'status' ? 1 : secChance(A, h, b.c)), 0) * tryEst(A) * before(A, X);
        if (w > 1e-6) out.push({w: clamp01(w), atk: b.atk, spa: b.spa});
      }
    }
    out.sort((a, b) => b.w - a.w);
    const kept = out.slice(0, 3);
    dropMemo.set(X, kept);
    return kept;
  };
  /**
   * A Tatsugiri with Commander that switches in beside a Dondozo staying in gives it +2 in every stat before any move
   * (`commanded` at `data/conditions.ts:813`, set from the Commander ability at `data/abilities.ts:604`). One that is already
   * inside has given the boost in the past: it is in the state's stages (M7c C10). An unknown opponent switch-in is not counted.
   */
  const commandedNow = (side: SideId, slot: Slot): boolean => {
    const D = actors[side][slot], T = actors[side][partner(slot)];
    if (D.kind === 'switch' || D.idx < 0 || T.kind !== 'switch' || typeof T.switchTo !== 'number') return false;
    const dm = state.sides[side].team[D.idx], tm = state.sides[side].team[T.switchTo];
    if (dm.fainted || tm.fainted || currentForme(dm) !== 'Dondozo' || !currentForme(tm).startsWith('Tatsugiri') || isMegaForme(currentForme(tm))) return false;
    if (isCommanding(state, side, partner(slot))) return false;
    return side === 'me' ? !!tm.set && toMyCalcMon(tm).ability === 'Commander' : tm.revealed.ability === 'Commander' || (oppAbil(T.switchTo).Commander ?? 0) >= 0.5;
  };
  for (const side of ['me', 'opp'] as const) for (const slot of SLOTS) {
    if (commandedNow(side, slot)) for (const k of ['atk', 'def', 'spa', 'spd', 'spe'] as const) addStage(side, slot, k, 2);
  }
  const intimidated = (h: Hit): DamageSummary => {
    const pHerb = h.X.idx >= 0 && !h.ally ? itemIs(h.X.side, h.X.idx, 'White Herb') : 0;
    if (pHerb <= 0) return intimidatedAll(h, 0);
    // White Herb restores the first Attack drop and is used up; any later drop stays.
    const a = intimidatedAll(h, 0), b = intimidatedAll(h, 1);
    return {
      meanPct: (1 - pHerb) * a.meanPct + pHerb * b.meanPct, minPct: Math.min(a.minPct, b.minPct), maxPct: Math.max(a.maxPct, b.maxPct),
      koProb: (1 - pHerb) * a.koProb + pHerb * b.koProb, hpRatio: a.hpRatio, warnings: a.warnings,
    };
  };
  /** `spare`: Intimidates the attacker shrugs off (a White Herb undoes one). */
  const intimidatedAll = (h: Hit, spare: number): DamageSummary => {
    const late = lateIntimidate(h.X), drops = lateDrops(h.X);
    if (!late.length && !drops.length) return intimidatedWith(h, Math.max(0, intimidates[h.X.side] - spare), []);
    // Distribution of how many extra Intimidates and Parting Shots came in before the hit.
    const countDist = (ws: number[]): number[] => {
      let dist = [1];
      for (const w of ws) dist = [...dist, 0].map((p, j) => p * (1 - w) + (j > 0 ? dist[j - 1] * w : 0));
      return dist;
    };
    const dI = countDist(late);
    const parts: {w: number; d: DamageSummary}[] = [];
    // Each drop either landed or not: enumerate the subsets (at most 8).
    for (let mask = 0; mask < 1 << drops.length; mask++) {
      let wp = 1;
      const chosen: Drop[] = [];
      drops.forEach((e, k) => { if (mask & (1 << k)) { wp *= e.w; chosen.push(e); } else wp *= 1 - e.w; });
      if (wp < 1e-12) continue;
      dI.forEach((wi, j) => {
        if (wi * wp > 1e-12) parts.push({w: wi * wp, d: intimidatedWith(h, Math.max(0, intimidates[h.X.side] + j - spare), chosen)});
      });
    }
    if (parts.length === 1) return parts[0].d;
    return {
      meanPct: parts.reduce((s, p) => s + p.w * p.d.meanPct, 0),
      minPct: Math.min(...parts.map(p => p.d.minPct)), maxPct: Math.max(...parts.map(p => p.d.maxPct)),
      koProb: parts.reduce((s, p) => s + p.w * p.d.koProb, 0), hpRatio: parts[0].d.hpRatio, warnings: parts[0].d.warnings,
    };
  };
  /** `n` Intimidates and the drops `ds` lowered the attacker before this hit. */
  const intimidatedWith = (h: Hit, n: number, ds: readonly Drop[]): DamageSummary => {
    const X = h.X;
    const cat = moveCategory(X.move!);
    const cmdOff = commandedNow(X.side, X.slot) ? 2 : 0;
    const cmdDef = !h.ally && !h.rep && commandedNow(h.tSide, h.tSlot) ? 2 : 0;
    if ((!n && !ds.length && !cmdOff && !cmdDef) || h.ally || (cat !== 'Physical' && cat !== 'Special')) return dmg(h);
    const mix = new Map<string, number>();
    const add = (ab: string, w: number) => {
      const r = INTIMIDATE_RESPONSE[ab] ?? {atk: -1};
      let k = (cat === 'Physical' ? r.atk : r.spa ?? 0) * n;
      for (const d of ds) { const q = dropResponse(ab, d); k += cat === 'Physical' ? q.atk : q.spa; }
      mix.set(String(k), (mix.get(String(k)) ?? 0) + w);
    };
    if (X.side === 'me') add(toMyCalcMon(state.sides.me.team[X.idx], X.mega ? {myForm: megaFormeOf(state.sides.me.team[X.idx])} : {}).ability ?? '', 1);
    else for (const [ab, w] of Object.entries(oppAbil(X.idx))) add(ab, w);
    const parts: {w: number; d: DamageSummary}[] = [];
    for (const [k, w] of mix) {
      const stage = Number(k) + cmdOff;
      const b: Boost = {};
      if (stage) b[cat === 'Physical' ? 'atk' : 'spa'] = stage;
      if (cmdDef) b[cat === 'Physical' ? 'def' : 'spd'] = cmdDef;
      parts.push({w, d: dmg(h, stage || cmdDef ? b : undefined)});
    }
    if (parts.length === 1) return parts[0].d;
    const tot = parts.reduce((s, p) => s + p.w, 0) || 1;
    return {
      meanPct: parts.reduce((s, p) => s + p.w / tot * p.d.meanPct, 0),
      minPct: Math.min(...parts.map(p => p.d.minPct)), maxPct: Math.max(...parts.map(p => p.d.maxPct)),
      koProb: parts.reduce((s, p) => s + p.w / tot * p.d.koProb, 0), hpRatio: parts[0].d.hpRatio, warnings: parts[0].d.warnings,
    };
  };
  /**
   * A faster Will-O-Wisp, or a burn from a faster hit, lands before this attacker moves: its physical hit does half damage (M7c C12b).
   * Champions `scripts.ts:460-464`: `baseDamage` x 0.5 for a burned user of a Physical move, not under Guts and not for Facade.
   * First-order mix: the mean and the range scale, the KO chance mixes the halved interval.
   */
  const burned = (d: DamageSummary, h: Hit): DamageSummary => {
    const b = burnP.get(h.X) ?? 0;
    if (b <= 1e-9 || h.ally || h.X.kind !== 'attack' || !h.X.id || h.X.id === 'facade' || moveCategory(h.X.move!) !== 'Physical') return d;
    const o = occ(h.tSide, h.tSlot, h.rep);
    if (!o) return d;
    const [lo, hi] = hitInterval(d);
    const s = 1 - b / 2;
    return {...d, meanPct: d.meanPct * s, minPct: d.minPct * s, maxPct: d.maxPct * s, koProb: (1 - b) * d.koProb + b * sumUniformTail(o.hp, [lo / 2, hi / 2], [0, 0])};
  };
  // ---- Knock Off before a later hit (M7c C12c) ----
  // Showdown `data/moves.ts:9982` (`onAfterHit`): `target.takeItem()`. `sim/pokemon.ts:1874` runs the `TakeItem` event, so Sticky Hold
  // (`data/abilities.ts:4633`, which also names Knock Off) and the `onTakeItem` hook of the item stop it. In `sim-mechanics.json`
  // (the Champions mod at the pinned ref) every legal item with that hook is a Mega Stone, so only Mega Stones are not removable.
  // A Substitute takes the hit, so the item stays.
  /** P(Knock Off `K` lands on the target, the target survives it, and its item is removable). */
  const knockP = (K: Actor, tSide: SideId, tSlot: Slot, idx: number, kh: Hit): number => {
    const tr = itemTraits(tSide, idx);
    const removable = clamp01(tr.has - tr.stone) * (1 - abilityVs(K, tSide, idx, STICKY_HOLD)) * (1 - subCover(K, tSide, tSlot, idx));
    return tryEst(K) * kh.share * landed(landsCore(K, tSide, tSlot)) * (1 - dmg(kh).koProb) * removable;
  };
  /** P(the target's item was knocked off before `X` acts); `X` undefined: at any time this turn. */
  const itemGone = (X: Actor | undefined, tSide: SideId, tSlot: Slot, rep?: boolean): number => {
    const o = occ(tSide, tSlot, rep);
    if (!o || o.idx === 'unknown') return 0;
    let keep = 1;
    for (const K of actors4) {
      if (K === X || K.kind !== 'attack' || K.id !== 'knockoff' || K.idx < 0 || K.side === tSide) continue;
      for (const kh of hitsOf(K)) {
        if (kh.ally || kh.tSide !== tSide || kh.tSlot !== tSlot) continue;
        keep *= 1 - knockP(K, tSide, tSlot, o.idx, kh) * (X ? before(K, X) : 1);
      }
    }
    return 1 - keep;
  };
  /** Mixes in the hit as it lands without the item: one cached calc, skipped under TURN_CONFIG.itemGoneMin. */
  const itemMixed = (d: DamageSummary, h: Hit): DamageSummary => {
    if (h.ally || h.rep || h.X.id === 'knockoff') return d;
    const g = itemGone(h.X, h.tSide, h.tSlot);
    if (g < ctx.cfg.value.itemGoneMin) return d;
    const o = occ(h.tSide, h.tSlot);
    const withItem = dmg(h), without = dmg(h, undefined, {noItem: true});
    if (!o || withItem.meanPct <= 1e-9) return d;
    const r = without.meanPct / withItem.meanPct;
    const [lo, hi] = hitInterval(d);
    return {...d, meanPct: d.meanPct * (1 - g + g * r), minPct: d.minPct * Math.min(1, r), maxPct: d.maxPct * Math.max(1, r),
      koProb: (1 - g) * d.koProb + g * sumUniformTail(o.hp, [lo * r, hi * r], [0, 0])};
  };
  // ---- Roost removes the Flying type for the turn (M7c C12e) ----
  // Showdown `data/moves.ts:15441-15461`: Roost heals 1/2 and its `roost` volatile filters Flying out of the user's types until the end of
  // the turn (a pure Flying type is Normal, `sim/pokemon.ts:2166`). At full HP the heal fails (`sim/battle-actions.ts:1260-1267`) and
  // `selfDrops` skips a failed target (`:1381-1382`), so the volatile is not added and the Flying type stays. Air Balloon and Levitate
  // (`sim/pokemon.ts:2179-2182`) stay in the calc, so they still give the Ground immunity. The Champions mod has no Roost override.
  /** P(the target of hit `h` has used Roost before `h` lands, and the Roost worked). */
  const roostBefore = (h: Hit): number => {
    if (h.ally || h.rep) return 0;
    const R = actors[h.tSide][h.tSlot];
    const o = occ(h.tSide, h.tSlot);
    if (R === h.X || R.kind !== 'status' || R.id !== 'roost' || R.idx < 0 || !o || o.idx !== R.idx || !typesOf(h.tSide, R.idx).includes('Flying')) return 0;
    if (state.sides[h.tSide].team[R.idx].hpPct >= 100) return 0;
    return clamp01(tryEst(R) * before(R, h.X));
  };
  /** The hit as it lands on a mon that has Roosted: one cached calc, added as a difference so a 0-damage Ground hit can rise. */
  const roostMixed = (d: DamageSummary, h: Hit): DamageSummary => {
    const g = roostBefore(h);
    if (g <= 1e-9) return d;
    const a = dmg(h), b = dmg(h, undefined, {roost: true});
    return {...d, meanPct: Math.max(0, d.meanPct + g * (b.meanPct - a.meanPct)), minPct: Math.min(d.minPct, b.minPct), maxPct: Math.max(d.maxPct, b.maxPct),
      koProb: clamp01(d.koProb + g * (b.koProb - a.koProb))};
  };
  const dmgMemo = new Map<Hit, DamageSummary>();
  const dmgOf = (h: Hit) => {
    let d = dmgMemo.get(h);
    if (!d) {
      d = roostMixed(itemMixed(burned(blend(intimidated(h), h), h), h), h);
      // A mon that took hazard damage on arrival is lower than the table assumed: the KO chance reads the HP it has now (M7c C8).
      const o = h.ally ? undefined : occ(h.tSide, h.tSlot, h.rep);
      if (o?.entry) d = {...d, koProb: Math.max(d.koProb, sumUniformTail(o.hp, hitInterval(d), [0, 0]))};
      dmgMemo.set(h, d);
    }
    return d;
  };

  // ---- mid-turn exits caused by this turn's actions (M7b A9) ----
  // Each adds a leaver, so later hits on the slot split between the mon that left and its replacement.
  const replacementFor = (side: SideId): number | 'unknown' | undefined => {
    const b = benchOf(side);
    if (!b.length) return undefined;
    return side === 'opp' ? 'unknown' : b[0];
  };
  /**
   * Eject Button on my side: I pick who comes in, so it is the bench mon with the most HP left after entry hazards (M7c C10).
   * A cheap stand-in for a full look-ahead; ties go to the first bench mon. The opposing side stays unknown.
   */
  const ejectChoiceFor = (side: SideId): number | 'unknown' | undefined => {
    if (side === 'opp') return replacementFor(side);
    const b = benchOf(side);
    if (!b.length) return undefined;
    let best = b[0], bestHp = -Infinity;
    for (const i of b) {
      const hp = state.sides[side].team[i].hpPct - entryOne(side, i).hpPct;
      if (hp > bestHp + 1e-9) { best = i; bestHp = hp; }
    }
    return best;
  };
  const addLeaver = (l: Leaver): void => { if ((l.p ?? 1) > 1e-9 && !leaverAt(l.side, l.slot)) leaversAll.push(l); };
  // ---- a status that lands this turn changes the slower target's turn (M7c C12b) ----
  // Champions sleep lasts 2 or 3 tries (`champions/conditions.ts:23`, sample [2, 3, 3]), so a mon put to sleep before it moves loses this
  // turn's move. Champions paralysis stops 1/8 of the moves (`champions/conditions.ts:5`). Burn halves a Physical hit (`burned`).
  // The effect on the later turns stays in `statusValue`; only damage, KO chance and P(acts) read these.
  /** P(the status sticks | the move lands): type, ability (Sweet Veil also for the ally), terrain, Lum Berry and Chesto Berry cure it at once. */
  const sticks = (st: 'slp' | 'par' | 'brn', X: Actor, tSide: SideId, tSlot: Slot, idx: number, primary: boolean): number => {
    const tm = state.sides[tSide].team[idx];
    if (tm.status) return 0;
    const types = typesOf(tSide, idx);
    if (types.some(t => (SECONDARY_IMMUNE[st] ?? []).includes(t))) return 0;
    if (primary && X.id === 'thunderwave' && types.includes('Ground')) return 0;
    let keep = 1 - abilityIs(tSide, idx, STATUS_BLOCKERS[st]);
    if (st === 'slp') {
      const P = here(tSide, partner(tSlot));
      if (P) keep *= 1 - abilityIs(tSide, P.idx, SWEET_VEIL, P.mega);
    }
    const terrain = fieldNow.terrain ?? '';
    if (/misty/i.test(terrain) || (st === 'slp' && /electric/i.test(terrain))) keep *= 1 - isGrounded(state, {side: tSide, idx});
    keep *= 1 - clamp01(itemIs(tSide, idx, 'Lum Berry') + (st === 'slp' ? itemIs(tSide, idx, 'Chesto Berry') : 0));
    return clamp01(keep);
  };
  for (const X of actors4) {
    if ((X.kind !== 'status' && X.kind !== 'attack') || X.idx < 0 || !X.id || state.sides[X.side].team[X.idx].fainted) continue;
    const rows: {st: 'slp' | 'par' | 'brn'; c: number}[] = [];
    const sv = X.kind === 'status' && X.id !== 'yawn' ? STATUS_VALUE[X.id] : undefined;
    if (sv?.kind === 'sleep') rows.push({st: 'slp', c: 100});
    else if (sv?.kind === 'paralysis') rows.push({st: 'par', c: 100});
    else if (sv?.kind === 'burn') rows.push({st: 'brn', c: 100});
    if (X.kind === 'attack') {
      for (const e of SECONDARY[X.id] ?? []) if (e.status === 'slp' || e.status === 'par' || e.status === 'brn') rows.push({st: e.status, c: e.c});
      if (X.id === DIRE_CLAW.id) for (const st of ['par', 'slp'] as const) rows.push({st, c: DIRE_CLAW.chance / DIRE_CLAW.statuses.length});
    }
    if (!rows.length) continue;
    const t = tryEst(X);
    for (const h of hitsOf(X)) {
      if (h.ally) continue;
      const V = actors[h.tSide][h.tSlot];
      const o = occ(h.tSide, h.tSlot);
      if (!o || o.idx === 'unknown' || V.kind === 'switch' || V.kind === 'pass' || V.idx < 0) continue;
      const base = t * h.share * landed(landsCore(X, h.tSide, h.tSlot)) * before(X, V);
      if (base <= 1e-9) continue;
      const alive = X.kind === 'attack' ? 1 - dmg(h).koProb : 1;
      for (const r of rows) {
        const primary = X.kind === 'status';
        const hit = primary ? base * (1 - (REFLECTABLE.has(X.id) ? abilityVs(X, h.tSide, o.idx, MAGIC_BOUNCE) : 0)) : base * alive * secChance(X, h, r.c);
        let p = hit * sticks(r.st, X, h.tSide, h.tSlot, o.idx, primary);
        if (r.st === 'brn') p *= 1 - abilityIs(h.tSide, o.idx, GUTS);
        if (p <= 1e-9) continue;
        const map = r.st === 'slp' ? forcedP : r.st === 'par' ? parP : burnP;
        map.set(V, clamp01((map.get(V) ?? 0) + p));
      }
    }
  }
  for (const A of actors4) {
    if (A.kind === 'switch' || A.kind === 'pass' || A.idx < 0 || !A.id) continue;
    const me = {side: A.side, slot: A.slot};
    const mon = state.sides[A.side].team[A.idx];
    if (mon.fainted) continue;
    if (SELF_SWITCH.has(A.id)) {
      const to = A.side === 'me' ? A.then : replacementFor('opp');
      if (to === undefined) continue;
      const foe = A.target?.kind === 'foe';
      const noDrop = (h: Hit): number => {
        const o = occ(h.tSide, h.tSlot);
        return A.id === 'partingshot' && o && o.idx !== 'unknown' ? abilityVs(A, h.tSide, o.idx, DROP_PROOF) : 0;
      };
      const land = foe ? hitsOf(A).reduce((s, h) => s + h.share * landed(landsCore(A, h.tSide, h.tSlot)) * (1 - noDrop(h)), 0) : 1;
      addLeaver({side: A.side, slot: A.slot, after: me, to, p: clamp01(tryEst(A) * land)});
    }
    if (FORCE_SWITCH.has(A.id) && (A.kind === 'attack' || A.kind === 'status')) {
      for (const h of hitsOf(A)) {
        const V = actors[h.tSide][h.tSlot];
        const o = occ(h.tSide, h.tSlot);
        const to = replacementFor(h.tSide);
        if (!o || o.idx === 'unknown' || to === undefined || V.kind === 'switch') continue;
        const p = clamp01(tryEst(A) * h.share * landed(landsCore(A, h.tSide, h.tSlot)) * (1 - abilityIs(h.tSide, o.idx, FORCE_IMMUNE)));
        if (p <= 0) continue;
        addLeaver({side: h.tSide, slot: h.tSlot, after: me, to, p, ...(h.tSide === 'me' && benchOf('me').length > 1 ? {mix: benchOf('me')} : {})});
        forcedP.set(V, clamp01((forcedP.get(V) ?? 0) + p * before(A, V)));
      }
    }
    // Throat Chop stops a sound move; Taunt stops a status move, both only if the target has not moved (A11).
    if (A.id === 'throatchop' || A.id === 'taunt') {
      for (const h of hitsOf(A)) {
        const V = actors[h.tSide][h.tSlot];
        const o = occ(h.tSide, h.tSlot);
        if (h.ally || !o || V.kind === 'switch' || V.kind === 'pass' || V.idx < 0) continue;
        const stops = A.id === 'taunt' ? V.kind !== 'attack' : !!V.move && SOUND_MOVE(V.move);
        if (!stops) continue;
        const p = clamp01(tryEst(A) * h.share * landed(landsCore(A, h.tSide, h.tSlot)) * before(A, V) * (o.idx === 'unknown' ? 1 : 1 - abilityVs(A, h.tSide, o.idx, A.id === 'taunt' ? TAUNT_IMMUNE : SHIELD_DUST)));
        if (p > 0) forcedP.set(V, clamp01((forcedP.get(V) ?? 0) + p));
      }
    }
    // Encore (M7c C6): a target whose last move differs from its chosen move is locked back to the last one, so the chosen action is lost.
    // The repeated move's own effect is added at the end of `resolvePair` (`encoreExtra`).
    if (A.id === 'encore') {
      for (const h of hitsOf(A)) {
        const V = actors[h.tSide][h.tSlot];
        const o = occ(h.tSide, h.tSlot);
        if (h.ally || !o || o.idx === 'unknown' || V.kind === 'switch' || V.kind === 'pass' || V.idx < 0 || !V.id) continue;
        const tm = state.sides[h.tSide].team[o.idx];
        const lm = lookupMove(tm.lastMove ?? '') as {flags?: {failencore?: number}} | undefined;
        if (!tm.lastMove || !lm || lm.flags?.failencore || tm.volatiles?.encore || moveId(tm.lastMove) === V.id) continue;
        // Mental Herb keeps the chosen action (`data_mods_champions_moves.ts:289` Encore `onStart`, `changeAction` unless `hasItem('mentalherb')`).
        const p = clamp01(tryEst(A) * h.share * landed(landsCore(A, h.tSide, h.tSlot)) * before(A, V) * (1 - itemIs(h.tSide, o.idx, 'Mental Herb')));
        if (p > 0) {
          forcedP.set(V, clamp01((forcedP.get(V) ?? 0) + p));
          encoreRuns.push({V, move: tm.lastMove, p, lastTarget: tm.lastTarget});
        }
      }
    }
    // Imprison (M7c C6): the opposing mons cannot use a move the user has. This turn it stops a foe that has not moved yet and
    // chose one of them; the volatile (next turns) is in the legal actions and the opponent policy.
    if (A.id === 'imprison') {
      const mine = A.side === 'me' ? new Set((state.sides.me.team[A.idx]?.set?.moves ?? []).map(moveId)) : undefined;
      const theirs = A.side === 'opp' && A.idx >= 0 ? moveProbs(state, A.idx) : undefined;
      for (const s of SLOTS) {
        const V = actors[A.side === 'me' ? 'opp' : 'me'][s];
        if (V.kind === 'switch' || V.kind === 'pass' || V.idx < 0 || !V.id) continue;
        const known = mine ? (mine.has(V.id) ? 1 : 0)
          : Math.min(1, Object.entries(theirs ?? {}).reduce((t, [m, w]) => t + (moveId(m) === V.id ? w : 0), 0));
        const p = clamp01(tryEst(A) * known * before(A, V));
        if (p > 0) forcedP.set(V, clamp01((forcedP.get(V) ?? 0) + p));
      }
    }
    if (A.kind !== 'attack') continue;
    // Eject Button and Red Card: the holder of a surviving hit leaves, or sends the attacker out.
    for (const h of hitsOf(A)) {
      const o = occ(h.tSide, h.tSlot);
      if (h.ally || !o || o.idx === 'unknown') continue;
      const hit = tryEst(A) * h.share * landed(landsCore(A, h.tSide, h.tSlot)) * (1 - dmg(h).koProb);
      const pe = hit * itemIs(h.tSide, o.idx, EJECT_ITEM), pr = hit * itemIs(h.tSide, o.idx, RED_CARD_ITEM);
      const toV = ejectChoiceFor(h.tSide), toA = replacementFor(A.side);
      if (pe > 0 && toV !== undefined) {
        addLeaver({side: h.tSide, slot: h.tSlot, after: me, to: toV, p: clamp01(pe)});
        const V = actors[h.tSide][h.tSlot];
        forcedP.set(V, clamp01((forcedP.get(V) ?? 0) + pe * before(A, V)));
      }
      if (pr > 0 && toA !== undefined) addLeaver({side: A.side, slot: A.slot, after: me, to: toA, p: clamp01(pr), ...(A.side === 'me' && benchOf('me').length > 1 ? {mix: benchOf('me')} : {})});
    }
  }
  for (const X of attackers) allHits.set(X, splitLeaves(X, hitsOf(X)));

  // ---- P(acts), two passes ----
  const acts = new Map<Actor, number>();
  const tries = new Map<Actor, number>();
  for (const a of actors4) {
    const t = a.kind === 'switch' || a.kind === 'pass' ? 0 : tryOf(a, 0);
    tries.set(a, t);
    acts.set(a, actsGiven(a, t));
  }
  /**
   * P(the mon at (side, slot) already lost HP to its own move when `by` hits it) (M7c C10): Life Orb, recoil, a move that costs HP,
   * Rocky Helmet and Rough Skin on its target. Needs its move to go first. `item` leaves out Life Orb, which a Focus Sash holder cannot hold.
   */
  const selfChip = (side: SideId, slot: Slot, by: Actor): {item: number; any: number} => {
    const X = actors[side][slot];
    if (X === by || X.kind !== 'attack' || X.idx < 0 || !X.id) return {item: 0, any: 0};
    const first = (acts.get(X) ?? 0) * before(X, by);
    if (first <= 0) return {item: 0, any: 0};
    const hs = (allHits.get(X) ?? []).filter(h => !h.ally);
    const lands = clamp01(hs.reduce((t, h) => t + h.share * coreOf(h), 0));
    const guard = abilityIs(side, X.idx, MAGIC_GUARD, X.mega);
    let punish = 0;
    if (contact(X)) {
      for (const h of hs) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (o && o.idx !== 'unknown') punish = Math.max(punish, h.share * coreOf(h) * Math.max(itemIs(h.tSide, o.idx, 'Rocky Helmet'), abilityIs(h.tSide, o.idx, ROUGH_SKIN)));
      }
    }
    const recoil = RECOIL[X.id] ? lands * (1 - abilityIs(side, X.idx, RECOIL_IMMUNE, X.mega)) : 0;
    const cost = USER_HP_COST[X.id] ? 1 : 0;
    const noLO = 1 - (1 - punish * (1 - guard)) * (1 - recoil) * (1 - cost);
    const lo = lands * itemIs(side, X.idx, 'Life Orb') * (1 - guard);
    return {item: clamp01(first * noLO), any: clamp01(first * (1 - (1 - noLO) * (1 - lo)))};
  };
  /**
   * P(X's hit and then Y's knock out a holder with `hp` left, plus any pool). The Sitrus Berry, held with probability
   * `x` after X and `y` after Y, heals between them only when the hit that lands first takes it to its threshold.
   */
  const pairTail = (hp: number, X: Actor, ivX: [number, number], x: number, Y: Actor, ivY: [number, number], y: number): number => {
    const plain = sumUniformTail(hp, ivX, ivY);
    if (x <= 0 && y <= 0) return plain;
    const form = (Z: Actor): string | undefined => (Z.side === 'me' ? myFormOf(Z.slot) : undefined);
    const first = X.side !== Y.side ? before(X, Y) : sameSideBeforeProb(order, X.side, X.idx, Y.idx, X.move, Y.move, form(X), form(Y), field);
    const heal = ITEM_FX.sitrus.heal * 100, at = ITEM_FX.sitrus.at;
    const order2 = (s: number, a: [number, number], b: [number, number]): number => (1 - s) * plain + s * berryTail(hp, at, heal, a, b);
    return first * order2(x, ivX, ivY) + (1 - first) * order2(y, ivY, ivX);
  };
  const koBeforeOf = (A: Actor): number => {
    const thr: {pb: number; k: number; iv: [number, number]; hp: number; multi: boolean; by: Actor; idx: number | 'unknown'}[] = [];
    for (const X of attackers) {
      if (X.side === A.side || X.kind !== 'attack') continue;
      for (const h of allHits.get(X)!) {
        if (h.tSide !== A.side || h.tSlot !== A.slot || h.rep) continue;
        const d = dmgOf(h);
        const pb = before(X, A) * (acts.get(X) ?? 0) * h.share * coreOf(h);
        const o = occ(h.tSide, h.tSlot)!;
        thr.push({pb, k: d.koProb, iv: hitInterval(d), hp: o.hp, multi: !!(lookupMove(X.move!) as {multihit?: unknown} | undefined)?.multihit, by: X, idx: o.idx});
      }
    }
    if (!thr.length) return 0;
    // A Sash or Sturdy holds when one single hit is the only hit that can land before A acts (M7c C3).
    const live1 = thr.filter(x => x.pb > 0);
    const hold = live1.length === 1 && !live1[0].multi && live1[0].hp >= 100 && live1[0].idx !== 'unknown' ? 1 - sashP(A.side, live1[0].idx as number, live1[0].by) : 1;
    if (thr.length === 1) return thr[0].pb * thr[0].k * hold;
    const [a, b] = thr.sort((x, y) => y.pb * y.k - x.pb * x.k);
    const berry = a.idx === 'unknown' ? 0 : itemIs(A.side, a.idx, 'Sitrus Berry');
    let p = a.pb * b.pb * pairTail(a.hp, a.by, a.iv, berry, b.by, b.iv, berry) + a.pb * (1 - b.pb) * a.k + b.pb * (1 - a.pb) * b.k;
    for (const c of thr.slice(2)) p = 1 - (1 - p) * (1 - c.pb * c.k);
    return clamp01(p) * hold;
  };
  for (let pass = 0; pass < 2; pass++) {
    const next = new Map<Actor, number>();
    const nextTry = new Map<Actor, number>();
    for (const A of actors4) {
      if (A.kind === 'switch' || A.kind === 'pass' || A.idx < 0) { next.set(A, 0); nextTry.set(A, 0); continue; }
      const t = tryOf(A, koBeforeOf(A));
      nextTry.set(A, t);
      next.set(A, actsGiven(A, t));
    }
    next.forEach((v, k) => acts.set(k, v));
    nextTry.forEach((v, k) => tries.set(k, v));
  }

  // ---- totals per hit slot ----
  const dealt: [number, number] = [0, 0], taken: [number, number] = [0, 0], koOpp: [number, number] = [0, 0], koMe: [number, number] = [0, 0];
  /** Damage and KO chance of the replacement in a slot whose occupant leaves (M7b A6). */
  const repDmg: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  const repKo: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  /** Same for the mon that was in the slot at the start, when it may leave (a leaver with p below 1 keeps both). */
  const origDmg: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  const origKo: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  for (const tSide of ['opp', 'me'] as SideId[]) {
    for (const ts of SLOTS) for (const rep of leaverAt(tSide, ts) ? [false, true] : [false]) {
      const o = occ(tSide, ts, rep);
      if (!o) continue;
      const hits: {p: number; d: DamageSummary; multi: boolean; by: Actor}[] = [];
      for (const X of attackers) {
        if (X.kind !== 'attack') continue;
        for (const h of allHits.get(X)!) {
          if (h.tSide !== tSide || h.tSlot !== ts || !!h.rep !== rep) continue;
          const p = (acts.get(X) ?? 0) * h.share * coreOf(h);
          if (p > 0) hits.push({p, d: dmgOf(h), by: X, multi: !!(lookupMove(X.move!) as {multihit?: unknown} | undefined)?.multihit});
        }
      }
      if (!hits.length) continue;
      const hp = o.hp;
      let dm = Math.min(hp, hits.reduce((s, x) => s + x.p * Math.min(x.d.meanPct, hp), 0));
      // A Substitute takes the hits first (M7c C7): the one up at turn start plus a new one that goes up before the hit. Sound moves,
      // `bypasssub` moves and Infiltrator skip it. A KO needs a hit that clears the HP and the Substitute together; the part of the
      // damage it absorbs does not reach the mon. Contact effects of the held item or ability are not blocked by it.
      let pool = 0;
      if (o.idx !== 'unknown' && !rep) {
        const pools = hits.map(x => subPool(x.by, tSide, ts, o.idx) * (1 - bypassesSub(x.by)));
        pool = Math.max(0, ...pools);
        if (pool > 0) {
          const absorbed = Math.min(pool, hits.reduce((s, x) => s + x.p * (1 - bypassesSub(x.by)) * x.d.meanPct, 0));
          dm = Math.max(0, dm - absorbed);
        }
      }
      const hpK = hp + pool;
      const kp = (x: {d: DamageSummary}): number => {
        if (pool <= 0) return x.d.koProb;
        const [lo, hi] = hitInterval(x.d);
        return hi <= hpK ? 0 : lo >= hpK ? 1 : hi > lo ? (hi - hpK) / (hi - lo) : 0;
      };
      let ko: number;
      if (hits.length === 1) ko = hits[0].p * kp(hits[0]);
      else {
        hits.sort((x, y) => y.p * kp(y) - x.p * kp(x));
        const [a, b] = hits;
        // Sitrus Berry (M7c C7): it heals between the two hits only after the one that lands first.
        const sit = (second: Actor): number => (o.idx === 'unknown' ? 0 : itemIs(tSide, o.idx, 'Sitrus Berry') * (1 - itemGone(second, tSide, ts, rep)));
        const tail = pairTail(hpK, a.by, hitInterval(a.d), sit(b.by), b.by, hitInterval(b.d), sit(a.by));
        ko = a.p * b.p * tail + a.p * (1 - b.p) * kp(a) + b.p * (1 - a.p) * kp(b);
        for (const c of hits.slice(2)) ko = 1 - (1 - ko) * (1 - c.p * kp(c));
      }
      // A Sash or Sturdy holds one hit only: a multi-hit move breaks it on its first hit.
      if (hits.length === 1 && !hits[0].multi && hp >= 100 && o.idx !== 'unknown') ko *= 1 - sashP(tSide, o.idx, hits[0].by, rep ? undefined : selfChip(tSide, ts, hits[0].by));
      // Sitrus Berry: eaten when the hits take the holder to 50% or lower without a KO (M7b A7).
      if (o.idx !== 'unknown') {
        const pS = itemIs(tSide, o.idx, 'Sitrus Berry') * (1 - itemGone(undefined, tSide, ts, rep));
        if (pS > 0) {
          const pT = thresholdHit(hp, hits.map(x => ({p: x.p, iv: hitInterval(x.d)})), ITEM_FX.sitrus.at);
          eot[tSide][ts] += pS * ITEM_FX.sitrus.heal * 100 * pT;
          unburdenGain(tSide, ts, o.idx, pS * pT);
        }
      }
      ko = clamp01(ko);
      dm = Math.max(dm, 0);
      const dmgTo = tSide === 'opp' ? dealt : taken, koTo = tSide === 'opp' ? koOpp : koMe;
      dmgTo[ts] += dm;
      koTo[ts] = clamp01(1 - (1 - koTo[ts]) * (1 - ko));
      if (rep) { repDmg[tSide][ts] = dm; repKo[tSide][ts] = ko; } else { origDmg[tSide][ts] = dm; origKo[tSide][ts] = ko; }
    }
  }

  // ---- entry hazards: HP each mon that enters this turn loses on arrival (M7c C8) ----
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const ts of SLOTS) {
      for (const rep of leaverAt(side, ts) ? [false, true] : [false]) {
        const x = entryAt(side, ts, rep);
        if (!x || x.e.hpPct <= 0) continue;
        const o = occ(side, ts, rep);
        if (!o) continue;
        const base = o.pre ?? o.hp;
        const dmgTo = side === 'opp' ? dealt : taken, koTo = side === 'opp' ? koOpp : koMe;
        dmgTo[ts] += x.w * Math.min(base, x.e.hpPct);
        // Hazards that take all the HP knock the mon out on arrival, before it can act.
        if (o.idx !== 'unknown' && x.e.hpPct >= base) koTo[ts] = clamp01(1 - (1 - koTo[ts]) * (1 - x.w));
      }
    }
  }

  // ---- confusion self-hits: damage to the actor's own slot, and a KO when it is low ----
  for (const A of actors4) {
    const s = stat.get(A);
    if (!s || s.selfHit <= 0) continue;
    const p = (tries.get(A) ?? 0) * s.selfHit;
    if (p <= 0) continue;
    const hit = confusionHit(state, A.side, A.idx);
    const hp = state.sides[A.side].team[A.idx].hpPct;
    const own = A.side === 'me' ? taken : dealt;
    const kos = A.side === 'me' ? koMe : koOpp;
    own[A.slot] = Math.min(hp, own[A.slot] + p * Math.min(hp, hit.meanPct));
    kos[A.slot] = clamp01(1 - (1 - kos[A.slot]) * (1 - p * hit.koProb));
  }

  // ---- KO that needs outspeeding (for risk notes) ----
  for (const X of actors.me) {
    if (X.kind !== 'attack') continue;
    for (const h of allHits.get(X)!) {
      if (h.tSide !== 'opp' || dmgOf(h).koProb < 0.5) continue;
      for (const Y of actors.opp) if (Y.kind === 'attack' && allHits.get(Y)!.some(y => y.tSide === 'me' && y.tSlot === X.slot) && before(Y, X) > 0.05) flags.koNeedsOutspeed = true;
    }
  }

  // ---- field and status value ----
  const fieldDelta = {tailwind: 0, trickRoom: 0};
  let statusValue = 0;
  const gainMemo = new Map<string, number>();
  const gain = (setter: SideId, kind: SpeedKind, targets?: number[]) => {
    const key = `${setter}|${kind}|${(targets ?? []).join(',')}`;
    let g = gainMemo.get(key);
    if (g === undefined) { g = speedGain(order, setter, kind, targets); gainMemo.set(key, g); }
    return g;
  };
  for (const A of actors4) {
    if (A.kind === 'pass' || A.kind === 'switch' || !A.id) continue;
    const sign = A.side === 'me' ? 1 : -1;
    const a = acts.get(A) ?? 0;
    const kind = SPEED_CONTROL[A.id];
    const hits = allHits.get(A);
    if (kind === 'tailwind') fieldDelta.tailwind += sign * a * gain(A.side, kind);
    // Ending a Trick Room that is nearly over is worth little: it is scaled by the turns it still had after this one (A12).
    else if (kind === 'trickRoom') fieldDelta.trickRoom += sign * a * gain(A.side, kind) * (state.field.trickRoom ? clamp01((state.field.trickRoom.turnsLeft - 1) / 4) : 1);
    else if (kind && hits) {
      for (const h of hits) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (!o || o.idx === 'unknown') continue;
        // Weighted by the target surviving the hit, the secondary landing (Shield Dust, Serene Grace) and no drop-proof ability (M7c C3).
        const sec = SECONDARY[A.id]?.find(e => e.boosts?.spe);
        const drop = A.kind === 'attack' && sec ? secChance(A, h, sec.c) * (1 - dmgOf(h).koProb) * (1 - abilityVs(A, h.tSide, o.idx, DROP_PROOF_ALL)) : 1;
        fieldDelta.tailwind += sign * a * h.share * coreOf(h) * drop * gain(A.side, kind, [o.idx]);
      }
    }
    const sv = STATUS_VALUE[A.id];
    if (sv && hits && A.kind === 'status') {
      for (const h of hits) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (!o || o.idx === 'unknown') continue;
        const tm = state.sides[h.tSide].team[o.idx];
        if ((sv.kind === 'encore' && tm.volatiles?.encore) || (sv.kind === 'taunt' && tm.volatiles?.taunt) || (sv.kind === 'leechseed' && tm.volatiles?.leechSeed)) continue;
        // Mental Herb cures Taunt and Encore; Lum Berry cures any status, Chesto Berry sleep (M7b A7).
        let keep = 1;
        if (sv.kind === 'taunt' || sv.kind === 'encore') keep -= itemIs(h.tSide, o.idx, 'Mental Herb');
        if (sv.kind === 'burn' || sv.kind === 'paralysis' || sv.kind === 'sleep' || sv.kind === 'poison') keep -= itemIs(h.tSide, o.idx, 'Lum Berry') + (sv.kind === 'sleep' ? itemIs(h.tSide, o.idx, 'Chesto Berry') : 0);
        keep = clamp01(keep);
        if (sv.kind === 'burn' || sv.kind === 'paralysis' || sv.kind === 'sleep' || sv.kind === 'poison') {
          if (tm.status) continue;
          if (sv.kind === 'poison') keep *= 1 - abilityIs(h.tSide, o.idx, POISON_BLOCKERS);
          // Misty Terrain stops every status on a grounded mon; Electric Terrain stops sleep.
          const terrain = fieldNow.terrain ?? '';
          const grounded = isGrounded(state, {side: h.tSide, idx: o.idx});
          if (grounded > 0 && (/misty/i.test(terrain) || (sv.kind === 'sleep' && /electric/i.test(terrain)))) continue;
        }
        if (typesOf(h.tSide, o.idx).some(t => (STATUS_IMMUNE[sv.kind] ?? []).includes(t))) continue;
        if (A.id === 'thunderwave' && typesOf(h.tSide, o.idx).includes('Ground')) continue;
        // Magic Bounce sends a reflectable status move back at its user (A10).
        const mb = REFLECTABLE.has(A.id) ? abilityVs(A, h.tSide, o.idx, MAGIC_BOUNCE) : 0;
        const weight = sv.kind === 'poison' ? ctx.cfg.value.cure.tox : sv.kind === 'leechseed' ? ctx.cfg.value.leechSeed : sv.value;
        statusValue += sign * a * h.share * coreOf(h) * weight * (keep * (1 - mb) - mb);
      }
    }
    // A status move that drops a stat of the target (Charm, Fake Tears, Scary Face): stage points on the target, through its ability
    // answers; Magic Bounce sends the drop back to the user (M7c C10).
    const td = TARGET_DROP[A.id];
    if (td && hits && A.kind === 'status') {
      for (const h of hits) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (!o || o.idx === 'unknown' || h.ally) continue;
        const mb = abilityVs(A, h.tSide, o.idx, MAGIC_BOUNCE);
        const w = a * h.share * coreOf(h);
        const abilityMix = (side: SideId, idx: number): [string, number][] => {
          const abs: [string, number][] = side === 'me' ? [[toMyCalcMon(state.sides.me.team[idx]).ability ?? '', 1]] : Object.entries(oppAbil(idx));
          const tot = abs.reduce((t, [, x]) => t + x, 0) || 1;
          return abs.map(([ab, x]) => [ab, x / tot]);
        };
        for (const [ab, p] of abilityMix(h.tSide, o.idx)) {
          for (const [k, v] of Object.entries(dropStages(ab, td)) as [StageStat, number][]) addStage(h.tSide, h.tSlot, k, v * w * (1 - mb) * p);
        }
        if (mb > 0) {
          for (const [ab, p] of abilityMix(A.side, A.idx)) {
            for (const [k, v] of Object.entries(dropStages(ab, td)) as [StageStat, number][]) addStage(A.side, A.slot, k, v * w * mb * p);
          }
        }
      }
    }
  }

  // Toxic Spikes poison and Sticky Web slow the mons that enter; Defiant, Competitive, Contrary and the Clear Body family answer the web (M7c C8).
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const ts of SLOTS) {
      for (const rep of leaverAt(side, ts) ? [false, true] : [false]) {
        const x = entryAt(side, ts, rep);
        if (!x || (x.e.psn <= 0 && x.e.tox <= 0 && x.e.web <= 0)) continue;
        statusValue += (side === 'me' ? -1 : 1) * x.w * (x.e.psn * ctx.cfg.value.cure.psn + x.e.tox * ctx.cfg.value.cure.tox);
        if (x.e.web <= 0) continue;
        const o = occ(side, ts, rep);
        const abs: [string, number][] = !o || o.idx === 'unknown' ? [['', 1]]
          : side === 'me' ? [[toMyCalcMon(state.sides.me.team[o.idx]).ability ?? '', 1]] : Object.entries(oppAbil(o.idx));
        const tot = abs.reduce((t, [, w]) => t + w, 0) || 1;
        for (const [ab, w] of abs) {
          for (const [k, v] of Object.entries(dropStages(ab, {spe: -1})) as [StageStat, number][]) addStage(side, ts, k, v * x.w * x.e.web * w / tot);
        }
      }
    }
  }

  // Hospitality: a holder that switches in heals the ally that stays in, before any move.
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const s of SLOTS) {
      const H = actors[side][s];
      const ally = actors[side][partner(s)];
      if (H.kind !== 'switch' || typeof H.switchTo !== 'number' || ally.kind === 'switch' || ally.idx < 0) continue;
      const am = state.sides[side].team[ally.idx];
      if (am.fainted) continue;
      const heal = Math.min(HOSPITALITY_HEAL, 100 - am.hpPct);
      statusValue += (side === 'me' ? 1 : -1) * heal * abilityIs(side, H.switchTo, HOSPITALITY);
    }
  }

  /** A contact attacker may get burned, paralysed, poisoned or put to sleep by the target's ability (M7b A10). Costs the attacker's side. */
  const contactStatus = (X: Actor, tSide: SideId, tIdx: number, p: number): void => {
    const am = state.sides[X.side].team[X.idx];
    if (am.status) return;
    for (const [names, effects] of CONTACT_SETS) {
      const pa = abilityIs(tSide, tIdx, names);
      if (pa <= 0) continue;
      const types = typesOf(X.side, X.idx);
      for (const e of effects) {
        if (types.some(t => e.immune.includes(t))) continue;
        if (/misty/i.test(fieldNow.terrain ?? '') && isGrounded(state, {side: X.side, idx: X.idx}) > 0) continue;
        const cured = itemIs(X.side, X.idx, 'Lum Berry') + (e.status === 'slp' ? itemIs(X.side, X.idx, 'Chesto Berry') : 0);
        statusValue += (X.side === 'me' ? -1 : 1) * p * pa * e.chance * ctx.cfg.value.cure[e.status] * (1 - clamp01(cured));
      }
    }
  };

  // ---- effects of an attack on its own user: recoil, drain, Life Orb, self stage changes (M7b A5) ----
  for (const X of attackers) {
    if (X.kind !== 'attack' || X.idx < 0) continue;
    const a = acts.get(X) ?? 0;
    if (a <= 0) continue;
    const id = X.id!;
    let none = 1, points = 0, helmet = 0, skin = 0, ko = 0;
    for (const h of allHits.get(X)!) {
      const o = occ(h.tSide, h.tSlot, h.rep);
      if (!o) continue;
      const d = dmgOf(h);
      const p = a * h.share * coreOf(h);
      none *= 1 - p;
      points += p * Math.min(d.meanPct, o.hp) * (d.hpRatio ?? 1);
      if (o.idx === 'unknown' || h.ally) continue;
      ko += p * d.koProb;
      if (contact(X)) {
        // Rocky Helmet: a contact attacker loses 1/6 of its own max HP (M7b A7). Rough Skin: 1/8 (A10).
        helmet += p * itemIs(h.tSide, o.idx, 'Rocky Helmet');
        skin += p * abilityIs(h.tSide, o.idx, ROUGH_SKIN);
        contactStatus(X, h.tSide, o.idx, p);
      }
      // Poison Touch: the holder's contact move poisons the target 30% of the time (A10).
      if (contact(X) && !h.ally) {
        const pt = p * POISON_TOUCH_CHANCE * abilityIs(X.side, X.idx, POISON_TOUCH, X.mega);
        const tm = state.sides[h.tSide].team[o.idx];
        if (pt > 0 && !tm.status && !typesOf(h.tSide, o.idx).some(t => t === 'Poison' || t === 'Steel')) {
          statusValue += (X.side === 'me' ? 1 : -1) * pt * (1 - d.koProb) * ctx.cfg.value.cure.psn * (1 - itemIs(h.tSide, o.idx, 'Lum Berry'));
        }
      }
      // Weakness Policy: +2 Attack and Special Attack for a holder that survives a super effective hit.
      const mt = (lookupMove(X.move!) as {type?: string} | undefined)?.type;
      if (mt && typeEffectiveness(mt, typesOf(h.tSide, o.idx)) > 1) {
        const pw = p * itemIs(h.tSide, o.idx, 'Weakness Policy') * (1 - d.koProb);
        if (pw > 0) {
          for (const [k, v] of Object.entries(WEAKNESS_POLICY) as [StageStat, number][]) addStage(h.tSide, h.tSlot, k, v * pw);
          unburdenGain(h.tSide, h.tSlot, o.idx, pw);
        }
      }
      // Status secondaries: the target may get burned, paralysed, poisoned, put to sleep or frozen (A11).
      const tmon = state.sides[h.tSide].team[o.idx];
      if (!tmon.status) {
        const effects: {c: number; status: string}[] = [];
        for (const e of SECONDARY[id] ?? []) if (e.status) effects.push({c: e.c, status: e.status});
        if (id === DIRE_CLAW.id) for (const st of DIRE_CLAW.statuses) effects.push({c: DIRE_CLAW.chance / DIRE_CLAW.statuses.length, status: st});
        for (const e of effects) {
          if (typesOf(h.tSide, o.idx).some(t => (SECONDARY_IMMUNE[e.status] ?? []).includes(t))) continue;
          const grounded = isGrounded(state, {side: h.tSide, idx: o.idx}) > 0;
          if (grounded && (/misty/i.test(fieldNow.terrain ?? '') || (e.status === 'slp' && /electric/i.test(fieldNow.terrain ?? '')))) continue;
          const cure = ctx.cfg.value.cure[e.status as keyof typeof ctx.cfg.value.cure];
          if (cure === undefined) continue;
          const kept = 1 - clamp01(itemIs(h.tSide, o.idx, 'Lum Berry') + (e.status === 'slp' ? itemIs(h.tSide, o.idx, 'Chesto Berry') : 0));
          statusValue += (X.side === 'me' ? 1 : -1) * p * secChance(X, h, e.c) * (1 - d.koProb) * cure * kept;
        }
      }
      // Confusion secondaries (Hurricane, Axe Kick, Chatter, Dynamic Punch, Magical Torque; M7c C6). Own Tempo and Misty Terrain stop it.
      const conf = (SECONDARY[id] ?? []).find(e => e.confusion);
      if (conf && tmon.volatiles?.confusion === undefined) {
        const grounded = isGrounded(state, {side: h.tSide, idx: o.idx}) > 0;
        if (!(grounded && /misty/i.test(fieldNow.terrain ?? ''))) {
          const kept = (1 - abilityVs(X, h.tSide, o.idx, OWN_TEMPO)) * (1 - itemIs(h.tSide, o.idx, 'Lum Berry'));
          statusValue += (X.side === 'me' ? 1 : -1) * p * secChance(X, h, conf.c) * (1 - d.koProb) * kept * ctx.cfg.value.confusion;
        }
      }
      // Knock Off: the target's item is lost. A holder of Leftovers also loses the heal (A11).
      if (id === 'knockoff') {
        const lo = p * (1 - d.koProb);
        const held = h.tSide === 'me' ? (heldItem(tmon) ? 1 : 0) : 1 - clamp01(itemProbs(state, o.idx)['(none)'] ?? 0);
        const sign = X.side === 'me' ? 1 : -1;
        statusValue += sign * lo * held * ctx.cfg.value.itemLoss;
        eot[h.tSide][h.tSlot] -= lo * RESIDUAL.leftovers * 100 * itemIs(h.tSide, o.idx, 'Leftovers');
      }
      // Weak Armor, Stamina and Rattled react to being hit (M7b A8).
      const mcat = moveCategory(X.move!);
      for (const r of ON_HIT_STAGE) {
        if (r.physicalOnly && mcat !== 'Physical') continue;
        if (r.types && !(mt && r.types.includes(mt))) continue;
        const pr = p * (1 - d.koProb) * abilityIs(h.tSide, o.idx, new Set([r.ability]));
        if (pr > 0) for (const [k, v] of Object.entries(r.stage) as [StageStat, number][]) addStage(h.tSide, h.tSlot, k, v * pr);
      }
    }
    const lands = 1 - none;
    // Moxie: +1 Attack after a KO (A10).
    if (ko > 0) addStage(X.side, X.slot, 'atk', ko * abilityIs(X.side, X.idx, MOXIE, X.mega));
    const guard = abilityIs(X.side, X.idx, MAGIC_GUARD, X.mega);
    let loss = (helmet * 100 * ITEM_FX.rockyHelmet + skin * 100 * ROUGH_SKIN_SHARE) * (1 - guard);
    if (RECOIL[id]) loss += RECOIL[id] * points * (1 - abilityIs(X.side, X.idx, RECOIL_IMMUNE, X.mega));
    if (USER_HP_COST[id]) loss += USER_HP_COST[id] * 100 * a;
    loss += RESIDUAL.lifeOrb * 100 * lands * itemIs(X.side, X.idx, 'Life Orb') * (1 - guard);
    if (loss > 0) {
      const own = X.side === 'me' ? taken : dealt;
      own[X.slot] = Math.min(state.sides[X.side].team[X.idx].hpPct, own[X.slot] + loss);
    }
    if (DRAIN[id]) eot[X.side][X.slot] += DRAIN[id] * points;
    eot[X.side][X.slot] += ITEM_FX.shellBell * points * itemIs(X.side, X.idx, 'Shell Bell');
    const ss = SELF_STAGE[id];
    if (ss) {
      dropP[X.side][X.slot] = Math.max(dropP[X.side][X.slot], lands);
      const flip = 1 - 2 * abilityIs(X.side, X.idx, CONTRARY, X.mega);
      for (const [stat, delta] of Object.entries(ss) as [StageStat, number][]) {
        stages[X.side][X.slot][stat] = (stages[X.side][X.slot][stat] ?? 0) + delta * flip * lands;
      }
    }
  }

  // Charge turn (M7c C10): the attack comes next turn. Its damage is valued at `delayed`, for the part of the time the user lives to use it,
  // the target is still there, and the strike hits. Next turn's Protect and speed are not read.
  for (const X of attackers) {
    if (X.kind !== 'attack' || X.idx < 0 || !chargesNow(X)) continue;
    const a = acts.get(X) ?? 0;
    if (a <= 0) continue;
    const acc = accuracyOf(X.move!, {weather: (fieldFor(X) ?? fieldNow).weather ?? ''});
    const alive = 1 - (X.side === 'me' ? koMe : koOpp)[X.slot];
    for (const h of allHits.get(X)!) {
      const o = h.ally ? undefined : occ(h.tSide, h.tSlot, h.rep);
      if (!o || o.idx === 'unknown') continue;
      const stays = 1 - (h.tSide === 'opp' ? koOpp : koMe)[h.tSlot];
      const d = dmgOf(h);
      eot[h.tSide][h.tSlot] -= a * alive * stays * h.share * acc * Math.min(o.hp, d.meanPct) * ctx.cfg.value.delayed;
    }
  }

  // Spiky Shield (M7c C6): a contact attacker that Protect blocks loses 1/8 of its max HP (`data/moves.ts:17539`, `onTryHit` at 17577; the Champions mod only changes PP).
  // Protect-breaking moves go through, so no chip. The blocked share is the protect success times the chance the user is not stopped.
  for (const X of attackers) {
    if (X.kind !== 'attack' || !X.id || X.idx < 0 || BREAKS_PROTECT.has(X.id) || !contact(X)) continue;
    const a = acts.get(X) ?? 0;
    let spiky = 0;
    for (const h of allHits.get(X) ?? []) {
      const V = actors[h.tSide][h.tSlot];
      if (h.ally || V.kind !== 'protect' || V.id !== 'spikyshield' || V.idx < 0) continue;
      spiky += a * h.share * protectSuccess(state.sides[h.tSide].team[V.idx].protectStreak) * (1 - (forcedP.get(V) ?? 0));
    }
    if (spiky <= 0) continue;
    const chip = spiky * 100 * SPIKY_SHIELD_SHARE * (1 - abilityIs(X.side, X.idx, MAGIC_GUARD, X.mega));
    const own = X.side === 'me' ? taken : dealt;
    own[X.slot] = Math.min(state.sides[X.side].team[X.idx].hpPct, own[X.slot] + chip);
  }

  // Stat drops on the target: Parting Shot and the secondary drops of attacks (M7b A11).
  for (const X of attackers) {
    const ps = X.kind === 'status' && !!STATUS_DROPS[X.id ?? ''];
    if (!X.id || (!ps && X.kind !== 'attack')) continue;
    const drops = ps ? [{c: 100, boosts: STATUS_DROPS[X.id] as Partial<Record<StageStat, number>>}] : (SECONDARY[X.id] ?? []).filter(e => e.boosts);
    if (!drops.length) continue;
    const a = acts.get(X) ?? 0;
    for (const h of allHits.get(X)!) {
      const o = occ(h.tSide, h.tSlot, h.rep);
      if (!o || o.idx === 'unknown' || h.ally) continue;
      const alive = ps ? 1 : 1 - dmgOf(h).koProb;
      for (const e of drops) {
        const p = a * h.share * coreOf(h) * (ps ? 1 : secChance(X, h, e.c)) * alive;
        if (p <= 0) continue;
        const want: Partial<Record<StageStat, number>> = {};
        for (const k of ['atk', 'def', 'spa', 'spd', 'spe'] as StageStat[]) {
          const v = (e.boosts as Partial<Record<StageStat, number>>)[k];
          // Speed drops of speed-control moves are valued as order changes elsewhere.
          if (v && !(k === 'spe' && SPEED_CONTROL[X.id])) want[k] = v;
        }
        // Accuracy drops (Muddy Water, Mud-Slap and the rest) count as a share of an Attack and a Special Attack drop (M7c C6).
        const acc = (e.boosts as Partial<Record<string, number>>).accuracy ?? 0;
        if (!Object.keys(want).length && !acc) continue;
        dropP[h.tSide][h.tSlot] = Math.max(dropP[h.tSide][h.tSlot], p);
        const abs: [string, number][] = h.tSide === 'me'
          ? [[toMyCalcMon(state.sides.me.team[o.idx]).ability ?? '', 1]]
          : Object.entries(oppAbil(o.idx));
        const tot = abs.reduce((t, [, w]) => t + w, 0) || 1;
        for (const [ab, w] of abs) {
          const net = dropStages(ab, want);
          if (acc) for (const [k, v] of Object.entries(accuracyStages(ab, acc, ctx.cfg.value.accDropEquiv)) as [StageStat, number][]) net[k] = (net[k] ?? 0) + v;
          for (const [k, v] of Object.entries(net) as [StageStat, number][]) addStage(h.tSide, h.tSlot, k, v * p * w / tot);
        }
      }
    }
  }

  // White Herb: the first stat drop is undone and the item is used up, so the negative stages of a holder are cancelled (M7b A7).
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const s of SLOTS) {
      const A = actors[side][s];
      if (A.kind === 'switch' || A.kind === 'pass' || A.idx < 0) continue;
      const pH = itemIs(side, A.idx, 'White Herb');
      if (pH <= 0) continue;
      for (const [k, v] of Object.entries(stages[side][s]) as [StageStat, number][]) if (v < 0) stages[side][s][k] = v * (1 - pH);
      unburdenGain(side, s, A.idx, pH * Math.max(dropP[side][s], Math.min(1, intimidates[side] + megaIntimidate[side].reduce((t, w) => t + w, 0))));
    }
  }

  // ---- switch-out effects (Regenerator heals, Natural Cure cures) ----
  for (const side of ['me', 'opp'] as SideId[]) {
    for (const s of SLOTS) {
      const A = actors[side][s];
      if (A.kind !== 'switch' || A.idx < 0) continue;
      const m = state.sides[side].team[A.idx];
      if (m.fainted) continue;
      eot[side][s] += abilityIs(side, A.idx, REGENERATOR) * Math.min(RESIDUAL.regenerator * 100, 100 - m.hpPct);
      if (m.status) statusValue += (side === 'me' ? 1 : -1) * abilityIs(side, A.idx, NATURAL_CURE) * ctx.cfg.value.cure[m.status];
    }
  }

  // ---- end of turn: chip, heals and Perish on whoever is in the slot at the end ----
  // A weather or terrain move that probably goes off sets the field the residuals read (M7c C11).
  let fieldEnd: FieldState = fieldNow;
  for (const Y of actors4) if (Y.id && FIELD_MOVE_EFFECT[Y.id] && fieldChangeP(Y) >= 0.5) fieldEnd = patchField(fieldEnd, FIELD_MOVE_EFFECT[Y.id], false);
  const wx = fieldEnd.weather ?? '';
  const terrainNow = fieldEnd.terrain ?? '';
  for (const side of ['me', 'opp'] as SideId[]) {
   for (const s of SLOTS) {
    const lv = leaverAt(side, s);
    // A leaver that may not go (p below 1): the mon that started and its replacement both count, weighted.
    // A random replacement (`mix`) is read bench mon by bench mon, each with its own HP, item, ability and status (M7c C10).
    const variants: {rep: boolean; pick?: number; share: number}[] = !lv ? [{rep: false, share: 1}]
      : [{rep: false, share: 1}, ...(lv.mix && lv.mix.length > 1 ? lv.mix.map(pick => ({rep: true, pick, share: 1 / lv.mix!.length})) : [{rep: true, share: 1}])];
    for (const {rep, pick, share} of variants) {
      const wRep = (!lv ? 1 : rep ? lv.p ?? 1 : 1 - (lv.p ?? 1)) * share;
      if (wRep <= 1e-9) continue;
      const o = occ(side, s, rep, pick);
      if (!o || o.idx === 'unknown') continue;
      const idx = o.idx;
      const m = state.sides[side].team[idx];
      const A = actors[side][s];
      const mega = !rep && A.kind !== 'switch' && A.mega;
      const koNow = side === 'me' ? koMe : koOpp;
      const alive = wRep * (rep ? 1 - repKo[side][s] : lv ? 1 - origKo[side][s] : 1 - koNow[s]);
      const hpLeft = Math.max(0, o.hp - (rep ? repDmg[side][s] : lv ? origDmg[side][s] : side === 'me' ? taken[s] : dealt[s]));
      // Terrain seeds: eaten when the terrain starts under the holder or the holder enters under it (M7b A7).
      const seed = TERRAIN_SEEDS[(/(electric|grassy|psychic|misty)/i.exec(terrainNow)?.[1] ?? '').toLowerCase()];
      if (seed && (terrainNow !== (order.field.terrain ?? '') || A.kind === 'switch' || rep)) {
        const pSeed = alive * itemIs(side, idx, seed.item);
        for (const [k, v] of Object.entries(seed.stage) as [StageStat, number][]) addStage(side, s, k, v * pSeed);
        unburdenGain(side, s, idx, pSeed);
      }
      // Speed Boost: +1 Speed at the end of each turn after the one it came in. Rattled: +1 Speed per Intimidate against it.
      if (A.kind !== 'switch' && !rep) addStage(side, s, 'spe', alive * abilityIs(side, idx, SPEED_BOOST, mega));
      if (intimidates[side] > 0 || megaIntimidate[side].length) addStage(side, s, 'spe', alive * (intimidates[side] + megaIntimidate[side].reduce((t, w) => t + w, 0)) * abilityIs(side, idx, RATTLED, mega));
      if (m.volatiles?.perish === 1 && A.kind !== 'switch') {
        eot[side][s] -= alive * hpLeft;
        koNow[s] = clamp01(1 - (1 - koNow[s]) * (1 - wRep));
        continue;
      }
      const guard = abilityIs(side, idx, MAGIC_GUARD, mega);
      let heal = RESIDUAL.leftovers * 100 * itemIs(side, idx, 'Leftovers');
      let chip = 0;
      const grounded = isGrounded(state, {side, idx});
      if (/grassy/i.test(terrainNow)) heal += RESIDUAL.grassyTerrain * 100 * grounded;
      if (/sand/i.test(wx)) {
        const typeImmune = typesOf(side, idx).some(t => SAND_IMMUNE_TYPES.includes(t)) ? 1 : 0;
        chip += RESIDUAL.sandstorm * 100 * (1 - typeImmune) * (1 - abilityIs(side, idx, SAND_IMMUNE_ABILITIES, mega));
      }
      if (m.status === 'brn') chip += RESIDUAL.burn * 100 * (1 - 0.5 * abilityIs(side, idx, HEATPROOF, mega)) * (1 - guard);
      if (m.status === 'psn' || m.status === 'tox') {
        const steps = m.status === 'tox' ? Math.min(15, (m.volatiles?.toxicTurns ?? 0) + 1) : 0;
        const pHeal = abilityIs(side, idx, POISON_HEAL, mega);
        heal += RESIDUAL.poison * 100 * pHeal;
        chip += (m.status === 'tox' ? RESIDUAL.toxicStep * 100 * steps : RESIDUAL.poison * 100) * (1 - pHeal) * (1 - guard);
      }
      // A mon poisoned by Toxic Spikes on arrival takes the first chip at the end of this turn (M7c C8).
      const arr = rep || A.kind === 'switch' ? entryAt(side, s, rep, pick)?.e : undefined;
      if (arr && (arr.psn > 0 || arr.tox > 0)) {
        const pHeal = abilityIs(side, idx, POISON_HEAL);
        heal += RESIDUAL.poison * 100 * pHeal * (arr.psn + arr.tox);
        chip += (RESIDUAL.poison * 100 * arr.psn + RESIDUAL.toxicStep * 100 * arr.tox) * (1 - pHeal) * (1 - guard);
      }
      if (m.volatiles?.leechSeed) {
        const drain = RESIDUAL.leechSeed * 100 * (1 - guard);
        chip += drain;
        // The heal goes to the mon that planted the seed when the state knows it, else to the first live mon (M7c C3).
        const by = m.volatiles.leechSeedBy;
        const bySlot = by === undefined ? undefined : SLOTS.find(x => actors[other(side)][x].idx === by && live(other(side)).includes(x));
        const seeder = bySlot ?? live(other(side))[0];
        if (seeder !== undefined) eot[other(side)][seeder] += alive * drain;
      }
      eot[side][s] += alive * (Math.min(heal, 100 - hpLeft) - Math.min(chip, hpLeft));
    }
   }
  }

  // ---- entry hazards: moves that set or clear them, and the cost of what stays (M7c C8) ----
  const wv = ctx.cfg.value;
  const hzW = {hp: wv.hp, hazardEntries: wv.hazardEntries, sashBreak: wv.sashBreak, hazardActive: wv.hazardActive};
  /** Expected future cost of `hz` to `side`: entry damage, Sash breaks, poison and the Speed drop for each mon still to enter. */
  const hzCost = (side: SideId, hz: Hazards | undefined): number => {
    if (!hasHazard(hz)) return 0;
    const team = state.sides[side].team;
    const unseen = side === 'opp' ? team.filter(m => !m.brought && !m.fainted).length : 0;
    const slotsLeft = Math.max(0, 4 - team.filter(m => m.brought).length);
    const list: FutureEntry[] = [];
    team.forEach((m, i) => {
      if (m.fainted) return;
      const active = state.sides[side].actives.includes(i);
      const hidden = !m.brought && !active;
      if (hidden && (side === 'me' || unseen === 0)) return;
      const p = hidden ? Math.min(1, slotsLeft / unseen) : 1;
      if (p > 0) list.push({entry: entryOne(side, i, hz), sash: sashP(side, i), active, p});
    });
    return hazardCost(list, hzW, {psn: wv.cure.psn * wv.status, tox: wv.cure.tox * wv.status}, wv.stage.spe);
  };
  /** What the screens on a side are worth to it, scaled by the turns they have left. */
  const screenBenefit = (side: SideId): number => {
    const f = state.field.sides[side];
    return [f.reflect, f.lightScreen, f.auroraVeil].reduce((t, x) => t + (x ? wv.screen * clamp01(x.turnsLeft / 5) : 0), 0);
  };
  // Positive favours me: a cost on the opposing side is good for me.
  let hazardValue = hzCost('opp', sideHz('opp')) - hzCost('me', sideHz('me'));
  const addCost = (side: SideId, d: number): void => { hazardValue += (side === 'opp' ? 1 : -1) * d; };
  const hitLands = (A: Actor): number => (allHits.get(A) ?? []).filter(h => !h.ally).reduce((t, h) => t + h.share * coreOf(h), 0);
  // A grounded Poison type that enters takes the Toxic Spikes off its side: the later cost of them is gone (M7c C11).
  for (const side of ['me', 'opp'] as SideId[]) {
    const hz = sideHz(side);
    if (!hz?.toxicSpikes) continue;
    for (const ts of SLOTS) {
      for (const rep of leaverAt(side, ts) ? [false, true] : [false]) {
        const x = entryAt(side, ts, rep);
        if (x && x.e.absorbs > 0) addCost(side, -x.w * x.e.absorbs * (hzCost(side, hz) - hzCost(side, {...hz, toxicSpikes: undefined})));
      }
    }
  }
  for (const A of actors4) {
    if (A.kind === 'switch' || A.kind === 'pass' || A.idx < 0 || !A.id) continue;
    const a = acts.get(A) ?? 0;
    if (a <= 0) continue;
    const id = A.id, foe = other(A.side);
    const setter = HAZARD_SETTERS[id];
    if (setter) {
      const onHit = HAZARD_ON_HIT.has(id);
      // A status setter is never missed (it targets a side) but Magic Bounce on either foe sends it back; an attack sets it on a hit.
      const mb = onHit ? 0 : 1 - SLOTS.reduce<number>((t, s) => { const m = here(foe, s); return m ? t * (1 - abilityVs(A, foe, m.idx, MAGIC_BOUNCE, m.mega)) : t; }, 1);
      const p = onHit ? clamp01(a * hitLands(A)) * (1 - abilityIs(A.side, A.idx, SHEER_FORCE, A.mega)) : a;
      const to = (side: SideId, w: number): void => {
        if (w > 0) addCost(side, w * (hzCost(side, withHazard(sideHz(side), setter)) - hzCost(side, sideHz(side))));
      };
      to(foe, p * (1 - mb));
      to(A.side, p * mb);
    }
    if (SPIN_CLEARS.has(id) && A.kind === 'attack') {
      const p = clamp01(a * hitLands(A));
      if (p > 0) addCost(A.side, p * (hzCost(A.side, undefined) - hzCost(A.side, sideHz(A.side))));
      if (id === 'rapidspin') addStage(A.side, A.slot, 'spe', p);
    }
    if (SWEEP_BOTH.has(id)) {
      // Defog is aimed at a foe and can miss; Tidy Up cannot.
      const p = id === 'defog' ? clamp01(a * (allHits.get(A)?.length ? hitLands(A) : 1)) : a;
      if (p > 0) {
        for (const side of ['me', 'opp'] as SideId[]) addCost(side, p * (hzCost(side, undefined) - hzCost(side, sideHz(side))));
        // Defog also takes the screens off the target's side.
        if (id === 'defog') addCost(foe, p * screenBenefit(foe));
      }
    }
    if (id === 'courtchange') {
      // Every side condition swaps: hazards, screens and Tailwind. A Tailwind that moves keeps its turns, and counts for the ones it has left (M7c C11).
      for (const side of ['me', 'opp'] as SideId[]) {
        addCost(side, a * (hzCost(side, sideHz(other(side))) - hzCost(side, sideHz(side))));
        addCost(side, a * (screenBenefit(side) - screenBenefit(other(side))));
      }
      const tw = state.field.sides;
      const holder: SideId | undefined = tw.me.tailwind && !tw.opp.tailwind ? 'me' : tw.opp.tailwind && !tw.me.tailwind ? 'opp' : undefined;
      if (holder) fieldDelta.tailwind += (A.side === 'me' ? 1 : -1) * a * tailwindSwapGain(order, A.side) * clamp01((tw[holder].tailwind!.turnsLeft - 1) / 3);
    }
    // Toxic Debris: a physical hit on the holder lays Toxic Spikes on the attacker's side.
    if (A.kind === 'attack' && moveCategory(A.move!) === 'Physical') {
      for (const h of allHits.get(A) ?? []) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (h.ally || !o || o.idx === 'unknown') continue;
        const p = a * h.share * coreOf(h) * abilityVs(A, h.tSide, o.idx, TOXIC_DEBRIS);
        if (p > 0) addCost(A.side, p * (hzCost(A.side, withHazard(sideHz(A.side), 'toxicSpikes')) - hzCost(A.side, sideHz(A.side))));
      }
    }
  }

  // ---- setup, recovery, screens and Coaching (M7c C5) ----
  /** Choice items and the stat each raises by 1.5x, the size of one stage. */
  const CHOICE_STAGE: Readonly<Record<string, string>> = {'Choice Scarf': 'spe', 'Choice Band': 'atk', 'Choice Specs': 'spa'};
  const flipOf = (side: SideId, idx: number, mega = false): number => 1 - 2 * abilityIs(side, idx, CONTRARY, mega);
  const healBy = (side: SideId, slot: Slot, pct: number, p: number): void => {
    const o = p > 0 ? occ(side, slot) : undefined;
    if (o && o.idx !== 'unknown') eot[side][slot] += p * Math.min(pct, Math.max(0, 100 - o.hp));
  };
  /** The partner's slot when it stays on the field and is alive. */
  const partnerSlot = (A: Actor): Slot | undefined => {
    const P = actors[A.side][partner(A.slot)];
    return P.idx >= 0 && P.kind !== 'switch' && !state.sides[A.side].team[P.idx].fainted ? P.slot : undefined;
  };
  for (const A of actors4) {
    if (A.idx < 0 || !A.id || A.kind === 'switch' || A.kind === 'pass' || state.sides[A.side].team[A.idx].fainted) continue;
    const a = acts.get(A) ?? 0;
    if (a <= 0) continue;
    const id = A.id;
    // Mummy and Wandering Spirit (M7c C7): a contact hit gives the attacker the holder's ability (Wandering Spirit swaps the two). Lingering
    // Aroma is not in the gen 0 dex. Only later reads of the attacker's ability see it.
    if (A.kind === 'attack' && contact(A)) {
      for (const h of allHits.get(A) ?? []) {
        const o = occ(h.tSide, h.tSlot, h.rep);
        if (!o || o.idx === 'unknown' || h.ally) continue;
        const p = a * h.share * coreOf(h);
        const m = abilityBase(h.tSide, o.idx, MUMMY_SET), w = abilityBase(h.tSide, o.idx, WANDERING_SPIRIT_SET);
        if (m > 0) setAbility(A.side, A.idx, 'Mummy', p * m);
        if (w > 0) { setAbility(A.side, A.idx, 'Wandering Spirit', p * w); setAbility(h.tSide, o.idx, topAbility(A.side, A.idx), p * w); }
      }
    }
    if (A.kind === 'status') {
      const boost = SELF_BOOSTS[id];
      // Growth gives +2 in sun (`data/moves.ts:7875` onModifyMove); a sun move that goes off first counts at its chance (M7c C11).
      const sunP = id !== 'growth' ? 0 : SAME_WEATHER.Sun.test((fieldFor(A) ?? fieldNow).weather ?? '') ? 1 : (() => { const fc = fieldChangeBefore(A); return fc?.patch.weather === 'Sun' ? fc.p : 0; })();
      if (boost) for (const [k, v] of Object.entries(boost) as [StageStat, number][]) addStage(A.side, A.slot, k, v * (1 + sunP) * flipOf(A.side, A.idx, A.mega) * a);
      // Belly Drum and Clangorous Soul (M7c C11): the stages come with an HP cost (paid in the sacrifice pass below); both fail at low HP.
      const mon0 = state.sides[A.side].team[A.idx];
      const hcs = hpCostSetup(id, mon0.hpPct, mon0.boosts?.atk ?? 0, flipOf(A.side, A.idx, A.mega));
      if (hcs) for (const [k, v] of Object.entries(hcs.boosts) as [StageStat, number][]) addStage(A.side, A.slot, k, v * a);
      // Rest: heals to full and sleeps (counted as `cure.slp`); it fails at full HP, asleep, under Insomnia or Vital Spirit, and on Electric or Misty Terrain.
      if (id === 'rest') {
        const grounded = isGrounded(state, {side: A.side, idx: A.idx});
        const blocked = clamp01(abilityIs(A.side, A.idx, REST_BLOCKERS, A.mega) + (/(electric|misty)/i.test(fieldNow.terrain ?? '') ? grounded : 0));
        const p = mon0.hpPct < 100 && mon0.status !== 'slp' ? a * (1 - blocked) : 0;
        if (p > 0) {
          healBy(A.side, A.slot, 100, p);
          const wake = clamp01(itemIs(A.side, A.idx, 'Lum Berry') + itemIs(A.side, A.idx, 'Chesto Berry'));
          statusValue += (A.side === 'me' ? -1 : 1) * p * wv.cure.slp * (1 - wake) + (mon0.status ? (A.side === 'me' ? 1 : -1) * p * wv.cure[mon0.status] : 0);
        }
      }
      const ps = id === 'coaching' && A.target?.kind === 'ally' ? partnerSlot(A) : undefined;
      if (ps !== undefined) {
        const P = actors[A.side][ps];
        for (const [k, v] of Object.entries(COACHING) as [StageStat, number][]) addStage(A.side, ps, k, v * flipOf(P.side, P.idx, P.mega) * a);
      }
      const share = HEAL_SHARE[id] ?? (WEATHER_HEAL.has(id) ? weatherHeal(fieldNow.weather) : 0);
      if (share) healBy(A.side, A.slot, share * 100, a);
      if (id === 'lifedew') {
        healBy(A.side, A.slot, LIFE_DEW * 100, a);
        const pSlot = partnerSlot(A);
        if (pSlot !== undefined) healBy(A.side, pSlot, LIFE_DEW * 100, a);
      }
      // Wish: half of the user's max HP next turn, to whichever mon is in the slot then (valued at `delayed`).
      if (id === 'wish') healBy(A.side, A.slot, WISH_SHARE * 100, a * wv.delayed);
      // Pollen Puff aimed at the partner is a status action here (it heals half, `kind` in `actions.ts`).
      if (id === 'pollenpuff' && A.target?.kind === 'ally') {
        const pSlot = partnerSlot(A);
        if (pSlot !== undefined) healBy(A.side, pSlot, 50, a);
      }
      if (id === 'healpulse') {
        for (const h of allHits.get(A) ?? []) healBy(h.tSide, h.tSlot, 50, a * h.share * coreOf(h));
        const pSlot = A.target?.kind === 'ally' ? partnerSlot(A) : undefined;
        if (pSlot !== undefined) healBy(A.side, pSlot, 50, a);
      }
      if (id === 'strengthsap') {
        for (const h of allHits.get(A) ?? []) {
          const o = occ(h.tSide, h.tSlot, h.rep);
          if (h.ally || !o || o.idx === 'unknown') continue;
          healBy(A.side, A.slot, sapHealPct(state, {side: A.side, idx: A.idx}, {side: h.tSide, idx: o.idx}), a * h.share * coreOf(h));
        }
      }
      // Ability changers (M7c C7): the target's ability is replaced for the rest of this turn's reads (Damp, contact and end-of-turn
      // abilities, Intimidate and so on). The calc damage above was made with the old ability. The long-term value of the swap is left out.
      if (ABILITY_CHANGERS[id]) {
        const spec = ABILITY_CHANGERS[id];
        for (const h of allHits.get(A) ?? []) {
          const o = occ(h.tSide, h.tSlot, h.rep);
          if (!o || o.idx === 'unknown') continue;
          const p = a * h.share * coreOf(h);
          if (spec.set !== undefined) setAbility(h.tSide, o.idx, spec.set, p);
          else if (spec.give === 'user') setAbility(h.tSide, o.idx, topAbility(A.side, A.idx), p);
          else if (spec.give === 'target') setAbility(A.side, A.idx, topAbility(h.tSide, o.idx), p);
        }
      }
      // Trick and Switcheroo (M7c C6): the two mons swap items. It fails on Sticky Hold and on a Mega Stone either side. Value for the
      // user: the target loses its item, the user loses its own, and a Choice lock moves from the user's item to the target's.
      if (TRICK_MOVES.has(id)) {
        const mineI = itemTraits(A.side, A.idx);
        for (const h of allHits.get(A) ?? []) {
          const o = occ(h.tSide, h.tSlot, h.rep);
          if (h.ally || !o || o.idx === 'unknown') continue;
          const theirs = itemTraits(h.tSide, o.idx);
          const p = a * h.share * coreOf(h) * (1 - abilityVs(A, h.tSide, o.idx, STICKY_HOLD)) * (1 - mineI.stone) * (1 - theirs.stone);
          statusValue += (A.side === 'me' ? 1 : -1) * p * (wv.itemLoss * (theirs.has - mineI.has) + wv.choiceLock * (mineI.choice - theirs.choice));
          // Scarf, Band and Specs are each worth exactly one stage of Speed, Attack or Special Attack (x1.5): the stat moves with the item, from the next turn on.
          for (const [item, stat] of Object.entries(CHOICE_STAGE) as [string, StageStat][]) {
            const d = p * (itemIs(h.tSide, o.idx, item) - itemIs(A.side, A.idx, item));
            addStage(A.side, A.slot, stat, d);
            addStage(h.tSide, h.tSlot, stat, -d);
          }
        }
      }
      // Perish Song (M7c C6): every mon on the field without Soundproof faints in three turns unless it leaves. A mon that cannot
      // leave (Shadow Tag, or nothing on the bench) is worth `perish`; one that can leave costs `perishSwitchCost`.
      if (id === PERISH_SONG) {
        for (const side of ['me', 'opp'] as SideId[]) {
          for (const s of SLOTS) {
            const o = occ(side, s);
            if (!o || o.idx === 'unknown' || state.sides[side].team[o.idx].fainted) continue;
            const vm = state.sides[side].team[o.idx];
            if (vm.volatiles?.perish) continue;
            const trapped = benchOf(side).length === 0 || trappedByShadowTag(state, side, vm);
            const sound = 1 - abilityVs(A, side, o.idx, SOUNDPROOF);
            statusValue += (side === 'opp' ? 1 : -1) * a * tryEst(A) * sound * (trapped ? wv.perish : wv.perishSwitchCost);
          }
        }
      }
      // A screen: this turn's hits are in the damage (`screenP`); the later turns count at `screen` x `screenHorizon` / 5.
      const sk = SCREEN_MOVES[id];
      if (sk && !state.field.sides[A.side][sk] && (sk !== 'auroraVeil' || isSnow(fieldNow.weather))) {
        hazardValue += (A.side === 'me' ? 1 : -1) * a * wv.screen * Math.min(wv.screenHorizon, 5) / 5;
      }
    }
  }

  // ---- sacrifice and counter moves (M7c C7) ----
  const damp = Math.max(...(['me', 'opp'] as SideId[]).map(sd => anyHere(sd, m => abilityIs(sd, m.idx, DAMP, m.mega))));
  for (const A of actors4) {
    if (A.idx < 0 || !A.id || A.kind === 'switch' || A.kind === 'pass') continue;
    const mon = state.sides[A.side].team[A.idx];
    if (mon.fainted) continue;
    const own = A.side === 'me' ? taken : dealt, kos = A.side === 'me' ? koMe : koOpp, foeDmg = A.side === 'me' ? dealt : taken, foeKo = A.side === 'me' ? koOpp : koMe;
    const a0 = acts.get(A) ?? 0;
    if (a0 <= 0) continue;
    const sign = A.side === 'me' ? 1 : -1;
    // Belly Drum and Clangorous Soul pay their HP cost, and fail at low HP (M7c C11).
    const hcs = A.kind === 'status' ? hpCostSetup(A.id, mon.hpPct, mon.boosts?.atk ?? 0, 1 - 2 * abilityIs(A.side, A.idx, CONTRARY, A.mega)) : undefined;
    if (hcs) own[A.slot] = Math.min(mon.hpPct, own[A.slot] + a0 * hcs.cost * 100);
    // Substitute: the user pays 1/4 of its max HP (it fails at 25% or less; the Substitute itself is read in the damage totals above).
    if (A.id === 'substitute' && A.kind === 'status' && mon.hpPct > 25 && !mon.volatiles?.substitute) own[A.slot] = Math.min(mon.hpPct, own[A.slot] + a0 * 25);
    // The user faints. Explosion and its kin fail while a Damp mon is on the field; Healing Wish fails with no bench.
    if (SACRIFICE.has(A.id)) {
      const boom = A.id === 'explosion' || A.id === 'selfdestruct' || A.id === 'mistyexplosion';
      const bench = benchOf(A.side);
      const a = a0 * (boom ? 1 - damp : 1) * (A.id === 'healingwish' ? (bench.length ? 1 : 0) : 1);
      if (a > 0) {
        own[A.slot] += a * Math.max(0, mon.hpPct - own[A.slot]);
        kos[A.slot] = clamp01(1 - (1 - kos[A.slot]) * (1 - a));
        // Final Gambit deals the user's HP to the target (both max HP counted equal: the stats of the two are not read).
        if (A.id === 'finalgambit') {
          for (const h of allHits.get(A) ?? []) {
            const o = occ(h.tSide, h.tSlot, h.rep);
            if (h.ally || !o || o.idx === 'unknown') continue;
            const p = a * h.share * coreOf(h);
            foeDmg[h.tSlot] += p * Math.min(o.hp, mon.hpPct);
            if (mon.hpPct >= o.hp) foeKo[h.tSlot] = clamp01(1 - (1 - foeKo[h.tSlot]) * (1 - p));
          }
        }
        // Healing Wish heals the next mon in full and cures it: counted on the mean bench mon (the replacement is not chosen yet).
        if (A.id === 'healingwish') {
          const missing = bench.reduce((t, i) => t + 100 - state.sides[A.side].team[i].hpPct, 0) / bench.length;
          const cure = bench.reduce((t, i) => t + (state.sides[A.side].team[i].status ? ctx.cfg.value.cure[state.sides[A.side].team[i].status as keyof typeof ctx.cfg.value.cure] ?? 0 : 0), 0) / bench.length;
          eot[A.side][A.slot] += a * missing;
          statusValue += sign * a * cure;
        }
      }
    }
    // Counter, Mirror Coat, Metal Burst, Comeuppance: k x what the user took this turn from the matching category (the hit comes
    // first: the move has priority -5). The two max HPs are counted equal. A foe that did not hit the user takes nothing.
    const cm = COUNTER_MOVES[A.id];
    if (cm) {
      for (const X of attackers) {
        if (X.side === A.side || X.kind !== 'attack' || !X.move || (cm.cat && moveCategory(X.move) !== cm.cat)) continue;
        let back = 0;
        for (const h of allHits.get(X) ?? []) {
          if (h.tSide !== A.side || h.tSlot !== A.slot || h.rep) continue;
          back += (acts.get(X) ?? 0) * h.share * coreOf(h) * before(X, A) * Math.min(dmgOf(h).meanPct, mon.hpPct);
        }
        const tgt = state.sides[X.side].team[X.idx];
        const gain = a0 * cm.k * back;
        if (gain > 0 && X.idx >= 0) foeDmg[X.slot] = Math.min(tgt.hpPct, foeDmg[X.slot] + gain);
      }
    }
  }

  // ---- Encore: the repeated move's own effect (M7c C12d) ----
  // The target repeats its last move instead of its chosen one. The move goes through this same function with every other actor
  // passing, so accuracy, P(acts), Protect's 1/3 chain and the self-move effects all come from the existing paths; the result is added
  // with the weight P(Encore lands before the target acts). A single-target attack goes to the slot it last aimed at if that foe is
  // still there, else 50/50 over the foe slots. Field, side and ally moves have no effect. The extra run ignores the order against
  // the other actors, and a repeated Protect does not block this turn's later hits (`lim:encore-effect`).
  for (const e of encoreRuns) {
    const L = e.move, cls = targetClass(L);
    const V = e.V, foeSide = other(V.side);
    let tgts: [TargetRef, number][];
    if (cls === 'self' || cls === 'spreadFoes' || cls === 'spreadAll') tgts = [[{kind: cls}, 1]];
    else if (cls === 'foe') {
      const live2 = SLOTS.filter(s => occ(foeSide, s));
      if (!live2.length) continue;
      tgts = e.lastTarget !== undefined && live2.includes(e.lastTarget) ? [[{kind: 'foe', slot: e.lastTarget}, 1]] : live2.map(s => [{kind: 'foe', slot: s} as TargetRef, 1 / live2.length]);
    } else continue;
    for (const [target, w] of tgts) {
      const idle = (slot: Slot): OppActionInfo => ({action: {kind: 'pass', slot}, weight: 1, kind: 'pass', hits: [], score: 0});
      const myPass = (slot: Slot): Action => ({kind: 'pass', slot});
      const run = V.side === 'me'
        ? resolvePair(ctx, {actions: V.slot === 0 ? [{kind: 'move', slot: 0, move: L, target}, myPass(1)] : [myPass(0), {kind: 'move', slot: 1, move: L, target}], key: 'encore'}, [idle(0), idle(1)])
        : resolvePair(ctx, {actions: [myPass(0), myPass(1)], key: 'encore'}, [0, 1].map(s => s === V.slot
          ? {action: {kind: 'move', slot: V.slot, idx: V.idx, move: L, target}, weight: 1, kind: /^(protect|detect)$/i.test(L) ? 'protect' : 'move', hits: [], score: 0} as OppActionInfo
          : idle(s as Slot)) as [OppActionInfo, OppActionInfo]);
      const k = e.p * w;
      for (const s of SLOTS) {
        dealt[s] += k * run.dealt[s]; taken[s] += k * run.taken[s];
        koOpp[s] = clamp01(1 - (1 - koOpp[s]) * (1 - k * run.koOpp[s])); koMe[s] = clamp01(1 - (1 - koMe[s]) * (1 - k * run.koMe[s]));
        for (const sd of ['me', 'opp'] as SideId[]) {
          eot[sd][s] += k * (run.eot?.[sd][s] ?? 0);
          for (const [st, v] of Object.entries(run.stages?.[sd][s] ?? {}) as [StageStat, number][]) stages[sd][s][st] = (stages[sd][s][st] ?? 0) + k * v;
        }
      }
      fieldDelta.tailwind += k * run.fieldDelta.tailwind; fieldDelta.trickRoom += k * run.fieldDelta.trickRoom;
      statusValue += k * run.statusValue;
    }
  }

  const koBefore: Record<SideId, [number, number]> = {me: [0, 0], opp: [0, 0]};
  for (const A of actors4) if (A.kind !== 'switch' && A.kind !== 'pass' && A.idx >= 0) koBefore[A.side][A.slot] = koBeforeOf(A);

  return {dealt, taken, koOpp, koMe, koBefore, fieldDelta, statusValue, flags, eot, stages, ...(hazardValue ? {hazardValue} : {})};
}
