/** Bug N2: the text command for a revival, and its undo. */
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createSession} from '../index';

const paste = readFileSync(resolve(__dirname, '../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const SETUP = ['opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit', 'brought Whimsicott, Kingambit, Sneasler, Basculegion', 'lead Whimsicott, Kingambit', 'opp lead Garchomp, Incineroar'];

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'battles-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const start = () => {
  const s = createSession({profile: 'cli', json: false, cold: true}, {dataDir: dir, battle: 'b1'});
  for (const line of [`team ${paste}`, ...SETUP, 'my Sneasler fainted; opp Garchomp fainted']) s.handle(line);
  const mon = (side: 'me' | 'opp', species: string) => s.state!.sides[side].team.find(m => m.species === species)!;
  return {s, mon};
};

describe('"revived"', () => {
  it('brings back my Pokémon and the opponent\'s, with a percentage or exact HP', () => {
    const {s, mon} = start();
    s.handle('Sneasler revived 50');
    expect(s.failed).toBe(false);
    expect(mon('me', 'Sneasler')).toMatchObject({fainted: false, hpPct: 50, active: false});
    s.handle('opp Garchomp revived 50');
    expect(mon('opp', 'Garchomp')).toMatchObject({fainted: false, hpPct: 50});
    s.handle('undo 2');
    expect(mon('me', 'Sneasler').fainted).toBe(true);
    expect(mon('opp', 'Garchomp').fainted).toBe(true);
    s.handle('my Sneasler revived 77/155');
    expect(mon('me', 'Sneasler').hpPct).toBeCloseTo(77 / 155 * 100);
  });

  it('refuses one with no HP, one that has not fainted, and an ordinary HP line for a fainted Pokémon', () => {
    const {s, mon} = start();
    for (const line of ['Sneasler revived', 'Sneasler revived 0', 'my Kingambit revived 50', 'Sneasler hp 50']) {
      const out = s.handle(line).join('\n');
      expect(out, line).toMatch(/revived 50|above 0|has not fainted|has fainted/);
    }
    expect(mon('me', 'Sneasler').fainted).toBe(true);
    expect(mon('me', 'Kingambit').fainted).toBe(false);
  });
});
