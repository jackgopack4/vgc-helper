import {calculate} from '@smogon/calc';
import {gen} from '../dex';
import {makeField, makeMove, makePokemon} from './build';
import type {CalcMon, DamageOptions, DamageResult, FieldState} from './types';
import {toId} from '../format';

export interface CalcStats {calls: number; hits: number; computed: number}
const stats: CalcStats = {calls: 0, hits: 0, computed: 0};
const cache = new Map<string, DamageResult>();
const MAX_CACHE = 20000;

export function calcStats(): Readonly<CalcStats> { return {...stats}; }
export function resetCalcStats(): void { stats.calls = stats.hits = stats.computed = 0; }
export function clearCalcCache(): void { cache.clear(); }

const monKey = (m: CalcMon) =>
  [toId(m.species), m.level ?? '', toId(m.item ?? ''), toId(m.ability ?? ''), m.nature ?? '',
    m.statPoints ? JSON.stringify(m.statPoints) : '', m.hpPct ?? 100, m.status ?? '',
    m.boosts ? JSON.stringify(m.boosts) : '', m.abilityOn ? 1 : 0, m.teraType ?? '', m.alliesFainted ?? '', m.roosted ? 'R' : ''].join('|');

const sideKey = (s: FieldState['sides'], id: 'me' | 'opp') => {
  const e = s?.[id];
  return e ? [e.reflect, e.lightScreen, e.auroraVeil, e.tailwind, e.helpingHand, e.friendGuard].map(x => (x ? 1 : 0)).join('') : '000000';
};
export const fieldKey = (f: FieldState | undefined) =>
  [f?.weather ?? '', f?.terrain ?? '', f?.fairyAura ? 1 : 0, f?.darkAura ? 1 : 0, f?.gravity ? 1 : 0, f?.magicRoom ? 1 : 0, f?.wonderRoom ? 1 : 0, sideKey(f?.sides, 'me'), sideKey(f?.sides, 'opp')].join('/');

/**
 * Damage of one move from `attacker` to `defender`. Memoized on
 * (attackerKey, move, defenderKey, fieldKey, options). Throws CalcInputError on names missing from gen 0.
 */
export function calcDamage(attacker: CalcMon, move: string, defender: CalcMon, field: FieldState | undefined, opts: DamageOptions): DamageResult {
  stats.calls++;
  const key = [monKey(attacker), toId(move), monKey(defender), fieldKey(field), opts.attackerSide, opts.targets ?? 2, opts.isCrit ? 1 : 0, opts.hits ?? ''].join('#');
  const hit = cache.get(key);
  if (hit) { stats.hits++; return hit; }

  const a = makePokemon(attacker);
  const d = makePokemon(defender);
  const m = makeMove(move, opts, attacker.alliesFainted);
  const res = calculate(gen, a, d, m, makeField(field, opts.attackerSide));
  stats.computed++;

  const maxHp = d.maxHP();
  const attackerMaxHp = a.maxHP();
  let out: DamageResult;
  if (isZeroDamage(res.damage)) {
    // Status moves and immunities. The calc asserts on zero damage in range()/kochance().
    out = {min: 0, max: 0, rolls: [0], minPct: 0, maxPct: 0, koChance: {n: 0, pct: 0}, desc: `${move} vs. ${defender.species}: 0 damage`, defenderMaxHp: maxHp, attackerMaxHp};
  } else {
    const [min, max] = res.range();
    const ko = res.kochance();
    out = {
      min, max,
      rolls: toRolls(res.damage),
      minPct: round1((min / maxHp) * 100),
      maxPct: round1((max / maxHp) * 100),
      koChance: ko.n > 0 ? {n: ko.n, pct: round1((ko.chance ?? 1) * 100)} : {n: 0, pct: 0},
      desc: res.fullDesc(),
      defenderMaxHp: maxHp,
      attackerMaxHp,
    };
  }
  if (cache.size >= MAX_CACHE) cache.clear();
  cache.set(key, out);
  return out;
}

const isZeroDamage = (d: number | number[] | number[][]): boolean =>
  Array.isArray(d) ? (d as any[]).every(x => isZeroDamage(x)) : d === 0;

/** Flatten the calc's damage (number, 16 rolls, or one 16-roll array per hit) into one roll array. */
export function toRolls(d: number | number[] | number[][]): number[] {
  if (!Array.isArray(d)) return [d];
  if (d.length > 0 && Array.isArray(d[0])) {
    const hits = d as number[][];
    return hits[0].map((_, i) => hits.reduce((sum, h) => sum + (h[i] ?? h[h.length - 1]), 0));
  }
  return [...(d as number[])];
}

const round1 = (n: number) => Math.round(n * 10) / 10;
