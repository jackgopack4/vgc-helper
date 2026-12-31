/** A pool of worker processes, each holding the decision states, for trials that need a full `advise`. */
import {fork, type ChildProcess} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import type {TurnConfigOverride} from '../../packages/vgc-core/src';
import type {FitTurn, Split} from './lib';

export interface Job {config: TurnConfigOverride; split: Split}

export interface Pool {
  run: (job: Job) => Promise<FitTurn[]>;
  close: () => void;
}

/** `base` is the config the workers fold their states with. */
export async function startPool(size: number, base: TurnConfigOverride): Promise<Pool> {
  const script = fileURLToPath(new URL('./worker.ts', import.meta.url));
  const queue: {job: Job; done: (t: FitTurn[]) => void}[] = [];
  const idle: ChildProcess[] = [];
  const running = new Map<ChildProcess, (t: FitTurn[]) => void>();
  let closing = false;
  const next = () => {
    while (idle.length && queue.length) {
      const w = idle.pop()!, {job, done} = queue.shift()!;
      running.set(w, done);
      w.send({job});
    }
  };
  const workers = await Promise.all(Array.from({length: size}, () => new Promise<ChildProcess>(ready => {
    const w = fork(script, [], {serialization: 'advanced'});
    w.on('exit', code => { if (!closing) throw new Error(`a fit worker stopped with code ${code}`); });
    w.on('message', (m: {ready?: boolean; turns?: FitTurn[]}) => {
      if (m.ready) ready(w);
      else { running.get(w)!(m.turns!); running.delete(w); }
      idle.push(w);
      next();
    });
    w.send({base});
  })));
  return {
    run: job => new Promise(done => { queue.push({job, done}); next(); }),
    close: () => { closing = true; for (const w of workers) w.kill(); },
  };
}
