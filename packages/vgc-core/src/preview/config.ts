import type {Warning} from '../types';
import type {PreviewOptions, TermName} from './types';

export interface PreviewConfig {
  /** Candidates per opponent mon (M5's maxCandidates). */
  candidateCap: number;
  /** Damaging opponent moves per mon that enter the matrix. */
  oppMoves: number;
  /** Weight of KO probability in `pressure`; the rest is min(1, mean%/100). */
  koBlend: number;
  /** Pressure of a column with no data, and how hard a low-confidence column is pulled toward it. */
  neutral: number;
  lowConfShrink: number;
  /** Multipliers on pressure by move id. Moves not listed count 1. */
  reliability: Record<string, number>;
  /** Moves that never enter the matrix (first-turn-only, self-destructing). */
  excluded: string[];
  oppWeights: {usageBlend: number; threatFloor: number; affinityFloor: number};
  leadWeight: number;
  backWeight: number;
  /** Non-negative. The sign of each term is fixed in code. */
  weights: Record<TermName, number>;
  coverage: {leadShare: number};
  exposure: {firstStrikeDiscount: number; maxShare: number};
  speed: {edgeShare: number; leadFactor: number; slowEach: number; slowCap: number};
  synergy: {fakeOut: number; redirect: number; spread: number};
  /** Options kept per bring4 in the top list. */
  maxPerBring4: number;
  /** reason: a term must contribute at least this to be named; a risk clause needs exposure <= -riskMin. */
  reasonMin: number;
  riskMin: number;
}

export const PREVIEW_CONFIG: PreviewConfig = {
  candidateCap: 12,
  oppMoves: 4,
  koBlend: 0.5,
  neutral: 0.35,
  lowConfShrink: 0.4,
  reliability: {
    suckerpunch: 0.8,
    hyperbeam: 0.6, gigaimpact: 0.6, blastburn: 0.6, frenzyplant: 0.6, hydrocannon: 0.6,
    roaroftime: 0.6, rockwrecker: 0.6, eternabeam: 0.6, prismaticlaser: 0.6,
  },
  excluded: ['fakeout', 'firstimpression', 'explosion', 'selfdestruct', 'mistyexplosion', 'focuspunch'],
  oppWeights: {usageBlend: 0.5, threatFloor: 0.1, affinityFloor: 0.02},
  leadWeight: 1,
  backWeight: 0.5,
  weights: {coverage: 1.0, exposure: 0.8, speed: 0.4, synergy: 0.4, megaClash: 0.5},
  coverage: {leadShare: 0.5},
  exposure: {firstStrikeDiscount: 0.7, maxShare: 0.35},
  speed: {edgeShare: 0.5, leadFactor: 0.5, slowEach: 0.15, slowCap: 0.3},
  synergy: {fakeOut: 0.4, redirect: 0.4, spread: 0.3},
  maxPerBring4: 2,
  reasonMin: 0.05,
  riskMin: 0.15,
};

/** Presets for `PreviewOptions.profile`. The `device` numbers are a guess; M9 measures and sets them. */
export const PREVIEW_PROFILES: Record<'cli' | 'device', Pick<PreviewConfig, 'candidateCap' | 'oppMoves'>> = {
  cli: {candidateCap: 12, oppMoves: 4},
  device: {candidateCap: 6, oppMoves: 3},
};

export type PreviewConfigOverride = {
  [K in keyof PreviewConfig]?: PreviewConfig[K] extends readonly unknown[] ? PreviewConfig[K]
    : PreviewConfig[K] extends object ? Partial<PreviewConfig[K]> : PreviewConfig[K];
};

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * Merge a deep partial over the defaults. A value that is negative, not finite, or of the wrong type
 * keeps the default and adds a `BadConfig` warning. Returns the default object itself when given nothing.
 */
export function withPreviewConfig(override?: PreviewConfigOverride): {config: PreviewConfig; warnings: Warning[]} {
  if (!override) return {config: PREVIEW_CONFIG, warnings: []};
  const warnings: Warning[] = [];
  const bad = (path: string, why: string) => warnings.push({code: 'BadConfig', message: `config.${path}: ${why}; keeping the default`});
  const merge = (base: unknown, over: unknown, path: string): unknown => {
    if (typeof base === 'number') {
      if (typeof over !== 'number' || !Number.isFinite(over) || over < 0) { bad(path, `${String(over)} is not a non-negative finite number`); return base; }
      return over;
    }
    if (Array.isArray(base)) {
      if (!Array.isArray(over) || over.some(x => typeof x !== 'string')) { bad(path, 'not a list of strings'); return base; }
      return [...over];
    }
    if (isObj(base)) {
      if (!isObj(over)) { bad(path, 'not an object'); return base; }
      const out: Record<string, unknown> = {...base};
      const recordOfNumbers = Object.values(base).every(v => typeof v === 'number') && path === 'reliability';
      for (const k of Object.keys(over)) {
        if (k in base) out[k] = merge(base[k], over[k], `${path}.${k}`);
        else if (recordOfNumbers) out[k] = merge(1, over[k], `${path}.${k}`);
        else bad(`${path}.${k}`, 'unknown key');
      }
      return out;
    }
    return base;
  };
  const out: Record<string, unknown> = {...PREVIEW_CONFIG};
  for (const k of Object.keys(override)) {
    if (!(k in PREVIEW_CONFIG)) { bad(k, 'unknown key'); continue; }
    out[k] = merge((PREVIEW_CONFIG as unknown as Record<string, unknown>)[k], (override as Record<string, unknown>)[k], k);
  }
  return {config: out as unknown as PreviewConfig, warnings};
}

/**
 * The config a call runs with: defaults, then the `profile` preset for candidateCap and oppMoves, then the
 * explicit override (which wins over the profile). Returns `BadConfig` warnings for rejected values.
 */
export function resolvePreviewConfig(opts: Pick<PreviewOptions, 'config' | 'profile'> = {}): {config: PreviewConfig; warnings: Warning[]} {
  const r = withPreviewConfig(opts.config);
  const prof = opts.profile ? PREVIEW_PROFILES[opts.profile] : undefined;
  if (!prof) return r;
  const explicit = (k: 'candidateCap' | 'oppMoves') => opts.config !== undefined && k in opts.config && r.config[k] === (opts.config as Record<string, unknown>)[k];
  return {
    config: {
      ...r.config,
      candidateCap: explicit('candidateCap') ? r.config.candidateCap : prof.candidateCap,
      oppMoves: explicit('oppMoves') ? r.config.oppMoves : prof.oppMoves,
    },
    warnings: r.warnings,
  };
}
