import {Generations} from '@smogon/calc';
import {calcDamage} from '../../../src/calc/damage';
import type {CalcMon, FieldState} from '../../../src/calc/types';
import type {Kind} from './types';

/**
 * Calc probe (M7b D1): does @smogon/calc, through the repo's own `calcDamage`, give a different result when the entity
 * is on the attacker or the defender? A `calc` entry with weight > 0 must pass. The matrix is wide on purpose:
 * three attackers, three defenders, 24 moves, ten fields, and a few states (status, low HP). It stops at the first
 * difference, so only an entity the calc ignores pays the full cost.
 */
const gen = Generations.get(0 as any);
const ATTACKERS = ['Garchomp', 'Gardevoir', 'Kingambit'];
const DEFENDERS = ['Rillaboom', 'Incineroar', 'Gholdengo'];
const MOVES = [
  'Earthquake', 'Rock Slide', 'Close Combat', 'Moonblast', 'Flamethrower', 'Surf', 'Thunderbolt', 'Ice Beam', 'Dragon Claw',
  'Knock Off', 'Sucker Punch', 'Iron Head', 'Brave Bird', 'Shadow Ball', 'Psychic', 'Energy Ball', 'Bug Buzz', 'Poison Jab',
  'Hyper Voice', 'Fire Punch', 'Bite', 'Heat Wave', 'Muddy Water', 'Flare Blitz',
  'Aura Sphere', 'Dragon Pulse', 'Bullet Seed', 'Icicle Spear', 'Low Kick', 'Heavy Slam', 'Gyro Ball',
];
const FIELDS: (FieldState | undefined)[] = [
  undefined,
  {weather: 'sun'}, {weather: 'rain'}, {weather: 'sand'}, {weather: 'snow'},
  {terrain: 'electric'}, {terrain: 'grassy'}, {terrain: 'psychic'}, {terrain: 'misty'},
  {sides: {opp: {reflect: true, lightScreen: true}}},
];
const STATES: Partial<CalcMon>[] = [{}, {status: 'brn'}, {status: 'psn'}, {hpPct: 30}];
/** State of the mon that does NOT carry the entity (Unaware ignores its stages). */
const OTHER_STATES: Partial<CalcMon>[] = [{}, {boosts: {atk: 2, spa: 2, def: 2, spd: 2}}];
const NEUTRAL_ABILITY = 'Run Away';

const displayName = (kind: Kind, id: string): string => {
  const hit = kind === 'ability' ? gen.abilities.get(id as any) : kind === 'item' ? gen.items.get(id as any) : gen.moves.get(id as any);
  return (hit as {name?: string} | undefined)?.name ?? id;
};

const run = (a: CalcMon, move: string, d: CalcMon, field: FieldState | undefined): {rolls: string; desc: string} | undefined => {
  try {
    const r = calcDamage(a, move, d, field, {attackerSide: 'me', targets: 2});
    return {rolls: r.rolls.join(','), desc: r.desc};
  } catch {
    return undefined;
  }
};

/** True when the calc output depends on the entity somewhere in the matrix. */
export function probeChanges(kind: Kind, id: string): boolean {
  const name = displayName(kind, id);
  if (kind === 'move') {
    return DEFENDERS.some(d => ATTACKERS.some(a => {
      const r = run({species: a}, name, {species: d}, undefined);
      return !!r && r.rolls !== '0';
    }));
  }
  const mk = (species: string, on: boolean, extra: Partial<CalcMon>): CalcMon => ({
    species,
    ...(kind === 'ability' ? {ability: on ? name : NEUTRAL_ABILITY} : on ? {item: name} : {}),
    ...(kind === 'item' ? {ability: NEUTRAL_ABILITY} : {}),
    ...extra,
  });
  {
    for (const other of OTHER_STATES) {
    for (const state of STATES) {
      for (const field of FIELDS) {
        for (const a of ATTACKERS) {
          for (const d of DEFENDERS) {
            for (const m of MOVES) {
              for (const onAttacker of [true, false]) {
              const att = (on: boolean) => mk(a, onAttacker && on, onAttacker ? state : other);
              const def = (on: boolean) => mk(d, !onAttacker && on, onAttacker ? other : state);
              const base = run(att(false), m, def(false), field);
              const test = run(att(true), m, def(true), field);
              if (!base || !test) continue;
              if (base.rolls !== test.rolls || test.desc.toLowerCase().includes(name.toLowerCase())) return true;
              }
            }
          }
        }
      }
    }
    }
  }
  return false;
}
