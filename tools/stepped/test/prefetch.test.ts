import {describe, expect, it} from 'vitest';
import {legalJoints} from '../../../packages/vgc-core/src/turn/actions';
import {resolveTurnConfig} from '../../../packages/vgc-core/src/turn/config';
import {preScore, preScorePrefetch} from '../../../packages/vgc-core/src/turn/job';
import {oppPolicy, policyPrefetch, runPrefetch} from '../../../packages/vgc-core/src/turn/opponent';
import {DamageTable} from '../../../packages/vgc-core/src/turn/table';
import {LEVELS} from '../../../packages/vgc-core/src/turn/types';
import {withTopCandidates} from '../../../packages/vgc-core/src/turn/view';
import {DEVICE, positions} from './positions';

// A task that is missed changes no result, only the time of the unit that then makes the call. This finds misses.
describe('the prefetch lists cover every table call, on the replay positions', () => {
  const cfg = resolveTurnConfig(DEVICE).config;
  const levels = LEVELS.filter(l => cfg.levels[l].implemented);
  const all = positions().map(p => ({name: p.name, view: withTopCandidates(p.state, cfg.search.candidateMass, cfg.search.maxCandidates)}));

  it('has the positions', () => {
    expect(all.length).toBe(720);
  });

  it('policy: after the tasks, oppPolicy of each level adds no table entry', () => {
    const missed: string[] = [];
    for (const {name, view} of all) {
      const table = new DamageTable(view, cfg);
      for (const l of levels) {
        for (const t of policyPrefetch(view, l, cfg, table)) runPrefetch(table, t);
        const filled = table.entries;
        oppPolicy(view, l, cfg, table);
        if (table.entries !== filled) missed.push(`${name} ${l}: ${table.entries - filled}`);
      }
    }
    expect(missed).toEqual([]);
  }, 300_000);

  it('joint order: after the tasks, preScore of every joint adds no table entry', () => {
    const missed: string[] = [];
    for (const {name, view} of all) {
      const table = new DamageTable(view, cfg);
      const joints = legalJoints(view, cfg);
      for (const t of preScorePrefetch(view, table, cfg, joints)) runPrefetch(table, t);
      const filled = table.entries;
      for (const j of joints) preScore(view, table, cfg, j);
      if (table.entries !== filled) missed.push(`${name}: ${table.entries - filled}`);
    }
    expect(missed).toEqual([]);
  }, 300_000);
});
