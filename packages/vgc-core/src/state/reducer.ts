import type {BattleEvent} from '../events';
import {canonicalName, lookupItem, lookupMove, lookupSpecies} from '../dex';
import {heldItem, isMegaForme, megaAbility} from './select';
import {castformForme, formeAfterMove, formeAfterSwitchOut, formeFamily, hungerSwitched} from '../data/formes';
import {toId} from '../format';
import {normalizeTerrain, normalizeWeather} from '../calc/build';
import {CHARGE_MOVES, FIELD_SETTERS} from '../turn/movedata';
import {usageSources} from '../data/usage';
import type {PokemonSet, SideId} from '../types';
import type {ApplyResult, BattleState, BoostId, MonState, SideFieldState, SideState, StateIssue, Volatiles} from './types';

const MAX_BROUGHT = 4;
const DURATION = {weather: 5, terrain: 5, trickRoom: 5, tailwind: 4, screen: 5, room: 5, gravity: 5};
/** Turns a field lasts with the extending item (Heat Rock, Damp Rock, Smooth Rock, Icy Rock, Terrain Extender, Light Clay). */
const EXTENDED = 8;
const WEATHER_ROCK: Record<string, string> = {Sun: 'Heat Rock', Rain: 'Damp Rock', Sand: 'Smooth Rock', Snow: 'Icy Rock', Hail: 'Icy Rock'};
/** The item a mon is known to hold: my set (unless used up), or what the opponent revealed or its open team sheet lists (M7c C4). */
const knownItem = (state: BattleState, side: SideId, idx: number | null): string | undefined => {
  const m = idx === null ? undefined : state.sides[side].team[idx];
  return !m || m.revealed.itemConsumed ? undefined : side === 'me' ? heldItem(m) : m.revealed.item ?? m.sheet?.item;
};
/** Does a mon that could have set the field hold `item`? `by` names the setter; without it any active mon on `sides` counts. */
const holds = (state: BattleState, item: string, sides: SideId[], by?: {side: SideId; species: string}): boolean => {
  if (by) {
    const idx = findMon(state, by.side, by.species);
    return idx >= 0 && knownItem(state, by.side, idx) === item;
  }
  return sides.some(s => state.sides[s].actives.some(i => knownItem(state, s, i) === item));
};
/** Protect family. Their success chance is 1/3^streak. */
export const STALL_MOVES = new Set(['protect', 'detect', 'spikyshield', 'banefulbunker', 'kingsshield', 'silktrap', 'obstruct', 'burningbulwark', 'endure']);
/** Wide Guard and Quick Guard: they can repeat without a failure chance, but a guard that works still advances the streak. */
export const GUARD_MOVES = new Set(['wideguard', 'quickguard']);
const PROTECT_MOVES = new Set([...STALL_MOVES, ...GUARD_MOVES]);

/** Volatiles with no keys are dropped, so equal states compare equal. */
const tidy = (v: Volatiles): Volatiles | undefined => (Object.values(v).some(x => x !== undefined) ? v : undefined);
/**
 * What a mon keeps when it leaves the field: the sleep and freeze counters (they live in the status state, which a switch does not
 * clear: Showdown `sim/pokemon.ts:1530`). The Toxic stage goes back to 0 on switch-in while the status stays (`data/conditions.ts:151-153`).
 */
const afterLeaving = (m: MonState): Volatiles | undefined => {
  const {sleepTurns, freezeTurns} = m.volatiles ?? {};
  return tidy({sleepTurns, freezeTurns, toxicTurns: m.status === 'tox' ? 0 : undefined});
};
const tickTurns = (t: number | undefined): number | undefined => (t !== undefined && t > 1 ? t - 1 : undefined);
const tickMove = <T extends {move: string; turns: number}>(t: T | undefined): T | undefined =>
  (t && t.turns > 1 ? {...t, turns: t.turns - 1} : undefined);

const zeroBoosts = (): Record<BoostId, number> => ({atk: 0, def: 0, spa: 0, spd: 0, spe: 0});

function newMon(species: string, set?: PokemonSet): MonState {
  return {
    species, set, brought: false, active: false, hpPct: 100, fainted: false, status: null,
    boosts: zeroBoosts(), revealed: {moves: [], itemConsumed: false}, turnsActive: 0, protectStreak: 0, usedProtectThisTurn: false,
  };
}

/**
 * My set lists a Mega forme with its stone ('Charizard-Mega-Y @ Charizardite Y'). The Pokémon is in its base
 * forme until the Mega Evolution, so `form` starts as the base species. `species` stays as listed.
 */
function startingForm(set: PokemonSet): string | undefined {
  if (!isMegaForme(set.species) || !set.item) return undefined;
  const stones = (lookupItem(set.item) as {megaStone?: Record<string, string>} | undefined)?.megaStone;
  if (!stones) return undefined;
  return Object.keys(stones).find(base => toId(stones[base]) === toId(set.species));
}

export function initBattle(opts: {me: PokemonSet[]; opp?: string[]}): BattleState {
  const resolve = (s: string) => canonicalName('species', s) ?? s;
  return {
    turn: 1,
    sides: {
      me: {team: opts.me.map(s => ({...newMon(s.species, s), form: startingForm(s)})), actives: [null, null]},
      opp: {team: (opts.opp ?? []).map(s => newMon(resolve(s))), actives: [null, null]},
    },
    field: {sides: {me: {}, opp: {}}},
  };
}

// ---- helpers (all pure) ----

const err = (code: string, message: string): ApplyResult => ({ok: false, error: {code, message}});

const baseOf = (name: string): string => toId((lookupSpecies(name) as {baseSpecies?: string} | undefined)?.baseSpecies ?? name);

/** Find a team member by exact species/forme id, else by base species (Mega, Aegislash formes). */
export function findMon(state: BattleState, side: SideId, species: string): number {
  const team = state.sides[side].team;
  const id = toId(species);
  let i = team.findIndex(m => toId(m.species) === id || (m.form && toId(m.form) === id));
  if (i < 0) {
    const base = baseOf(species);
    i = team.findIndex(m => baseOf(m.species) === base);
  }
  return i;
}

function patchMon(state: BattleState, side: SideId, idx: number, patch: Partial<MonState>): BattleState {
  const s = state.sides[side];
  const team = s.team.map((m, i) => (i === idx ? {...m, ...patch} : m));
  return {...state, sides: {...state.sides, [side]: {...s, team}}};
}
function patchSide(state: BattleState, side: SideId, patch: Partial<SideState>): BattleState {
  return {...state, sides: {...state.sides, [side]: {...state.sides[side], ...patch}}};
}

/** Mark a mon as brought, enforcing the pick-4 limit. */
function ensureBrought(state: BattleState, side: SideId, idx: number): BattleState | StateIssue {
  const team = state.sides[side].team;
  if (team[idx].brought) return state;
  if (team.filter(m => m.brought).length >= MAX_BROUGHT) {
    return {code: 'TooManyBrought', message: `${side} already has ${MAX_BROUGHT} Pokémon brought; ${team[idx].species} would be a fifth`};
  }
  return patchMon(state, side, idx, {brought: true});
}
const isIssue = (x: BattleState | StateIssue): x is StateIssue => 'code' in x;

function withForm(m: MonState, species: string): Partial<MonState> {
  // An event that names only the preview name of a changing-forme Pokémon ('Aegislash', 'Palafin') says nothing about its forme.
  const fam = formeFamily(m.species);
  if (fam && (toId(species) === toId(fam.preview) || toId(species) === toId(m.species))) return {};
  const c = canonicalName('species', species) ?? species;
  // A Mega never reverts: an event that names the base species after the Mega Evolution says nothing new.
  if (isMegaForme(m.form ?? m.species) && !isMegaForme(c)) return {};
  return toId(c) !== toId(m.species) ? {form: c} : {form: undefined};
}

/** Forme change caused by using `move` (Aegislash's Stance Change). Only when the event did not name a forme. */
function formAfterMove(m: MonState, evSpecies: string, move: string): Partial<MonState> {
  const fam = formeFamily(m.species);
  if (!fam || toId(evSpecies) !== toId(fam.preview) && toId(evSpecies) !== toId(m.species)) return {};
  const cat = (lookupMove(move) as {category?: string} | undefined)?.category;
  const f = formeAfterMove(m.form ?? m.species, move, cat === 'Physical' || cat === 'Special');
  return f ? {form: toId(f) === toId(m.species) ? undefined : f} : {};
}

/** Mimikyu with its Disguise still up. */
export const isDisguiseIntact = (m: MonState): boolean => toId(m.form ?? m.species) === 'mimikyu';

/** Hunger Switch at turn end: the other Morpeko forme. */
function hungerForm(m: MonState): Partial<MonState> {
  const next = hungerSwitched(m.form ?? m.species);
  return next ? {form: toId(next) === toId(m.species) ? undefined : next} : {};
}

/** Castform follows the weather while it is on the field. */
function syncCastform(state: BattleState): BattleState {
  const want = castformForme(state.field.weather?.name);
  let next = state;
  for (const side of ['me', 'opp'] as SideId[]) {
    state.sides[side].team.forEach((m, i) => {
      if (!m.active || formeFamily(m.species)?.preview !== 'Castform') return;
      const form = toId(want) === toId(m.species) ? undefined : want;
      if (m.form !== form) next = patchMon(next, side, i, {form});
    });
  }
  return next;
}

const MOVE_CATEGORY = (move: string) => (lookupMove(move) as {category?: string} | undefined)?.category;

type Ctx = {state: BattleState; side: SideId; idx: number; mon: MonState};

/** Resolve the acting mon and reject events from unknown or fainted Pokémon. */
function actor(state: BattleState, side: SideId, species: string, need: 'active' | 'brought' | 'any', orFainted = false): Ctx | ApplyResult {
  const idx = findMon(state, side, species);
  if (idx < 0) return err('UnknownMon', `${species} is not on ${side}'s team`);
  const mon = state.sides[side].team[idx];
  if (mon.fainted) return orFainted ? {state, side, idx, mon} : err('ActorFainted', `${mon.species} (${side}) has fainted`);
  if (need === 'active' && !mon.active) return err('NotActive', `${mon.species} (${side}) is not on the field`);
  if (need === 'brought' && !mon.brought) {
    const r = ensureBrought(state, side, idx);
    if (isIssue(r)) return err(r.code, r.message);
    return {state: r, side, idx, mon: r.sides[side].team[idx]};
  }
  return {state, side, idx, mon};
}
const isCtx = (x: Ctx | ApplyResult): x is Ctx => 'idx' in x;

const decrement = (t: {turnsLeft: number} | undefined) => (t && t.turnsLeft > 1 ? {...t, turnsLeft: t.turnsLeft - 1} : undefined);

/** The ability a mon has now, when it is certain: a Mega forme has one ability; else my set, or what the opponent showed or listed. */
const abilityNow = (side: SideId, m: MonState): string | undefined => {
  const forme = m.form ?? m.species;
  if (isMegaForme(forme)) return (lookupSpecies(forme) as {abilities?: Record<string, string>} | undefined)?.abilities?.['0'];
  return side === 'me' ? m.set?.ability : m.revealed.ability ?? m.sheet?.ability;
};

/**
 * Weather or terrain from an ability, when its holder comes in or Mega Evolves. The same field already up stays as it is. A later setter
 * replaces an earlier one. An opponent whose ability is unknown sets nothing: the warning asks the user to say what is on screen.
 */
function enterField(state: BattleState, side: SideId, idx: number, warn: (code: string, message: string) => void): BattleState {
  const mon = state.sides[side].team[idx];
  const name = canonicalName('ability', abilityNow(side, mon) ?? '');
  if (!name) {
    if (side === 'opp') {
      for (const src of usageSources(mon.species)) {
        const may = src.entry.abilities.map(([a]) => canonicalName('ability', a) ?? a).find(a => FIELD_SETTERS[a]);
        if (!may) continue;
        const e = FIELD_SETTERS[may];
        warn('FieldMaybeSet', `${mon.species} may have ${may}: if it did, say "${e.terrain ? `terrain ${e.terrain.toLowerCase()}` : `weather ${e.weather!.toLowerCase()}`}"`);
        break;
      }
    }
    return state;
  }
  const e = FIELD_SETTERS[name];
  if (!e) return state;
  const by = {side, species: mon.species};
  let field = state.field;
  if (e.weather && field.weather?.name !== e.weather) {
    const rock = WEATHER_ROCK[e.weather];
    field = {...field, weather: {name: e.weather, turnsLeft: rock && holds(state, rock, [side], by) ? EXTENDED : DURATION.weather, setBy: by}};
  }
  if (e.terrain && field.terrain?.name !== e.terrain) {
    field = {...field, terrain: {name: e.terrain, turnsLeft: holds(state, 'Terrain Extender', [side], by) ? EXTENDED : DURATION.terrain, setBy: by}};
  }
  return field === state.field ? state : {...state, field};
}

/**
 * Does this move spend a turn charging before it strikes? Sun and rain skip the charge of some moves, and the holder of Mega Sol sees sun
 * whatever the weather is. The tracker and the search (`chargesNow`) both use this. Champions has no Power Herb.
 */
export function needsCharge(moveId: string, weather: string, megaSol: boolean): boolean {
  const ch = CHARGE_MOVES[moveId];
  const seen = megaSol ? 'sun' : weather;
  return !!ch && !(ch === 'unlessSun' && /sun/i.test(seen)) && !(ch === 'unlessRain' && /rain/i.test(seen));
}

/** Mega Sol, as far as it is known. My set may list the Mega's ability before the Mega Evolution, so mine must be in that forme. */
const hasMegaSol = (side: SideId, m: MonState): boolean =>
  (side === 'opp' || isMegaForme(m.form ?? m.species)) && toId(abilityNow(side, m) ?? '') === 'megasol';

/** Did this event turn the mon into a Mega forme? */
const becameMega = (before: MonState, state: BattleState, side: SideId, idx: number): boolean => {
  const now = state.sides[side].team[idx];
  return !isMegaForme(before.form ?? before.species) && isMegaForme(now.form ?? now.species);
};

// ---- reducer ----

/**
 * Apply one event. Pure and immutable. Battles with opponent inference use `step` (infer/step.ts):
 * a bare `apply` carries `state.inference` through unchanged, so it goes stale.
 */
export function apply(state: BattleState, ev: BattleEvent): ApplyResult {
  const warnings: StateIssue[] = [];
  const warn = (code: string, message: string) => warnings.push({code, message});
  const done = (next: BattleState): ApplyResult => ({ok: true, state: {...next, prev: state}, warnings});

  switch (ev.type) {
    case 'OpponentTeamSeen': {
      if (state.sides.opp.team.some(m => m.brought)) return err('TeamAlreadyPlaying', 'opponent team cannot change once Pokémon have been brought');
      const team = ev.species.map(s => {
        const c = canonicalName('species', s);
        if (!c) warn('UnknownEntity', `species "${s}" is not in Champions data`);
        return newMon(c ?? s);
      });
      return done(patchSide(state, 'opp', {team, actives: [null, null]}));
    }

    case 'OpponentSheetSeen': {
      let next = state;
      if (next.sides.opp.team.length === 0) {
        next = patchSide(next, 'opp', {team: ev.sheets.map(s => newMon(canonicalName('species', s.species) ?? s.species))});
      }
      for (const sh of ev.sheets) {
        const idx = findMon(next, 'opp', sh.species);
        if (idx < 0) return err('SheetSpeciesMismatch', `${sh.species} is not on the opponent's team`);
        next = patchMon(next, 'opp', idx, {sheet: sh});
      }
      return done(next);
    }

    case 'BroughtRevealed': {
      let next = state;
      for (const sp of ev.species) {
        const idx = findMon(next, ev.side, sp);
        if (idx < 0) return err('UnknownMon', `${sp} is not on ${ev.side}'s team`);
        const r = ensureBrought(next, ev.side, idx);
        if (isIssue(r)) return err(r.code, r.message);
        next = r;
      }
      return done(next);
    }

    case 'SwitchedIn': {
      const a = actor(state, ev.side, ev.species, 'brought');
      if (!isCtx(a)) return a;
      let next = a.state;
      const side = next.sides[ev.side];
      if (a.mon.active) return err('AlreadyActive', `${a.mon.species} (${ev.side}) is already on the field`);
      const actives = [...side.actives] as [number | null, number | null];
      let slot = ev.slot;
      if (ev.replaces) {
        const out = findMon(next, ev.side, ev.replaces);
        if (out < 0 || !next.sides[ev.side].team[out].active) return err('ReplacesNotActive', `${ev.replaces} (${ev.side}) is not on the field`);
        const outSlot = next.sides[ev.side].team[out].slot!;
        if (slot !== undefined && slot !== outSlot) return err('SlotMismatch', `${ev.replaces} is in slot ${outSlot}, not ${slot}`);
        slot = outSlot;
        const outMon = next.sides[ev.side].team[out];
        const left = formeAfterSwitchOut(outMon.form ?? outMon.species);
        next = patchMon(next, ev.side, out, {active: false, slot: undefined, boosts: zeroBoosts(), protectStreak: 0, usedProtectThisTurn: false, protectFailed: undefined, turnsActive: 0, lastMove: undefined, lastTarget: undefined, volatiles: afterLeaving(outMon),
          ...(left ? {form: toId(left) === toId(outMon.species) ? undefined : left} : {})});
        actives[slot] = null;
      } else if (slot === undefined) {
        const free = actives.findIndex(x => x === null);
        if (free < 0) return err('NoFreeSlot', `both ${ev.side} slots are full; say which Pokémon ${a.mon.species} replaces`);
        slot = free as 0 | 1;
      } else if (actives[slot] !== null) {
        return err('SlotOccupied', `${ev.side} slot ${slot} is occupied; say which Pokémon it replaces`);
      }
      actives[slot] = a.idx;
      next = patchMon(next, ev.side, a.idx, {active: true, slot, turnsActive: 0, enteredMidTurn: ev.replaces ? true : undefined, boosts: zeroBoosts(), ...withForm(a.mon, ev.species)});
      return done(enterField(syncCastform(patchSide(next, ev.side, {actives})), ev.side, a.idx, warn));
    }

    case 'MoveUsed': {
      const a = actor(state, ev.side, ev.species, 'active');
      if (!isCtx(a)) return a;
      const move = canonicalName('move', ev.move) ?? ev.move;
      if (!canonicalName('move', ev.move)) warn('UnknownEntity', `move "${ev.move}" is not in Champions data`);
      const id = toId(move);
      const moves = [...a.mon.revealed.moves];
      if (!moves.some(m => toId(m) === id)) {
        const known = a.mon.set?.moves ?? a.mon.sheet?.moves;
        if (known && !known.some(m => toId(m) === id)) warn('MoveNotInSet', `${move} is not one of ${a.mon.species}'s listed moves (called or copied move?)`);
        else if (!known && moves.length >= 4) return err('TooManyMoves', `${a.mon.species} (${ev.side}) already showed 4 moves; "${move}" would be a fifth`);
        moves.push(move);
      }
      const isProtect = PROTECT_MOVES.has(id);
      // A two-turn move (M7c C10): the first use charges, the next one (the volatile has ticked once) strikes. `needsCharge` says when the
      // first use fires at once instead.
      let vols = a.mon.volatiles;
      if (CHARGE_MOVES[id] && !ev.failed) {
        const wx = state.field.weather?.name ?? '';
        const cur = vols?.charging;
        if (cur && toId(cur.move) === id && cur.turns === 1) vols = tidy({...vols, charging: undefined});
        else if (!(cur && toId(cur.move) === id) && needsCharge(id, wx, hasMegaSol(ev.side, {...a.mon, ...withForm(a.mon, ev.species)}))) {
          const foe = ev.target === undefined || ev.targetAlly ? -1 : findMon(state, ev.side === 'me' ? 'opp' : 'me', ev.target);
          const slot = foe < 0 ? undefined : state.sides[ev.side === 'me' ? 'opp' : 'me'].team[foe].slot;
          vols = {...vols, charging: {move, turns: 2, ...(slot === undefined ? {} : {target: slot})}};
        }
      }
      const moved = patchMon(state, ev.side, a.idx, {
        ...(vols === a.mon.volatiles ? {} : {volatiles: vols}),
        revealed: {...a.mon.revealed, moves}, lastMove: move, lastTarget: ev.targetAlly ? undefined : foeSlotOf(state, ev.side, ev.target),
        allySwitchStreak: id === 'allyswitch' && ev.failed !== true ? (a.mon.lastMove && toId(a.mon.lastMove) === 'allyswitch' ? (a.mon.allySwitchStreak ?? 0) + 1 : 1) : 0,
        usedProtectThisTurn: isProtect || a.mon.usedProtectThisTurn,
        movedThisTurn: true,
        protectFailed: isProtect && ev.failed === true ? true : a.mon.protectFailed,
        ...withForm(a.mon, ev.species),
        ...formAfterMove(a.mon, ev.species, move),
      });
      let next = moved;
      if (id === 'allyswitch' && ev.failed !== true) {
        const swapped = swapPartner(moved, ev.side, a.idx);
        if (swapped) next = swapped;
        else warn('AllySwitchNoPartner', `${a.mon.species} (${ev.side}) has no partner to switch places with`);
      }
      const after = becameMega(a.mon, next, ev.side, a.idx) ? enterField(next, ev.side, a.idx, warn) : next;
      return done({...after, lastAction: {side: ev.side, idx: a.idx, move}});
    }

    case 'HpChanged': {
      const a = actor(state, ev.side, ev.species, 'brought');
      if (!isCtx(a)) return a;
      if (ev.hpPct <= 0) return done(faint(a.state, ev.side, a.idx));
      // Disguise: the first damaging hit breaks it (the Pokémon then takes a 1/8 chip and is Mimikyu-Busted).
      const la = a.state.lastAction;
      const hit = !ev.from && la && la.side !== ev.side && ev.hpPct < a.mon.hpPct && !a.mon.usedProtectThisTurn
        && ['Physical', 'Special'].includes(MOVE_CATEGORY(la.move) ?? '');
      const bust = hit && isDisguiseIntact(a.mon) ? {form: 'Mimikyu-Busted'} : {};
      return done(patchMon(a.state, ev.side, a.idx, {hpPct: ev.hpPct, ...bust}));
    }

    case 'StatusChanged': {
      const a = actor(state, ev.side, ev.species, 'brought');
      if (!isCtx(a)) return a;
      // The sleep and freeze counters start when the status starts, and end with it.
      const v: Volatiles = {...(a.mon.volatiles ?? {})};
      if (ev.status === 'slp') { if (a.mon.status !== 'slp') v.sleepTurns = 0; } else delete v.sleepTurns;
      if (ev.status === 'frz') { if (a.mon.status !== 'frz') v.freezeTurns = 0; } else delete v.freezeTurns;
      if (ev.status === 'tox') { if (a.mon.status !== 'tox') v.toxicTurns = 0; } else delete v.toxicTurns;
      if (ev.status === 'slp') delete v.yawn;
      return done(patchMon(a.state, ev.side, a.idx, {status: ev.status, volatiles: tidy(v)}));
    }

    case 'VolatileChanged': {
      const a = actor(state, ev.side, ev.species, 'active');
      if (!isCtx(a)) return a;
      const v: Volatiles = {...(a.mon.volatiles ?? {})};
      const off = ev.value === false;
      const num = (dflt: number): number => (typeof ev.value === 'number' ? ev.value : dflt);
      switch (ev.volatile) {
        // Taunt lasts 3 turns, 4 when the target has been active before and already moved this turn (data/moves.ts:18981-18995, no Champions override).
        case 'taunt': { const n = off ? 0 : num(a.mon.movedThisTurn && a.mon.turnsActive > 0 ? 4 : 3); if (n > 0) v.taunt = n; else delete v.taunt; break; }
        case 'throatchop': { const n = off ? 0 : num(2); if (n > 0) v.throatChop = n; else delete v.throatChop; break; }
        case 'imprison': if (off) delete v.imprison; else v.imprison = true; break;
        case 'torment': if (off) delete v.torment; else v.torment = true; break;
        case 'yawn': { const n = off ? 0 : num(2); if (n > 0) v.yawn = n; else delete v.yawn; break; }
        case 'substitute': { const n = off ? 0 : num(25); if (n > 0) v.substitute = n; else delete v.substitute; break; }
        case 'perish': if (off) { delete v.perish; delete v.perishFresh; } else { v.perish = num(3); v.perishFresh = true; } break;
        case 'encore': if (typeof ev.value === 'string') v.encore = {move: canonicalName('move', ev.value) ?? ev.value, turns: 3}; else delete v.encore; break;
        case 'twoturn': if (typeof ev.value === 'string') v.charging = {move: canonicalName('move', ev.value) ?? ev.value, turns: 2, ...(v.charging?.target === undefined ? {} : {target: v.charging.target})}; else delete v.charging; break;
        case 'disable': if (typeof ev.value === 'string') v.disable = {move: canonicalName('move', ev.value) ?? ev.value, turns: 4}; else delete v.disable; break;
        case 'confusion': if (off) delete v.confusion; else v.confusion = 0; break;
        case 'leechseed':
          if (off) { delete v.leechSeed; delete v.leechSeedBy; } else {
            v.leechSeed = true;
            const la = a.state.lastAction;
            if (la && la.side !== ev.side) v.leechSeedBy = la.idx; else delete v.leechSeedBy;
          }
          break;
      }
      return done(patchMon(a.state, ev.side, a.idx, {volatiles: tidy(v)}));
    }

    case 'StatChanged': {
      const a = actor(state, ev.side, ev.species, 'active');
      if (!isCtx(a)) return a;
      const cur = a.mon.boosts[ev.stat];
      const val = Math.max(-6, Math.min(6, cur + ev.delta));
      if (val === cur) warn('StatAtLimit', `${a.mon.species} ${ev.stat} is already at ${cur}`);
      return done(patchMon(state, ev.side, a.idx, {boosts: {...a.mon.boosts, [ev.stat]: val}}));
    }

    case 'ItemRevealed': {
      // A Pokémon that has just fainted can still show its item: Knock Off takes it from one at 0 HP, and the log says so before `faint`.
      const a = actor(state, ev.side, ev.species, 'brought', true);
      if (!isCtx(a)) return a;
      const item = canonicalName('item', ev.item) ?? ev.item;
      if (!canonicalName('item', ev.item)) warn('UnknownEntity', `item "${ev.item}" is not in Champions data`);
      const known = a.mon.set?.item ?? a.mon.sheet?.item;
      if (!ev.swapped && known && toId(known) !== toId(item)) warn('ItemMismatch', `${a.mon.species} is listed with ${known}, not ${item}`);
      let next = patchMon(a.state, ev.side, a.idx, {revealed: {...a.mon.revealed, item, itemConsumed: ev.consumed ?? a.mon.revealed.itemConsumed}, ...(ev.swapped && ev.side === 'me' ? {held: item} : {})});
      if (a.mon.fainted) return done(next);
      // An extending item is shown when the field starts: a field still at its first-turn length becomes 8 turns long (M7b A12).
      const f = next.field;
      // Only the mon that set the field extends it, in the turn it was set; a field with no named setter never extends on a reveal (M7c C4).
      const bySelf = (t: {setBy?: {side: SideId; species: string}} | undefined): boolean => !!t?.setBy && t.setBy.side === ev.side && findMon(next, t.setBy.side, t.setBy.species) === a.idx;
      const long = <T extends {turnsLeft: number; setBy?: {side: SideId; species: string}}>(t: T | undefined, base: number, on: boolean): T | undefined => (on && t && t.turnsLeft === base && bySelf(t) ? {...t, turnsLeft: EXTENDED} : t);
      if (!ev.consumed && a.mon.revealed.item !== item) {
        const side = f.sides[ev.side];
        next = {...next, field: {
          ...f,
          weather: f.weather ? long(f.weather, DURATION.weather, WEATHER_ROCK[f.weather.name] === item) as typeof f.weather : undefined,
          terrain: f.terrain ? long(f.terrain, DURATION.terrain, item === 'Terrain Extender') as typeof f.terrain : undefined,
          sides: {...f.sides, [ev.side]: item === 'Light Clay'
            ? {...side, reflect: long(side.reflect, DURATION.screen, true), lightScreen: long(side.lightScreen, DURATION.screen, true), auroraVeil: long(side.auroraVeil, DURATION.screen, true)}
            : side},
        }};
      }
      return done(next);
    }

    case 'AbilityRevealed': {
      const a = actor(state, ev.side, ev.species, 'brought', true);
      if (!isCtx(a)) return a;
      const ability = canonicalName('ability', ev.ability) ?? ev.ability;
      if (!canonicalName('ability', ev.ability)) warn('UnknownEntity', `ability "${ev.ability}" is not in Champions data`);
      const known = a.mon.set?.ability ?? a.mon.sheet?.ability;
      // A Mega Evolved Pokémon has its Mega forme's ability, whatever the sheet lists for the base forme.
      if (known && toId(known) !== toId(ability) && !isMegaAbility(a.mon.form ?? a.mon.species, ability)) warn('AbilityMismatch', `${a.mon.species} is listed with ${known}, not ${ability}`);
      return done(patchMon(a.state, ev.side, a.idx, {revealed: {...a.mon.revealed, ability}}));
    }

    case 'FieldChanged': {
      const f = state.field;
      let field = f;
      const stamp = ev.by ? {setBy: ev.by} : {};
      if (ev.by && findMon(state, ev.by.side, ev.by.species) < 0) warn('UnknownSetter', `${ev.by.species} is not on ${ev.by.side}'s team; the field is not extended by its item`);
      const setSide = (id: SideId, key: keyof SideFieldState, on: boolean, turns: number) => {
        const cur = field.sides[id];
        const next: SideFieldState = {...cur};
        if (on) next[key] = {turnsLeft: turns, ...stamp}; else delete next[key];
        field = {...field, sides: {...field.sides, [id]: next}};
      };
      // Light Clay on a mon of the side that sets a screen lengthens it to 8 turns.
      const screenTurns = (): number => (ev.side && holds(state, 'Light Clay', [ev.side], ev.by) ? EXTENDED : DURATION.screen);
      switch (ev.kind) {
        case 'weather': {
          const w = normalizeWeather(String(ev.value));
          // Without a named setter only the acting side's active holders count; with neither, nothing extends (M7c C4).
          const long = !!w && !!WEATHER_ROCK[w] && holds(state, WEATHER_ROCK[w], ev.side ? [ev.side] : [], ev.by);
          field = {...field, weather: w ? {name: w, turnsLeft: long ? EXTENDED : DURATION.weather, ...stamp} : undefined};
          break;
        }
        case 'terrain': {
          const t = normalizeTerrain(String(ev.value));
          const long = !!t && holds(state, 'Terrain Extender', ev.side ? [ev.side] : [], ev.by);
          field = {...field, terrain: t ? {name: t, turnsLeft: long ? EXTENDED : DURATION.terrain, ...stamp} : undefined};
          break;
        }
        // A room used while it is up ends it (Trick Room, Magic Room, Wonder Room); Gravity used while up fails (M7c C4).
        case 'trickroom':
          field = {...field, trickRoom: ev.value === true && !f.trickRoom ? {turnsLeft: DURATION.trickRoom} : undefined};
          break;
        case 'tailwind':
          setSide(ev.side!, 'tailwind', ev.value === true, DURATION.tailwind);
          break;
        case 'reflect':
          setSide(ev.side!, 'reflect', ev.value === true, screenTurns());
          break;
        case 'lightscreen':
          setSide(ev.side!, 'lightScreen', ev.value === true, screenTurns());
          break;
        case 'auroraveil':
          setSide(ev.side!, 'auroraVeil', ev.value === true, screenTurns());
          break;
        case 'stealthrock': case 'spikes': case 'toxicspikes': case 'stickyweb': {
          // The reducer stores what it is told; the producer emits every set, layer, clear, absorb and sweep (M7c C8).
          const cur = {...field.sides[ev.side!].hazards};
          if (ev.kind === 'stealthrock') { if (ev.value === true) cur.stealthRock = true; else delete cur.stealthRock; }
          else if (ev.kind === 'stickyweb') { if (ev.value === true) cur.stickyWeb = true; else delete cur.stickyWeb; }
          else {
            const key = ev.kind === 'spikes' ? 'spikes' : 'toxicSpikes';
            const n = Math.max(0, Math.min(ev.kind === 'spikes' ? 3 : 2, Math.floor(Number(ev.value) || 0)));
            if (n) (cur as Record<string, number>)[key] = n; else delete cur[key];
          }
          const next: SideFieldState = {...field.sides[ev.side!]};
          if (Object.keys(cur).length) next.hazards = cur; else delete next.hazards;
          field = {...field, sides: {...field.sides, [ev.side!]: next}};
          break;
        }
        case 'gravity':
          if (ev.value === true && f.gravity) warn('FieldAlreadyUp', 'Gravity is already up; the move fails and the timer is unchanged');
          else field = {...field, gravity: ev.value === true ? {turnsLeft: DURATION.gravity} : undefined};
          break;
        case 'magicroom':
          field = {...field, magicRoom: ev.value === true && !f.magicRoom ? {turnsLeft: DURATION.room} : undefined};
          break;
        case 'wonderroom':
          field = {...field, wonderRoom: ev.value === true && !f.wonderRoom ? {turnsLeft: DURATION.room} : undefined};
          break;
      }
      return done(syncCastform({...state, field}));
    }

    case 'FormeChanged': {
      const a = actor(state, ev.side, ev.species, 'brought');
      if (!isCtx(a)) return a;
      const formed = syncCastform(patchMon(a.state, ev.side, a.idx, withForm(a.mon, ev.forme)));
      return done(becameMega(a.mon, formed, ev.side, a.idx) ? enterField(formed, ev.side, a.idx, warn) : formed);
    }

    case 'Fainted': {
      const idx = findMon(state, ev.side, ev.species);
      if (idx < 0) return err('UnknownMon', `${ev.species} is not on ${ev.side}'s team`);
      if (state.sides[ev.side].team[idx].fainted) return done(state); // already faint via HP 0: idempotent
      const r = ensureBrought(state, ev.side, idx);
      if (isIssue(r)) return err(r.code, r.message);
      return done(faint(r, ev.side, idx));
    }

    case 'Revived': {
      const idx = findMon(state, ev.side, ev.species);
      if (idx < 0) return err('UnknownMon', `${ev.species} is not on ${ev.side}'s team`);
      const mon = state.sides[ev.side].team[idx];
      if (!mon.fainted) return err('NotFainted', `${mon.species} (${ev.side}) has not fainted`);
      if (!(ev.hpPct > 0)) return err('BadHp', `${mon.species} (${ev.side}) cannot be revived with no HP`);
      // It keeps its Mega or other permanent forme, its item state and its place among those brought. A forme that ends when it leaves
      // the field ends; Zero to Hero needs a switch-out, which a faint is not.
      const forme = mon.form ?? mon.species;
      const left = toId(forme).startsWith('palafin') ? undefined : formeAfterSwitchOut(forme);
      const next = patchMon(state, ev.side, idx, {
        fainted: false, hpPct: ev.hpPct, turnsActive: 0, enteredMidTurn: undefined, movedThisTurn: undefined, lastMove: undefined, lastTarget: undefined, allySwitchStreak: 0,
        ...(left ? {form: toId(left) === toId(mon.species) ? undefined : left} : {}),
      });
      return done(patchSide(next, ev.side, {revived: (next.sides[ev.side].revived ?? 0) + 1}));
    }

    case 'TurnEnded': {
      const f = state.field;
      const sideTick = (s: SideFieldState): SideFieldState => ({
        hazards: s.hazards,
        tailwind: decrement(s.tailwind), reflect: decrement(s.reflect), lightScreen: decrement(s.lightScreen), auroraVeil: decrement(s.auroraVeil),
      });
      const clean = (s: SideFieldState) => Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as SideFieldState;
      const field = {
        weather: f.weather ? (f.weather.turnsLeft > 1 ? {...f.weather, turnsLeft: f.weather.turnsLeft - 1} : undefined) : undefined,
        terrain: f.terrain ? (f.terrain.turnsLeft > 1 ? {...f.terrain, turnsLeft: f.terrain.turnsLeft - 1} : undefined) : undefined,
        trickRoom: decrement(f.trickRoom),
        gravity: decrement(f.gravity), magicRoom: decrement(f.magicRoom), wonderRoom: decrement(f.wonderRoom),
        sides: {me: clean(sideTick(f.sides.me)), opp: clean(sideTick(f.sides.opp))},
      };
      // A Protect-family move also fails when its user acts last in the turn: nothing is left to protect from.
      const last = state.lastAction;
      const tick = (s: SideState, side: SideId): SideState => ({
        ...s,
        team: s.team.map((m, i) => ({
          ...m,
          turnsActive: m.active && !m.enteredMidTurn ? m.turnsActive + 1 : m.turnsActive,
          enteredMidTurn: undefined,
          protectStreak: m.usedProtectThisTurn && !m.protectFailed && !(last?.side === side && last.idx === i) ? m.protectStreak + 1 : 0,
          usedProtectThisTurn: false,
          movedThisTurn: undefined,
          protectFailed: undefined,
          ...(m.active && !m.fainted && m.volatiles ? {volatiles: tickVolatiles(m)} : {}),
          ...(m.active && !m.fainted && formeFamily(m.species)?.preview === 'Morpeko' ? hungerForm(m) : {}),
        })),
      });
      return done(syncCastform({...state, turn: state.turn + 1, field, lastAction: undefined, sides: {me: tick(state.sides.me, 'me'), opp: tick(state.sides.opp, 'opp')}}));
    }
  }
}

const isMegaAbility = (forme: string, ability: string): boolean => {
  const own = megaAbility(forme);
  return own !== undefined && toId(own) === toId(ability);
};

/** Ally Switch: the user and its partner trade positions. Undefined when there is no partner on the field. */
function swapPartner(state: BattleState, side: SideId, idx: number): BattleState | undefined {
  const s = state.sides[side];
  const slot = s.team[idx].slot;
  if (slot !== 0 && slot !== 1) return undefined;
  const other = (1 - slot) as 0 | 1;
  const partner = s.actives[other];
  if (partner === null || s.team[partner].fainted) return undefined;
  const actives: [number | null, number | null] = [s.actives[1], s.actives[0]];
  return patchSide(patchMon(patchMon(state, side, idx, {slot: other}), side, partner, {slot}), side, {actives});
}

/** End-of-turn counters of a mon on the field. */
function tickVolatiles(m: MonState): Volatiles | undefined {
  const v = m.volatiles!;
  return tidy({
    taunt: tickTurns(v.taunt), throatChop: tickTurns(v.throatChop), imprison: v.imprison, torment: v.torment, yawn: tickTurns(v.yawn), encore: tickMove(v.encore), disable: tickMove(v.disable), charging: tickMove(v.charging),
    confusion: v.confusion === undefined ? undefined : v.confusion + 1,
    substitute: v.substitute, leechSeed: v.leechSeed, leechSeedBy: v.leechSeedBy,
    // A count that was reported this turn is already the count after this turn's end.
    perish: v.perish === undefined ? undefined : v.perishFresh ? v.perish : Math.max(0, v.perish - 1),
    sleepTurns: v.sleepTurns === undefined ? undefined : v.sleepTurns + (m.status === 'slp' ? 1 : 0),
    freezeTurns: v.freezeTurns === undefined ? undefined : v.freezeTurns + (m.status === 'frz' ? 1 : 0),
    toxicTurns: v.toxicTurns === undefined ? undefined : v.toxicTurns + (m.status === 'tox' ? 1 : 0),
  });
}

function faint(state: BattleState, side: SideId, idx: number): BattleState {
  const s = state.sides[side];
  const actives = s.actives.map(a => (a === idx ? null : a)) as [number | null, number | null];
  const next = patchMon(state, side, idx, {fainted: true, hpPct: 0, active: false, slot: undefined, status: null, boosts: zeroBoosts(), protectStreak: 0, usedProtectThisTurn: false, protectFailed: undefined, volatiles: undefined});
  return patchSide(next, side, {actives});
}

/** Apply events in order. Stops at the first error and reports it with the index. */
export function applyAll(state: BattleState, events: BattleEvent[]): {state: BattleState; warnings: StateIssue[]; error?: StateIssue & {index: number}} {
  let cur = state;
  const warnings: StateIssue[] = [];
  for (let i = 0; i < events.length; i++) {
    const r = apply(cur, events[i]);
    if (!r.ok) return {state: cur, warnings, error: {...r.error, index: i}};
    cur = r.state;
    warnings.push(...r.warnings);
  }
  return {state: cur, warnings};
}

/** Step back one applied event. */
export function undo(state: BattleState): ApplyResult {
  if (!state.prev) return err('NothingToUndo', 'no earlier state to go back to');
  return {ok: true, state: state.prev, warnings: []};
}

/** The slot of the foe that a move aimed at (`target` is a species), or undefined for no single foe (M7c C12d). */
function foeSlotOf(state: BattleState, side: 'me' | 'opp', target: string | undefined): 0 | 1 | undefined {
  if (target === undefined) return undefined;
  const foe = findMon(state, side === 'me' ? 'opp' : 'me', target);
  const slot = foe < 0 ? undefined : state.sides[side === 'me' ? 'opp' : 'me'].team[foe].slot;
  return slot === 0 || slot === 1 ? slot : undefined;
}
