import type {Warning} from '../types';
import type {SearchCaps, TurnConfig, TurnConfigOverride, TurnOptions, TurnProfile, LevelConfig} from './types';

const beginner: LevelConfig = {
  implemented: true, temperature: 50, protectBase: 0.10, protectMax: 0.10, switchRate: 0, switchMax: 0.35,
  features: {damage: 1, ko: 20, typeEff: 10, protectThreat: 0, switchThreat: 0, speedControl: 0, fakeOut: 0, statusBase: 10, focusFire: 0, overkill: 0, doubleProtect: 0},
  aware: {myMega: false, terrain: false, abilities: false},
};
const intermediate: LevelConfig = {
  implemented: true, temperature: 40, protectBase: 0.08, protectMax: 0.60, switchRate: 0.05, switchMax: 0.35,
  features: {damage: 1, ko: 40, typeEff: 0, protectThreat: 0.35, switchThreat: 0, speedControl: 1, fakeOut: 1, statusBase: 8, focusFire: 15, overkill: 10, doubleProtect: 20},
  aware: {myMega: true, terrain: true, abilities: true},
};
const advanced: LevelConfig = {
  implemented: false, temperature: 8, protectBase: 0.08, protectMax: 0.70, switchRate: 0.10, switchMax: 0.25,
  features: {damage: 1, ko: 40, typeEff: 0, protectThreat: 0.5, switchThreat: 0, speedControl: 1, fakeOut: 1, statusBase: 8, focusFire: 15, overkill: 10, doubleProtect: 20},
  aware: {myMega: true, terrain: true, abilities: true},
  depth: 2, beamWidth: 8, predictSwitchIns: true,
};

export const TURN_CONFIG: TurnConfig = {
  levels: {beginner, intermediate, advanced},
  // M8 S7f: the temperatures above and this prior are fitted to real opponent actions (PHASE1-RESULTS.md).
  prior: {beginner: 0.16, intermediate: 0.64, advanced: 0.2},
  mode: {kind: 'posterior'},
  posterior: {likelihoodFloor: 0.01, levelFloor: 0.02},
  // `stage` and `cure` are the M7b A5 weights. The M8 fit of `cure` was not applied: held-out top-3 dropped with it.
  value: {
    hp: 1, ko: 40, field: 1, tailwind: 12, trickRoom: 15, status: 1,
    stage: {atk: 6, spa: 6, def: 4, spd: 4, spe: 5},
    cure: {brn: 15, par: 10, psn: 8, tox: 12, slp: 25, frz: 25},
    // M7b A11: M8 fits this.
    itemLoss: 8,
    // M7c C8: M8 fits these. 1.0: each live bench mon is expected to enter once. 15: a Sash is worth about a free hit, so about
    // a third of a KO. 0.3: an active mon switches out and back in about one game in three. 12: a screen cuts damage by a third
    // for a few turns, the same size as Tailwind (12). The M8 fit of `screen` and `screenHorizon` had too little evidence to apply.
    hazardEntries: 1, sashBreak: 15, hazardActive: 0.3, screen: 12,
    // M7c C5: M8 fits these. 3: a screen lasts 5 turns and the battle is short, so about three later turns of benefit count.
    // 0.8: a Wish heal comes a turn late and its target may be gone or KO'd first.
    screenHorizon: 3, delayed: 0.8,
    // M7c C6: M8 fits these. 10: a Choice lock costs about one wasted turn of a move. 60: a doomed mon is about a KO (40) plus a
    // third of its HP. 10: a forced switch costs a tempo, the same as a lock. 8: confusion hits itself a third of its turns for a few turns.
    // 0.75: (1 - 3/4) / (1 - 2/3), the damage lost at accuracy -1 over the damage lost at Attack -1.
    choiceLock: 10, perish: 60, perishSwitchCost: 10, confusion: 8, accDropEquiv: 0.75,
    // M7c C10: M8 fits this. 14: a seed drains an eighth a turn and heals the seeder the same, for about two turns of the
    // battle before the target switches out, so about 2 x 12.5 x 0.55 of HP points.
    leechSeed: 14,
    // M7c C12c: M8 fits this. 0.02: below a 2% chance that Knock Off took the item first, the extra calc moves the result by less than the
    // calc's own rounding, so it is skipped to save time.
    itemGoneMin: 0.02,
  },
  search: {
    maxMyJoints: 160, maxPairs: 4000, oppTopK: 8, maxOppMoves: 5, minOppMoveProb: 0.10, candidateMass: 0.95,
    maxCandidates: 8, maxUnknownBench: 3, pruneFailing: true, allowAllyAttacks: false,
  },
  view: 'worst',
};

type ProfileCaps = Pick<SearchCaps, 'maxCandidates' | 'maxOppMoves' | 'oppTopK' | 'maxMyJoints' | 'maxPairs' | 'maxUnknownBench'>;
/** Presets for `TurnOptions.profile`. The `device` numbers are a guess; M9 measures and sets them. */
export const TURN_PROFILES: Record<TurnProfile, ProfileCaps> = {
  cli: {maxCandidates: 8, maxOppMoves: 5, oppTopK: 8, maxMyJoints: 160, maxPairs: 4000, maxUnknownBench: 3},
  device: {maxCandidates: 6, maxOppMoves: 4, oppTopK: 6, maxMyJoints: 100, maxPairs: 1500, maxUnknownBench: 2},
};

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const LEVEL_IDS = ['beginner', 'intermediate', 'advanced'];

/**
 * Merge a deep partial over the defaults. A value that is negative, not finite, or of the wrong type keeps the
 * default and adds a `BadConfig` warning. Returns the default object itself when given nothing.
 */
export function withTurnConfig(override?: TurnConfigOverride): {config: TurnConfig; warnings: Warning[]} {
  if (!override) return {config: TURN_CONFIG, warnings: []};
  const warnings: Warning[] = [];
  const bad = (path: string, why: string) => warnings.push({code: 'BadConfig', message: `config.${path}: ${why}; keeping the default`});
  const merge = (base: unknown, over: unknown, path: string): unknown => {
    if (typeof base === 'number') {
      if (typeof over !== 'number' || !Number.isFinite(over) || over < 0) { bad(path, `${String(over)} is not a non-negative finite number`); return base; }
      return over;
    }
    if (typeof base === 'boolean') {
      if (typeof over !== 'boolean') { bad(path, 'not a boolean'); return base; }
      return over;
    }
    if (typeof base === 'string') {
      if (typeof over !== 'string') { bad(path, 'not a string'); return base; }
      return over;
    }
    if (isObj(base)) {
      if (!isObj(over)) { bad(path, 'not an object'); return base; }
      const out: Record<string, unknown> = {...base};
      for (const k of Object.keys(over)) {
        if (k in base) out[k] = merge(base[k], over[k], `${path}.${k}`);
        else bad(`${path}.${k}`, 'unknown key');
      }
      return out;
    }
    return base;
  };
  const out: Record<string, unknown> = {...TURN_CONFIG};
  for (const k of Object.keys(override)) {
    if (!(k in TURN_CONFIG)) { bad(k, 'unknown key'); continue; }
    const over = (override as Record<string, unknown>)[k];
    if (k === 'mode') {
      const ok = isObj(over) && (over.kind === 'posterior' || over.kind === 'worstCase' || (over.kind === 'fixed' && LEVEL_IDS.includes(over.level as string)));
      if (!ok) bad('mode', 'not a valid level mode'); else out.mode = over;
      continue;
    }
    if (k === 'view' && over !== 'worst' && over !== 'actual') { bad('view', 'must be worst or actual'); continue; }
    out[k] = merge((TURN_CONFIG as unknown as Record<string, unknown>)[k], over, k);
  }
  return {config: out as unknown as TurnConfig, warnings};
}

/**
 * The config a call runs with: defaults, then the `profile` caps, then the explicit override (which wins over
 * the profile). With no profile, the `cli` caps are the defaults.
 */
export function resolveTurnConfig(opts: Pick<TurnOptions, 'config' | 'profile'> = {}): {config: TurnConfig; warnings: Warning[]} {
  const r = withTurnConfig(opts.config);
  if (!opts.profile) return r;
  const prof = TURN_PROFILES[opts.profile];
  const explicit = (opts.config?.search ?? {}) as Record<string, unknown>;
  const search: Record<string, unknown> = {...r.config.search};
  for (const k of Object.keys(prof) as (keyof ProfileCaps)[]) {
    const given = k in explicit && r.config.search[k] === explicit[k];
    if (!given) search[k] = prof[k];
  }
  return {config: {...r.config, search: search as unknown as SearchCaps}, warnings: r.warnings};
}
