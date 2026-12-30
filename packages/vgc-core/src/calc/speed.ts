import {lookupMove} from '../dex';
import {makePokemon} from './build';
import {normalizeTerrain, normalizeWeather} from './build';
import type {CalcMon, FieldState} from './types';
import type {SideId} from '../types';
import {toId} from '../format';

const STAGE = [2 / 8, 2 / 7, 2 / 6, 2 / 5, 2 / 4, 2 / 3, 1, 3 / 2, 4 / 2, 5 / 2, 6 / 2, 7 / 2, 8 / 2];
const stageMult = (n: number) => STAGE[Math.max(-6, Math.min(6, n)) + 6];

const HALF_SPEED_ITEMS = ['ironball', 'machobrace', 'poweranklet', 'powerband', 'powerbelt', 'powerbracer', 'powerlens', 'powerweight'];

/** Final in-battle Speed stat. Ties are decided by the caller (see compareSpeed). */
export function effectiveSpeed(mon: CalcMon, field: FieldState | undefined, side: SideId): number {
  const raw = makePokemon({...mon, boosts: undefined}).rawStats.spe;
  const s = Math.floor(raw * stageMult(mon.boosts?.spe ?? 0));
  const ability = toId(mon.ability ?? '');
  // Magic Room turns every item off, a Choice Scarf included (M7c C4).
  const item = field?.magicRoom ? '' : toId(mon.item ?? '');
  const weather = normalizeWeather(field?.weather);
  const terrain = normalizeTerrain(field?.terrain);
  let mult = 1;
  if (item === 'choicescarf') mult *= 1.5;
  if (HALF_SPEED_ITEMS.includes(item)) mult *= 0.5;
  if (field?.sides?.[side]?.tailwind) mult *= 2;
  if (
    (ability === 'swiftswim' && weather === 'Rain') ||
    (ability === 'chlorophyll' && weather === 'Sun') ||
    (ability === 'sandrush' && weather === 'Sand') ||
    (ability === 'slushrush' && (weather === 'Snow' || weather === 'Hail')) ||
    (ability === 'surgesurfer' && terrain === 'Electric') ||
    (ability === 'unburden' && mon.itemConsumed)
  ) mult *= 2;
  if (ability === 'quickfeet' && mon.status) mult *= 1.5;
  else if (mon.status === 'par') mult *= 0.5;
  return Math.floor(s * mult);
}

/**
 * Priorities the calc's gen 0 move data leaves out (it only lists some). Used when the calc
 * reports no priority for the move. Source: Showdown move data.
 */
const PRIORITY_TABLE: Record<string, number> = {
  helpinghand: 5, detect: 4, protect: 4, spikyshield: 4, banefulbunker: 4, kingsshield: 4, silktrap: 4, obstruct: 4, burningbulwark: 4,
  endure: 4, quickguard: 3, wideguard: 3, craftyshield: 3, upperhand: 3, fakeout: 3, followme: 2, ragepowder: 2, spotlight: 3,
  extremespeed: 2, feint: 2, firstimpression: 2, allyswitch: 2, suckerpunch: 1, aquajet: 1, iceshard: 1, machpunch: 1,
  bulletpunch: 1, shadowsneak: 1, vacuumwave: 1, accelerock: 1, jetpunch: 1, watershuriken: 1, thunderclap: 1, quickattack: 1,
  focuspunch: -3, beakblast: -3, shelltrap: -3, avalanche: -4, revenge: -4, counter: -5, mirrorcoat: -5,
  roar: -6, whirlwind: -6, dragontail: -6, circlethrow: -6, trickroom: -7,
};

/** Move priority including ability adjustments that matter in doubles. */
export function movePriority(mon: CalcMon, moveName: string, field: FieldState | undefined): number {
  const m = lookupMove(moveName) as {priority?: number; category?: string; basePower?: number; type?: string; name: string} | undefined;
  if (!m) return 0;
  let p = m.priority || PRIORITY_TABLE[toId(m.name)] || 0;
  const ability = toId(mon.ability ?? '');
  const isStatus = m.category === 'Status' || (!m.category && !m.basePower);
  if (ability === 'prankster' && isStatus) p += 1;
  if (ability === 'galewings' && m.type === 'Flying' && (mon.hpPct ?? 100) >= 100) p += 1;
  if (m.name === 'Grassy Glide' && normalizeTerrain(field?.terrain) === 'Grassy') p += 1;
  return p;
}

export interface Mover {
  priority: number;
  speed: number;
}

/** 'a' or 'b' moves first, or 'tie' when priority and speed are equal (random order, 50/50). */
export function compareOrder(a: Mover, b: Mover, trickRoom: boolean): 'a' | 'b' | 'tie' {
  if (a.priority !== b.priority) return a.priority > b.priority ? 'a' : 'b';
  if (a.speed === b.speed) return 'tie';
  const aFaster = a.speed > b.speed;
  return aFaster !== trickRoom ? 'a' : 'b';
}

/**
 * All possible resolution orders for a set of actions. Distinct orders only differ inside
 * groups of exact ties, so a tie of 2 gives 2 orders, a tie of 3 gives 6.
 */
export function possibleOrders<T extends {id: string} & Mover>(actions: T[], trickRoom: boolean): string[][] {
  const sorted = [...actions].sort((x, y) => {
    const c = compareOrder(x, y, trickRoom);
    return c === 'a' ? -1 : c === 'b' ? 1 : 0;
  });
  const groups: T[][] = [];
  for (const act of sorted) {
    const last = groups[groups.length - 1];
    if (last && compareOrder(last[0], act, trickRoom) === 'tie') last.push(act);
    else groups.push([act]);
  }
  const perms = <X,>(xs: X[]): X[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map(r => [x, ...r])));
  return groups
    .map(g => perms(g.map(x => x.id)))
    .reduce<string[][]>((acc, g) => acc.flatMap(pre => g.map(p => [...pre, ...p])), [[]]);
}
