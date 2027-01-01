/** Replay fixes, step 3: `what if` takes every play the app prints. */
import {describe, expect, it} from 'vitest';
import {mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {advise, matchJoint, parsePlay, type BattleState} from '../../../packages/vgc-core/src';
import {createSession, turnOptions} from '../session';
import {myText} from '../reasons';

const OPTS = {profile: 'device' as const, json: false, cold: false, hpRounding: 'floor' as const};

/** The printed plays among the first five that do not come back as the same joint. */
function lost(s: BattleState): string[] {
  const result = advise(s, {...turnOptions(OPTS), keepOutcomes: true});
  const joints = new Map(result.outcomes!.joints.map(j => [j.key, j]));
  return result.ranked.slice(0, 5).flatMap(r => {
    const text = myText(s, joints.get(r.key)!);
    const parsed = parsePlay(s, text);
    if (!parsed.ok) return [`${text}: ${parsed.message}`];
    const {real, anySlot} = parsed.play;
    const reals = [real, ...(anySlot ? [[real[1], real[0]] as typeof real] : [])];
    const found = result.ranked.find(x => reals.some(o => matchJoint(o, joints.get(x.key)!)));
    return found?.key === r.key ? [] : [`${text}: reads as ${found?.key}, not ${r.key}`];
  });
}

describe('the plays of saved replays', () => {
  // The replay logs of the bug hunt are not in the repository; `npm run bughunt` checks those.
  const files = readdirSync('fixtures/replays').filter(f => f.endsWith('.log')).sort().slice(0, 8);
  it.each(files)('come back as the same joint: %s', file => {
    const dir = mkdtempSync(join(tmpdir(), 'vgc-printed-'));
    try {
      for (const side of ['p1', 'p2'] as const) {
        const s = createSession(OPTS, {dataDir: dir, battle: side, replay: {ref: file.slice(0, -4), side}});
        const bad: string[] = [];
        for (let n = 0; n < 40; n++) {
          const state = s.state!;
          if (state.sides.me.actives.some(a => a !== null) && state.sides.opp.actives.some(a => a !== null)) bad.push(...lost(state));
          if (s.handle('next').join('\n').startsWith('! ')) break;
        }
        expect(bad, side).toEqual([]);
      }
    } finally { rmSync(dir, {recursive: true, force: true}); }
  }, 120_000);
});
