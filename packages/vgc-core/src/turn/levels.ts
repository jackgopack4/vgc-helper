import {LEVELS, type Level, type LevelTracker, type ObservedOpp, type OppAction, type OppJointProb, type Posterior, type TurnConfig} from './types';

/**
 * Weights over levels with the levels that are not implemented set to 0 and the rest renormalized.
 * The default prior 0.4/0.4/0.2 becomes 0.5/0.5/0 in Phase 1. When no level has weight, the implemented
 * levels share it equally.
 */
export function effectiveLevels(p: Posterior, cfg: TurnConfig): Posterior {
  const w: Posterior = {beginner: 0, intermediate: 0, advanced: 0};
  let tot = 0;
  for (const l of LEVELS) if (cfg.levels[l].implemented) { w[l] = Math.max(0, p[l]); tot += w[l]; }
  if (tot <= 0) {
    const impl = LEVELS.filter(l => cfg.levels[l].implemented);
    for (const l of impl) w[l] = 1 / impl.length;
    return w;
  }
  for (const l of LEVELS) w[l] /= tot;
  return w;
}

const norm = (m: string): string => m.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Does the enumerated opponent action agree with what was seen? A spread or self move matches by name only. */
export function obsMatches(a: OppAction, o: ObservedOpp): boolean {
  if (o.kind === 'switch') {
    if (a.kind !== 'switch') return false;
    return a.to === 'unknown' ? o.unseen === true : a.to === o.to;
  }
  if (a.kind !== 'move' || norm(a.move) !== norm(o.move)) return false;
  const t = o.target;
  if (!t || (t.kind !== 'foe' && t.kind !== 'ally')) return true;
  // A spread move that reaches one mon is logged with that target.
  if (a.target.kind === 'spreadFoes' || a.target.kind === 'spreadAll') return true;
  if (a.target.kind !== t.kind) return false;
  return t.kind !== 'foe' || a.target.kind !== 'foe' || a.target.slot === t.slot;
}

type Obs = [ObservedOpp | undefined, ObservedOpp | undefined];

/** Is the observed action of `slot` in the enumerated list at all? */
export function observedInList(full: readonly OppJointProb[], slot: 0 | 1, o: ObservedOpp): boolean {
  return full.some(e => obsMatches(e.joint.actions[slot], o));
}

/**
 * P(the observed slots | level) = the sum of the full joint policy over joints that agree with every
 * observed slot. An unobserved slot matches anything. Pure.
 */
export function levelLikelihood(full: readonly OppJointProb[], obs: Obs): number {
  let p = 0;
  for (const e of full) {
    const [a, b] = e.joint.actions;
    if ((!obs[0] || obsMatches(a, obs[0])) && (!obs[1] || obsMatches(b, obs[1]))) p += e.p;
  }
  return p;
}

/**
 * Bayes update over the implemented levels. `L' = max(L, likelihoodFloor)`, tempered by confidence (`L'^conf`),
 * multiplied into the posterior, floored at `levelFloor`, renormalized. Pure.
 */
export function updatePosterior(post: Posterior, likelihood: Partial<Record<Level, number>>, conf: number, cfg: TurnConfig): Posterior {
  const out: Posterior = {beginner: 0, intermediate: 0, advanced: 0};
  const impl = LEVELS.filter(l => cfg.levels[l].implemented);
  if (!impl.length) return out;
  const c = Math.min(1, Math.max(0, conf));
  let tot = 0;
  for (const l of impl) {
    const L = Math.pow(Math.max(likelihood[l] ?? 1, cfg.posterior.likelihoodFloor), c);
    out[l] = Math.max(0, post[l]) * L;
    tot += out[l];
  }
  if (tot <= 0) { for (const l of impl) out[l] = 1 / impl.length; } else { for (const l of impl) out[l] /= tot; }
  // Floor: levels under the floor are set to it and the others share what is left, so the floor holds exactly.
  const f = Math.min(cfg.posterior.levelFloor, 1 / impl.length);
  const low = impl.filter(l => out[l] < f);
  if (low.length) {
    const high = impl.filter(l => out[l] >= f);
    const hs = high.reduce((a, l) => a + out[l], 0);
    const room = 1 - low.length * f;
    for (const l of low) out[l] = f;
    for (const l of high) out[l] = hs > 0 ? out[l] * room / hs : room / high.length;
  }
  return out;
}

/** One line for the CLI. Fixed format. */
export function describeLevels(t: LevelTracker | undefined, cfg: TurnConfig): string {
  const p = t?.posterior ?? effectiveLevels(cfg.prior, cfg);
  const parts = LEVELS.map(l => `${l} ${cfg.levels[l].implemented ? p[l].toFixed(2) : 'n/a'}`);
  const turns = t?.history.length ?? 0;
  const unm = (t?.history ?? []).reduce((a, h) => a + h.unmodeled, 0);
  return `opponent level: ${parts.join(' · ')} (${turns} turns observed, ${unm} unmodeled)`;
}
