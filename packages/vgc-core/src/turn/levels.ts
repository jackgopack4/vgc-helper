import {LEVELS, type Posterior, type TurnConfig} from './types';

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
