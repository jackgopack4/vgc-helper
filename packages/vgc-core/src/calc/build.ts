import {Field, Move, Pokemon, Side} from '@smogon/calc';
import {gen, lookupAbility, lookupItem, lookupMove, lookupSpecies} from '../dex';
import {FORMAT} from '../format';
import {CalcInputError, type CalcMon, type DamageOptions, type FieldState, type SideEffects} from './types';
import type {SideId} from '../types';

const WEATHER: Record<string, string> = {
  sun: 'Sun', sunny: 'Sun', 'harsh sunlight': 'Sun', 'harsh sunshine': 'Harsh Sunshine',
  rain: 'Rain', 'heavy rain': 'Heavy Rain',
  sand: 'Sand', sandstorm: 'Sand',
  snow: 'Snow', hail: 'Hail', 'strong winds': 'Strong Winds',
};
const TERRAIN: Record<string, string> = {
  electric: 'Electric', grassy: 'Grassy', misty: 'Misty', psychic: 'Psychic',
  'electric terrain': 'Electric', 'grassy terrain': 'Grassy', 'misty terrain': 'Misty', 'psychic terrain': 'Psychic',
};

export function normalizeWeather(w: string | null | undefined): string | undefined {
  if (!w) return undefined;
  const k = w.trim().toLowerCase();
  if (k === 'none' || k === 'clear') return undefined;
  return WEATHER[k] ?? w;
}
export function normalizeTerrain(t: string | null | undefined): string | undefined {
  if (!t) return undefined;
  const k = t.trim().toLowerCase();
  if (k === 'none' || k === 'clear') return undefined;
  return TERRAIN[k] ?? t;
}

export function makePokemon(mon: CalcMon): Pokemon {
  const sp = lookupSpecies(mon.species);
  if (!sp) throw new CalcInputError(`unknown species: ${mon.species}`);
  if (mon.item && !lookupItem(mon.item)) throw new CalcInputError(`unknown item: ${mon.item}`);
  if (mon.ability && !lookupAbility(mon.ability)) throw new CalcInputError(`unknown ability: ${mon.ability}`);
  const p = new Pokemon(gen, sp.name, {
    level: mon.level ?? FORMAT.level,
    nature: mon.nature ?? 'Hardy',
    item: mon.item,
    ability: mon.ability,
    evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...mon.statPoints},
    boosts: mon.boosts,
    status: mon.status ?? '',
    abilityOn: mon.abilityOn,
    teraType: mon.teraType as any,
    alliesFainted: mon.alliesFainted,
  } as any);
  if (mon.roosted) {
    const t = (p.types as readonly string[]).filter(x => x !== 'Flying');
    // `clone` rebuilds the Pokemon with `extend(true, {}, species, species)`, which merges arrays by index, so a one-type list needs a
    // neutral second type ('???') to replace Flying; a pure Flying type becomes Normal (`sim/pokemon.ts:2166`).
    const types = t.length === 0 ? ['Normal'] : t.length === 1 ? [t[0], '???'] : t;
    // The calc clones a Pokemon from `species` (pokemon.js `clone`), so the override goes on both.
    (p as unknown as {types: string[]; species: object}).species = {...p.species, types};
    (p as unknown as {types: string[]}).types = types;
  }
  const pct = mon.hpPct ?? 100;
  if (pct < 100) {
    const max = p.maxHP();
    p.originalCurHP = pct <= 0 ? 0 : Math.max(1, Math.min(max, Math.round((max * pct) / 100)));
  }
  return p;
}

/** Last Respects: 50 power plus 50 for each fainted ally. The calc (0.12) keeps it at 50, so the power is set here. */
const LAST_RESPECTS_MAX_ALLIES = 3; // a bring-4 team has at most 3 allies

export function makeMove(name: string, opts: DamageOptions, alliesFainted?: number): Move {
  const data = lookupMove(name) as {id?: string} | undefined;
  if (!data) throw new CalcInputError(`unknown move: ${name}`);
  const overrides: Record<string, unknown> = {};
  if (opts.targets === 1) overrides.target = 'normal';
  if (data.id === 'lastrespects' && alliesFainted) overrides.basePower = 50 + 50 * Math.min(LAST_RESPECTS_MAX_ALLIES, Math.max(0, Math.floor(alliesFainted)));
  return new Move(gen, name, {isCrit: opts.isCrit, hits: opts.hits, overrides: Object.keys(overrides).length ? overrides : undefined} as any);
}

const toSide = (s: SideEffects | undefined) =>
  new Side({
    isReflect: !!s?.reflect,
    isLightScreen: !!s?.lightScreen,
    isAuroraVeil: !!s?.auroraVeil,
    isTailwind: !!s?.tailwind,
    isHelpingHand: !!s?.helpingHand,
    isFriendGuard: !!s?.friendGuard,
  } as any);

export function makeField(f: FieldState | undefined, attackerSide: SideId): Field {
  const defenderSide: SideId = attackerSide === 'me' ? 'opp' : 'me';
  return new Field({
    gameType: 'Doubles',
    weather: normalizeWeather(f?.weather) as any,
    terrain: normalizeTerrain(f?.terrain) as any,
    isFairyAura: !!f?.fairyAura,
    isDarkAura: !!f?.darkAura,
    isGravity: !!f?.gravity,
    isMagicRoom: !!f?.magicRoom,
    isWonderRoom: !!f?.wonderRoom,
    attackerSide: toSide(f?.sides?.[attackerSide]),
    defenderSide: toSide(f?.sides?.[defenderSide]),
  });
}
