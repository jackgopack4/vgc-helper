import {Generations, Stats} from '@smogon/calc';

/** Share of total spread usage that the "covered" set must reach. */
export const SPREAD_COVERAGE = 0.85;

type Dist = Record<string, number>;
interface ChaosSpecies {
  'Raw count': number;
  usage: number;
  Abilities: Dist; Items: Dist; Moves: Dist; Spreads: Dist; Teammates: Dist;
}
export interface Chaos {
  info: {metagame: string; cutoff: number; 'number of battles': number};
  data: Record<string, ChaosSpecies>;
}

export type SpreadArr = [number, number, number, number, number, number]; // hp atk def spa spd spe
export type Weighted = [string, number];
/** A real, legal spread chosen as the worst-case defender. `d` is Def (phys) or SpD (spec). */
export interface BulkPick {n: string; sp: SpreadArr; hp: number; d: number}
export interface Bulk {phys: BulkPick; spec: BulkPick}
export interface SpeciesUsage {
  usage: number;
  moves: Weighted[]; items: Weighted[]; abilities: Weighted[]; teammates: Weighted[];
  spreads: [string, SpreadArr, number][];
  /** Highest-bulk spreads inside the SPREAD_COVERAGE set. Always assume the opponent has these. */
  bulk: {any: Bulk; byNature: Record<string, Bulk>};
}
export interface UsageFile {
  source: {metagame: string; cutoff: number; month: string; battles: number};
  coverage: number;
  species: Record<string, SpeciesUsage>;
  unresolved: string[];
}

/** Chaos keys that the calc splits into formes: usage and spreads apply to each forme. */
const FORME_ALIASES: Record<string, string[]> = {aegislash: ['aegislashshield', 'aegislashblade']};
const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const round = (n: number) => Math.round(n * 10000) / 10000;

function top(d: Dist | undefined, n: number): Weighted[] {
  if (!d) return [];
  const entries = Object.entries(d).filter(([k]) => k && k.toLowerCase() !== 'nothing');
  const total = entries.reduce((a, [, w]) => a + w, 0) || 1;
  return entries.sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, w]) => [k, round(w / total)]);
}

function parseSpread(s: string): {nature: string; sp: SpreadArr} | undefined {
  const [nature, v] = s.split(':');
  const sp = (v ?? '').split('/').map(Number);
  if (!nature || sp.length !== 6 || sp.some(x => !Number.isInteger(x))) return undefined;
  return {nature, sp: sp as SpreadArr};
}

export function buildUsage(chaos: Chaos, month: string): UsageFile {
  const gen = Generations.get(0 as any);
  const out: UsageFile = {
    source: {metagame: chaos.info.metagame, cutoff: chaos.info.cutoff, month, battles: chaos.info['number of battles']},
    coverage: SPREAD_COVERAGE,
    species: {},
    unresolved: [],
  };
  for (const [name, s] of Object.entries(chaos.data)) {
    const species = (FORME_ALIASES[toId(name)] ?? [toId(name)])
      .map(id => gen.species.get(id as any)).filter((x): x is NonNullable<typeof x> => !!x);
    if (!species.length) { out.unresolved.push(name); continue; }

    const all = Object.entries(s.Spreads ?? {})
      .map(([k, w]) => ({p: parseSpread(k), w}))
      .filter((x): x is {p: {nature: string; sp: SpreadArr}; w: number} => !!x.p)
      .sort((a, b) => b.w - a.w);
    const total = all.reduce((a, x) => a + x.w, 0);
    if (!total) { out.unresolved.push(name); continue; }

    // Covered set: most common spreads until SPREAD_COVERAGE of usage.
    const covered: typeof all = [];
    let cum = 0;
    for (const x of all) {
      covered.push(x);
      cum += x.w;
      if (cum / total >= SPREAD_COVERAGE) break;
    }

    for (const specie of species) {
    const bs = specie.baseStats;
    const pick = (set: typeof all): Bulk | undefined => {
      let phys: BulkPick | undefined, spec: BulkPick | undefined;
      let pv = -1, sv = -1;
      for (const {p} of set) {
        const hp = Stats.calcStat(gen, 'hp', bs.hp, 31, p.sp[0], 50, p.nature);
        const def = Stats.calcStat(gen, 'def', bs.def, 31, p.sp[2], 50, p.nature);
        const spd = Stats.calcStat(gen, 'spd', bs.spd, 31, p.sp[4], 50, p.nature);
        if (hp * def > pv) { pv = hp * def; phys = {n: p.nature, sp: p.sp, hp, d: def}; }
        if (hp * spd > sv) { sv = hp * spd; spec = {n: p.nature, sp: p.sp, hp, d: spd}; }
      }
      return phys && spec ? {phys, spec} : undefined;
    };

    const any = pick(covered)!;
    const byNature: Record<string, Bulk> = {};
    for (const nat of new Set(covered.map(x => x.p.nature))) {
      const b = pick(covered.filter(x => x.p.nature === nat));
      if (b) byNature[nat] = b;
    }

    out.species[specie.name] = {
      usage: round(s.usage ?? 0),
      moves: top(s.Moves, 8),
      items: top(s.Items, 4),
      abilities: top(s.Abilities, 3),
      teammates: top(s.Teammates, 6),
      spreads: all.slice(0, 6).map(x => [x.p.nature, x.p.sp, round(x.w / total)]),
      bulk: {any, byNature},
    };
    }
  }
  out.unresolved.sort();
  return out;
}
