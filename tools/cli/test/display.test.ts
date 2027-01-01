/** What the CLI shows (engine fixes step 6). */
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSession, type Session} from '../index';

const REPLAY = {ref: 'gen9championsvgc2026regmdbo3-2736801094', side: 'p1'} as const;

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'vgc-display-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const replay = (): Session => createSession({profile: 'cli', json: false, cold: false}, {dataDir: dir, battle: 'r', replay: REPLAY});

describe('teams', () => {
  it('prints both open sheets with item, ability and moves', () => {
    const out = replay().handle('teams').join('\n');
    expect(out).toMatch(/my team:\n(.*\n)* {2}Farigiraf @ Sitrus Berry \| Armor Tail \| Ally Switch, Psychic, Helping Hand, Trick Room/);
    const opp = out.slice(out.indexOf('opp team:'));
    expect(opp.split('\n')).toHaveLength(7);
    expect(opp).toMatch(/Raichu @ Raichunite Y \| Lightning Rod \| .*Zap Cannon/);
  });
});
