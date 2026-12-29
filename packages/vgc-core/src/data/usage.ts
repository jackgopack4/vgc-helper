import usageJson from '../../data/usage-regmc.json';
import {canonicalName, gen, lookupSpecies} from '../dex';
import {FORMAT, toId} from '../format';
import {usageForme} from './formes';
import type {StatPoints, UnknownEntity, Warning} from '../types';

/** hp atk def spa spd spe, in Champions stat points. */
export type SpreadArr = [number, number, number, number, number, number];
export type Weighted = [string, number];
/** A real, legal spread chosen as the worst-case defender. `d` is Def (phys) or SpD (spec). */
export interface BulkPick {n: string; sp: SpreadArr; hp: number; d: number}
export interface Bulk {phys: BulkPick; spec: BulkPick}

/** One species entry as stored in `data/usage-regmc.json`. Names are Showdown ids. */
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

export interface SpreadUsage {nature: string; sp: SpreadArr; share: number}

/** A usage entry with every name resolved to its canonical gen 0 spelling. */
export interface UsageEntry {
  /** Canonical forme name, e.g. "Charizard-Mega-Y". */
  species: string;
  /** Canonical base species the entry belongs to ("Charizard"). Equals `species` for non-Mega formes. */
  baseSpecies: string;
  isMega: boolean;
  /** For a Mega entry: the Mega Stone that causes the forme. */
  stone?: string;
  usage: number;
  /** Shares are of the entry's own usage, as stored (not renormalized after the top-N cut). */
  moves: Weighted[]; items: Weighted[]; abilities: Weighted[]; teammates: Weighted[];
  spreads: SpreadUsage[];
  bulk: {any: Bulk; byNature: Record<string, Bulk>};
}

/** One source of candidates for a preview species. Weights of all sources of a species sum to 1. */
export interface UsageSource {entry: UsageEntry; weight: number}

export interface BulkResult {
  nature: string;
  statPoints: StatPoints;
  /** True when the species has no usage data and the pick is the synthetic worst case. */
  lowConfidence: boolean;
}

const MEGA_RE = /-Mega(-[XYZ])?$/;

export const isLegalSpread = (sp: readonly number[]): boolean =>
  sp.length === 6 && sp.every(n => Number.isInteger(n) && n >= 0 && n <= FORMAT.maxStatPoint) && sp.reduce((a, b) => a + b, 0) <= FORMAT.statPointTotal;

export const spToRecord = (sp: SpreadArr): StatPoints => ({hp: sp[0], atk: sp[1], def: sp[2], spa: sp[3], spd: sp[4], spe: sp[5]});

/** Synthetic worst case for a species without usage data. Never a per-stat maximum: both are legal (66 points). */
const SYNTHETIC: Record<'Physical' | 'Special', {n: string; sp: SpreadArr}> = {
  Physical: {n: 'Bold', sp: [32, 0, 32, 0, 2, 0]},
  Special: {n: 'Calm', sp: [32, 0, 2, 0, 32, 0]},
};

interface Loaded {
  byId: Map<string, UsageEntry>;
  /** Mega entries by the id of the species they evolve from (from the stone's own mapping). */
  megaByPreview: Map<string, UsageEntry[]>;
  warnings: Warning[];
}
let loaded: Loaded | undefined;

interface StoneInfo {stone: string; from: string[]}
let stoneIndex: Map<string, StoneInfo> | undefined;
/** The Mega Stone for a Mega forme, and the species it works on. */
function stoneOfForme(forme: string): StoneInfo | undefined {
  if (!stoneIndex) {
    stoneIndex = new Map();
    for (const it of gen.items as Iterable<{name: string; megaStone?: Record<string, string>}>) {
      for (const [from, to] of Object.entries(it.megaStone ?? {})) {
        const k = toId(to);
        const cur = stoneIndex.get(k);
        stoneIndex.set(k, {stone: it.name, from: [...(cur?.from ?? []), from]});
      }
    }
  }
  return stoneIndex.get(toId(forme));
}

function resolveWeighted(list: Weighted[], kind: 'item' | 'ability' | 'move', owner: string, warnings: Warning[]): Weighted[] {
  const out: Weighted[] = [];
  for (const [name, w] of list) {
    const c = canonicalName(kind, name);
    if (!c) {
      const wn: UnknownEntity = {code: 'UnknownEntity', kind, name, message: `usage data for ${owner}: ${kind} "${name}" is not in Champions data; entry dropped`};
      warnings.push(wn);
      continue;
    }
    out.push([c, w]);
  }
  return out;
}

function checkPick(p: BulkPick, category: 'Physical' | 'Special', owner: string, warnings: Warning[]): BulkPick {
  if (isLegalSpread(p.sp)) return p;
  warnings.push({code: 'InvalidBulkPick', message: `usage data for ${owner}: bulk pick [${p.sp.join('/')}] is not a legal spread; using the synthetic worst case`});
  const s = SYNTHETIC[category];
  return {n: s.n, sp: s.sp, hp: p.hp, d: p.d};
}
function checkBulk(b: Bulk, owner: string, warnings: Warning[]): Bulk {
  return {phys: checkPick(b.phys, 'Physical', owner, warnings), spec: checkPick(b.spec, 'Special', owner, warnings)};
}

function load(): Loaded {
  if (loaded) return loaded;
  const warnings: Warning[] = [];
  const byId = new Map<string, UsageEntry>();
  const megaByPreview = new Map<string, UsageEntry[]>();
  const file = usageJson as unknown as UsageFile;
  for (const key of Object.keys(file.species).sort()) {
    const raw = file.species[key];
    const species = canonicalName('species', key);
    if (!species) {
      warnings.push({code: 'UnknownEntity', kind: 'species', name: key, message: `usage data: species "${key}" is not in Champions data; entry dropped`} as UnknownEntity);
      continue;
    }
    const sp = lookupSpecies(species) as {baseSpecies?: string} | undefined;
    const base = sp?.baseSpecies ? canonicalName('species', sp.baseSpecies) ?? sp.baseSpecies : species;
    const isMega = MEGA_RE.test(species);
    const stoneInfo = isMega ? stoneOfForme(species) : undefined;
    const entry: UsageEntry = {
      species, baseSpecies: base, isMega, stone: stoneInfo?.stone, usage: raw.usage,
      moves: resolveWeighted(raw.moves, 'move', species, warnings),
      items: resolveWeighted(raw.items, 'item', species, warnings),
      abilities: resolveWeighted(raw.abilities, 'ability', species, warnings),
      teammates: raw.teammates,
      spreads: raw.spreads.map(([nature, s, share]) => ({nature, sp: s, share})),
      bulk: {any: checkBulk(raw.bulk.any, species, warnings), byNature: Object.fromEntries(Object.entries(raw.bulk.byNature).map(([n, b]) => [n, checkBulk(b, species, warnings)]))},
    };
    byId.set(toId(species), entry);
    if (entry.isMega) {
      for (const from of stoneInfo?.from ?? [base]) {
        const k = toId(from);
        megaByPreview.set(k, [...(megaByPreview.get(k) ?? []), entry]);
      }
    }
  }
  loaded = {byId, megaByPreview, warnings};
  return loaded;
}

/** Warnings raised while loading the usage file: names that are not in gen 0, illegal bulk picks. */
export function usageWarnings(): readonly Warning[] { return load().warnings; }

/** Usage entry for exactly this forme, or undefined. */
export function usageFor(species: string): UsageEntry | undefined {
  const c = canonicalName('species', species);
  return c ? entryOf(c) : undefined;
}

/**
 * The usage entry for a canonical forme: its own (through the forme families), else the base species' when
 * the forme is cosmetic (same base stats and types: Vivillon patterns, Squawkabilly colors, Maushold-Four).
 */
function entryOf(canonical: string): UsageEntry | undefined {
  const l = load();
  const own = l.byId.get(toId(usageForme(canonical)));
  if (own) return own;
  const sp = lookupSpecies(canonical) as {baseSpecies?: string; name: string; baseStats: Record<string, number>; types: string[]} | undefined;
  if (!sp?.baseSpecies || sp.baseSpecies === sp.name) return undefined;
  const base = lookupSpecies(sp.baseSpecies) as typeof sp | undefined;
  const same = base && JSON.stringify(base.baseStats) === JSON.stringify(sp.baseStats) && base.types.join() === sp.types.join();
  return same ? l.byId.get(toId(base.name)) : undefined;
}

/**
 * Where candidates for a preview species come from: the species' own entry plus every Mega entry of it.
 * Weight is proportional to each entry's `usage`. Empty when the species has no usage data at all.
 */
export function usageSources(previewSpecies: string): UsageSource[] {
  const c = canonicalName('species', previewSpecies);
  if (!c) return [];
  const l = load();
  const entries: UsageEntry[] = [];
  const own = entryOf(c);
  if (own && !own.isMega) entries.push(own);
  entries.push(...(l.megaByPreview.get(toId(c)) ?? []));
  const total = entries.reduce((a, e) => a + e.usage, 0);
  if (!entries.length) return [];
  return entries.map(entry => ({entry, weight: total > 0 ? entry.usage / total : 1 / entries.length}));
}

/**
 * Worst-case bulk spread for damage the opponent takes. This is the only supported way to get an
 * opponent's defensive stat points: stat points are never known, so callers must not invent them.
 * Uses `byNature[nature]` when the nature is given and present, else `any`.
 */
export function bulkFor(species: string, nature: string | undefined, category: 'Physical' | 'Special'): BulkResult {
  const entry = usageFor(species);
  if (!entry) {
    const s = SYNTHETIC[category];
    return {nature: s.n, statPoints: spToRecord(s.sp), lowConfidence: true};
  }
  const b = (nature && entry.bulk.byNature[nature]) || entry.bulk.any;
  const pick = category === 'Physical' ? b.phys : b.spec;
  return {nature: pick.n, statPoints: spToRecord(pick.sp), lowConfidence: false};
}

/** Month and metagame of the usage file (for display and for the Reg M-C versus M-D caveat). */
export function usageSource(): UsageFile['source'] { return (usageJson as unknown as UsageFile).source; }
