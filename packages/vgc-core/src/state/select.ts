import {lookupSpecies} from '../dex';
import type {SideId} from '../types';
import type {CalcMon, FieldState} from '../calc/types';
import type {BattleState, MonState} from './types';

export function activeMons(state: BattleState, side: SideId): MonState[] {
  const s = state.sides[side];
  return s.actives.filter((i): i is number => i !== null).map(i => s.team[i]);
}

export function broughtMons(state: BattleState, side: SideId): MonState[] {
  return state.sides[side].team.filter(m => m.brought);
}

/** Opponent species that could still be among the four brought (not yet seen, or seen and alive). */
export function remainingMons(state: BattleState, side: SideId): MonState[] {
  return state.sides[side].team.filter(m => !m.fainted);
}

/** Field and side effects in the shape the calc adapter takes. */
export function toFieldState(state: BattleState): FieldState {
  const f = state.field;
  const side = (id: SideId) => ({
    reflect: !!f.sides[id].reflect, lightScreen: !!f.sides[id].lightScreen, auroraVeil: !!f.sides[id].auroraVeil, tailwind: !!f.sides[id].tailwind,
    hazards: f.sides[id].hazards,
  });
  return {
    weather: f.weather?.name ?? null, terrain: f.terrain?.name ?? null, trickRoom: !!f.trickRoom,
    gravity: !!f.gravity, magicRoom: !!f.magicRoom, wonderRoom: !!f.wonderRoom, sides: {me: side('me'), opp: side('opp')},
  };
}

/** A Mega forme name ('Charizard-Mega-Y', 'Kangaskhan-Mega'). */
export const isMegaForme = (f: string | undefined): f is string => !!f && /-Mega(-[XYZ])?$/.test(f);

/** The one ability of a Mega forme. Undefined for any other forme. */
export function megaAbility(forme: string | undefined): string | undefined {
  if (!isMegaForme(forme)) return undefined;
  return (lookupSpecies(forme) as {abilities?: Record<string, string>} | undefined)?.abilities?.[0];
}

/** The forme the Pokémon is in now: `form` when it differs from the team name, else `species`. */
export const currentForme = (mon: MonState): string => mon.form ?? mon.species;

/** Has any Pokémon on `side` Mega Evolved? Only one Mega Evolution is allowed per battle. */
export function megaUsed(state: BattleState, side: SideId): boolean {
  return state.sides[side].team.some(m => isMegaForme(currentForme(m)));
}

/**
 * The ability my Pokémon has in `forme`. A paste lists the Mega's ability for a Mega set, but before the Mega
 * Evolution the Pokémon has its base forme's first ability (Kangaskhan: Early Bird, then Parental Bond).
 * A set that lists the base species and holds a stone gets the Mega forme's own ability when it Mega Evolves.
 */
function abilityIn(set: NonNullable<MonState['set']>, forme: string): string | undefined {
  const first = (lookupSpecies(forme) as {abilities?: Record<string, string>} | undefined)?.abilities?.[0];
  if (isMegaForme(forme)) return isMegaForme(set.species) ? set.ability : first ?? set.ability;
  return isMegaForme(set.species) ? first ?? set.ability : set.ability;
}

/** Faints on `side` so far, revived ones included. The calc reads it for Supreme Overlord, and Last Respects uses it for power. */
export function faintedCount(state: BattleState, side: SideId): number {
  return state.sides[side].team.filter(m => m.fainted).length + (state.sides[side].revived ?? 0);
}

export interface MyCalcCtx {
  /** Fainted allies of this Pokémon (`faintedCount(state, 'me')`). */
  alliesFainted?: number;
  /** Calculate in this forme instead of the current one (a Mega Evolution this turn). */
  myForm?: string;
}

/** The item my mon holds now: the set's item, or what a swap left it (M7c C6). Undefined when none or used up. */
export function heldItem(mon: MonState): string | undefined {
  if (mon.revealed.itemConsumed) return undefined;
  return mon.held !== undefined ? mon.held ?? undefined : mon.set?.item;
}

/** Calc input for one of my own Pokémon: the full set plus live HP, status and stages. */
export function toMyCalcMon(mon: MonState, ctx: MyCalcCtx = {}): CalcMon {
  const set = mon.set;
  if (!set) throw new Error(`${mon.species} has no set; only my own team has one`);
  return {
    species: ctx.myForm ?? mon.form ?? set.species, level: set.level, nature: set.nature,
    item: heldItem(mon), ability: abilityIn(set, ctx.myForm ?? currentForme(mon)), statPoints: set.statPoints,
    alliesFainted: ctx.alliesFainted,
    hpPct: mon.hpPct, status: mon.status, boosts: mon.boosts, itemConsumed: mon.revealed.itemConsumed, teraType: set.teraType,
  };
}
