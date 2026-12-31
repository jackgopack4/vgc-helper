/** One worker of `startPool`: folds the fixtures once, then advises every decision for each job. */
import type {TurnConfigOverride} from '../../packages/vgc-core/src';
import {decisions, trial, type Decision} from './decisions';
import {loadFixtures} from './lib';
import type {Job} from './pool';

let held: Decision[] = [];
process.on('message', (m: {base?: TurnConfigOverride; job?: Job}) => {
  if (m.base) {
    held = decisions(loadFixtures(), m.base);
    process.send!({ready: true});
  } else if (m.job) {
    const split = m.job.split;
    process.send!({turns: trial(held.filter(d => d.split === split), m.job.config)});
  }
});
