import {describe, expect, it} from 'vitest';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseCommand} from '../../../packages/vgc-core/src';
import {createSession, type CliOptions, type Session} from '../index';

const paste = readFileSync(resolve(__dirname, '../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};
const OPP = 'opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit';

function session(...lines: string[]): Session {
  const s = createSession(OPTS);
  for (const l of [`team ${paste}`, OPP, ...lines]) { s.handle(l); expect(s.failed, l).toBe(false); }
  return s;
}
const send = (s: Session, line: string): string[] => { const o = s.handle(line); expect(s.failed, `${line}: ${o.join(' ')}`).toBe(false); return o; };
const top = (s: Session): string[] => send(s, 'advise').filter(l => /^ {2}\d\. /.test(l));
const LEADS = ['lead Whimsicott, Kingambit', 'opp lead Garchomp, Incineroar'];
const FIELD = 'set field Whimsicott, Kingambit vs Garchomp, Incineroar';

describe('set', () => {
  it('a position built with set gives the same top 3 as one reached by events: tailwind, damage on my side, turn 2', () => {
    const played = session(...LEADS, 'tailwind me', 'my Kingambit hp 60', 'end turn');
    const built = session(FIELD, 'set turn 2', 'set tailwind me 3', 'set my Kingambit hp 60', 'set my Whimsicott settled', 'set my Kingambit settled',
      'set Garchomp settled', 'set Incineroar settled');
    expect(top(built)).toHaveLength(3);
    expect(top(built)).toEqual(top(played));
  });

  it('the same with weather, trick room, a burn and stat stages on turn 1', () => {
    const played = session(...LEADS, 'weather rain', 'trickroom on', 'my Kingambit atk +2', 'Garchomp burned', 'Incineroar def -1', 'my Whimsicott hp 45');
    const built = session(FIELD, 'set weather rain 5', 'set trick room 5', 'set my Kingambit atk +2', 'set Garchomp burned', 'set Incineroar def -1', 'set my Whimsicott hp 45');
    expect(top(built)).toEqual(top(played));
  });

  it('leaves the guesses about the opponent and the level posterior as they are, and drops the pending turn', () => {
    const s = session(...LEADS, 'Garchomp used Dragon Claw on my Kingambit', 'my Kingambit hp 60');
    expect(s.state!.levels?.pending).toBeDefined();
    const before = s.state!;
    for (const l of ['set turn 5', 'set my Kingambit hp 90', 'set Garchomp hp 20', 'set Garchomp item none', 'set Garchomp burned', 'set Garchomp atk +1', 'set Incineroar fainted'.replace('fainted', 'hp 0')]) {
      send(s, l);
      expect(s.state!.inference, l).toEqual(before.inference);
      expect(s.state!.levels?.posterior, l).toEqual(before.levels?.posterior);
      expect(s.state!.levels?.pending, l).toBeUndefined();
    }
    expect(s.state!.turn).toBe(5);
  });

  it('sets what it says', () => {
    const s = session(FIELD, 'set tailwind opp 2', 'set trick room 3', 'set weather sun 4', 'set reflect me 2', 'set light screen opp off', 'set gravity 2',
      'set my Kingambit hp 80/160', 'set my Kingambit atk +2', 'set my Kingambit burned', 'set my Kingambit item none', 'set Garchomp item Life Orb', 'set terrain grassy 3');
    const st = s.state!;
    expect(st.field).toMatchObject({trickRoom: {turnsLeft: 3}, weather: {name: 'Sun', turnsLeft: 4}, terrain: {name: 'Grassy', turnsLeft: 3}, gravity: {turnsLeft: 2},
      sides: {me: {reflect: {turnsLeft: 2}}, opp: {tailwind: {turnsLeft: 2}}}});
    const king = st.sides.me.team[2];
    expect(king).toMatchObject({hpPct: 50, status: 'brn', held: null, boosts: {atk: 2}, revealed: {itemConsumed: true}, turnsActive: 0});
    expect(st.sides.opp.team[0].revealed).toMatchObject({item: 'Life Orb', itemConsumed: false});
    send(s, 'set my Kingambit cured');
    send(s, 'set weather none');
    send(s, 'set trick room off');
    expect(s.state!.sides.me.team[2].status).toBeNull();
    expect(s.state!.field.weather).toBeUndefined();
    expect(s.state!.field.trickRoom).toBeUndefined();
    send(s, 'set my Kingambit hp 0');
    expect(s.state!.sides.me.team[2]).toMatchObject({fainted: true, active: false});
    expect(s.state!.sides.me.actives[1]).toBeNull();
    expect(parseCommand('set my Sneasler fresh', s.state).command).toMatchObject({kind: 'set', edit: {what: 'presence', fresh: true}});
  });

  it('a newly placed mon has no entry effects, and they are listed as reminders', () => {
    const s = session(LEADS[0], 'opp lead Garchomp, Incineroar', 'set Incineroar settled');
    const out = send(s, 'set field my Charizard, Kingambit vs Incineroar, Dragonite').join('\n');
    expect(s.state!.field.weather).toBeUndefined();
    expect(out).not.toContain('Drought'); // it has not Mega Evolved yet
    // Incineroar stayed and keeps its state; Dragonite is new.
    expect(s.state!.sides.opp.team[1]).toMatchObject({active: true, slot: 0, turnsActive: 1});
    expect(s.state!.sides.opp.team[2]).toMatchObject({active: true, slot: 1, turnsActive: 0});
    expect(s.state!.sides.me.team[0].active).toBe(false);
    expect(s.state!.sides.me.actives).toEqual([1, 2]);
    expect(out).toContain('just in');
  });

  it('rejects impossible boards and changes nothing', () => {
    const s = session(...LEADS, 'brought Whimsicott, Kingambit, Sneasler, Basculegion');
    const before = s.state;
    for (const l of [
      'set field Charizard, Kingambit vs Garchomp, Incineroar', 'set Dragonite hp 150', 'set my Regidrago hp 50', 'set field Whimsicott vs Garchomp, Garchomp',
      'set Dragonite atk +2', 'set Garchomp atk +7', 'set spikes me 2', 'set turn 0', 'set tailwind me 9', 'set nonsense', 'set Dragonite fresh',
    ]) {
      s.handle(l);
      expect(s.failed, l).toBe(true);
      expect(s.state, l).toBe(before);
    }
    send(s, 'set Garchomp hp 0');
    s.handle('set field Whimsicott, Kingambit vs Garchomp, Incineroar');
    expect(s.failed).toBe(true);
    s.handle('set Garchomp burned');
    expect(s.failed).toBe(true);
  });

  it('edits are entries: undo, fix, copying and reload work', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pos-'));
    try {
      const open = () => createSession(OPTS, {dataDir: dir, battle: 'made-up'});
      for (const l of [`team ${paste}`, OPP, FIELD, 'set my Kingambit hp 60; set tailwind me 2']) open().handle(l);
      expect(open().state!.sides.me.team[2].hpPct).toBe(60);
      open().handle('fix 3 set my Kingambit hp 30; set tailwind me 2');
      expect(open().state!.sides.me.team[2].hpPct).toBe(30);
      open().handle('undo');
      expect(open().state!.sides.me.team[2].hpPct).toBe(100);
      expect(open().state!.field.sides.me.tailwind).toBeUndefined();
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });
});
