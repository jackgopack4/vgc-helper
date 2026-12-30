import {makePokemon} from './build';
import type {CalcMon} from './types';

const stage = (stat: number, b: number): number => Math.floor(b >= 0 ? stat * (2 + b) / 2 : stat * 2 / (2 - b));

/**
 * Damage a confused mon deals to itself: 40 power, typeless, physical, no crit, no STAB, the 16 rolls from 85 to 100
 * (Showdown `getConfusionDamage`). It uses the mon's own Attack and Defense with their stages; burn does not change it.
 * Returns the rolls as a share of max HP, ascending.
 */
export function confusionRolls(mon: CalcMon): number[] {
  const p = makePokemon(mon);
  const raw = p.rawStats;
  const atk = stage(raw.atk, mon.boosts?.atk ?? 0);
  const def = Math.max(1, stage(raw.def, mon.boosts?.def ?? 0));
  const base = Math.floor(Math.floor(Math.floor(Math.floor(2 * p.level / 5 + 2) * 40 * atk) / def) / 50) + 2;
  const maxHp = p.maxHP();
  const out: number[] = [];
  for (let r = 85; r <= 100; r++) out.push(Math.max(1, Math.floor(base * r / 100)) / maxHp * 100);
  return out;
}
