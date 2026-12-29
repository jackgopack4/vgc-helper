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
  });
  return {weather: f.weather?.name ?? null, terrain: f.terrain?.name ?? null, trickRoom: !!f.trickRoom, sides: {me: side('me'), opp: side('opp')}};
}

/** A Mega forme name ('Charizard-Mega-Y', 'Kangaskhan-Mega'). */
export const isMegaForme = (f: string | undefined): f is string => !!f && /-Mega(-[XYZ])?$/.test(f);

/** The forme the Pokémon is in now: `form` when it differs from the team name, else `species`. */
export const currentForme = (mon: MonState): string => mon.form ?? mon.species;

/** Has any Pokémon on `side` Mega Evolved? Only one Mega Evolution is allowed per battle. */
export function megaUsed(state: BattleState, side: SideId): boolean {
  return state.sides[side].team.some(m => isMegaForme(currentForme(m)));
}

/**
 * The ability my Pokémon has right now. A paste lists the Mega's ability for a Mega set, but until the Mega
 * Evolution the Pokémon has its base forme's first ability (Kangaskhan: Early Bird, then Parental Bond).
 */
function currentAbility(mon: MonState, set: NonNullable<MonState['set']>): string | undefined {
  if (!isMegaForme(set.species) || isMegaForme(currentForme(mon))) return set.ability;
  const base = lookupSpecies(currentForme(mon)) as {abilities?: Record<string, string>} | undefined;
  return base?.abilities?.[0] ?? set.ability;
}

/** Calc input for one of my own Pokémon: the full set plus live HP, status and stages. */
export function toMyCalcMon(mon: MonState): CalcMon {
  const set = mon.set;
  if (!set) throw new Error(`${mon.species} has no set; only my own team has one`);
  return {
    species: mon.form ?? set.species, level: set.level, nature: set.nature,
    item: mon.revealed.itemConsumed ? undefined : set.item, ability: currentAbility(mon, set), statPoints: set.statPoints,
    hpPct: mon.hpPct, status: mon.status, boosts: mon.boosts, itemConsumed: mon.revealed.itemConsumed, teraType: set.teraType,
  };
}
