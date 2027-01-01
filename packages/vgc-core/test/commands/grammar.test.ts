import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {helpText, HELP_TOPICS, initBattle, observeAll, parseCommand, parsePaste, splitLine, validateEvent, type BattleEvent, type BattleState} from '../../src';

const paste = readFileSync(resolve(__dirname, '../../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const mySets = parsePaste(paste).sets; // Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago
const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const empty = initBattle({me: mySets, opp: OPP});

function run(state: BattleState, ...lines: string[]): BattleState {
  for (const l of lines) {
    const r = parseCommand(l, state);
    const a = observeAll(state, r.events);
    expect(a.error, l).toBeUndefined();
    expect(r.events.length || r.noop, l).toBeTruthy();
    state = a.state;
  }
  return state;
}
/** Whimsicott and Kingambit against Garchomp and Incineroar. */
const S = run(empty, 'lead Whimsicott, Kingambit', 'opp lead Garchomp, Incineroar');

function one(text: string, state: BattleState = S): BattleEvent {
  const r = parseCommand(text, state);
  expect(r.warnings, text).toEqual([]);
  expect(r.events, text).toHaveLength(1);
  expect(validateEvent(r.events[0]).ok).toBe(true);
  return r.events[0];
}
const events = (text: string, state: BattleState = S) => parseCommand(text, state).events;

describe('grammar: the new rows', () => {
  it('opp lead, in either order, is two switch-ins', () => {
    for (const t of ['opp lead Garchomp, Incineroar', 'lead opp Garchomp, Incineroar', 'opp lead garchomp incineroar']) {
      expect(events(t, empty), t).toMatchObject([{type: 'SwitchedIn', side: 'opp', species: 'Garchomp', slot: 0}, {type: 'SwitchedIn', side: 'opp', species: 'Incineroar', slot: 1}]);
    }
    expect(events('lead my Whimsicott, Kingambit', empty)).toMatchObject([{side: 'me'}, {side: 'me'}]);
  });

  it.each([
    ['Garchomp burned', 'brn'], ['Garchomp is paralyzed', 'par'], ['Garchomp poisoned', 'psn'], ['Garchomp badly poisoned', 'tox'],
    ['Garchomp asleep', 'slp'], ['Garchomp fell asleep', 'slp'], ['Garchomp is frozen', 'frz'], ['Garchomp cured', null],
  ])('%s', (text, status) => {
    expect(one(text)).toMatchObject({type: 'StatusChanged', side: 'opp', species: 'Garchomp', status});
  });

  it.each([
    ['Incineroar atk -1', 'atk', -1], ['Incineroar -1 atk', 'atk', -1], ['Incineroar attack +2', 'atk', 2], ['Incineroar def -2', 'def', -2],
    ['Incineroar defense +1', 'def', 1], ['Incineroar spa +2', 'spa', 2], ['Incineroar special defense -1', 'spd', -1], ['Incineroar spd +1', 'spd', 1],
    ['Incineroar spe -1', 'spe', -1], ['Incineroar +1 speed', 'spe', 1],
  ])('%s', (text, stat, delta) => {
    expect(one(text)).toMatchObject({type: 'StatChanged', side: 'opp', species: 'Incineroar', stat, delta});
  });

  it('item and ability', () => {
    expect(one('Incineroar item Sitrus Berry')).toMatchObject({type: 'ItemRevealed', item: 'Sitrus Berry'});
    expect(one('Incineroar item Sitrus Berry')).not.toHaveProperty('consumed');
    expect(one('Incineroar item Sitrus Berry used')).toMatchObject({item: 'Sitrus Berry', consumed: true});
    expect(one("Incineroar item King's Rock")).toMatchObject({item: "King's Rock"});
    expect(one('Garchomp ability Rough Skin')).toMatchObject({type: 'AbilityRevealed', ability: 'Rough Skin'});
  });

  it('side conditions and hazards', () => {
    expect(one('tailwind opp')).toMatchObject({type: 'FieldChanged', kind: 'tailwind', side: 'opp', value: true});
    expect(one('opp tailwind')).toMatchObject({kind: 'tailwind', side: 'opp', value: true});
    expect(one('reflect me off')).toMatchObject({kind: 'reflect', side: 'me', value: false});
    expect(one('light screen opp')).toMatchObject({kind: 'lightscreen', side: 'opp', value: true});
    expect(one('aurora veil me')).toMatchObject({kind: 'auroraveil', side: 'me', value: true});
    expect(one('spikes me 2')).toMatchObject({kind: 'spikes', side: 'me', value: 2});
    expect(one('spikes me')).toMatchObject({value: 1});
    expect(one('stealth rock opp')).toMatchObject({kind: 'stealthrock', side: 'opp', value: true});
    expect(one('sticky web me off')).toMatchObject({kind: 'stickyweb', side: 'me', value: false});
    expect(one('toxic spikes opp 1')).toMatchObject({kind: 'toxicspikes', side: 'opp', value: 1});
    expect(parseCommand('tailwind', S).warnings.map(w => w.code)).toEqual(['MissingArg']);
    expect(parseCommand('spikes me 4', S).events).toEqual([]);
  });

  it('rooms', () => {
    expect(one('gravity on')).toMatchObject({kind: 'gravity', value: true});
    expect(one('magic room on')).toMatchObject({kind: 'magicroom', value: true});
    expect(one('wonder room off')).toMatchObject({kind: 'wonderroom', value: false});
  });

  it('a condition that is up is not set again: no timer restarts and no room toggles off', () => {
    const up = run(S, 'tailwind me', 'trickroom on', 'magic room on', 'gravity on', 'reflect opp', 'weather sun', 'spikes me 2', 'end turn');
    for (const l of ['tailwind me', 'trickroom on', 'magic room on', 'gravity on', 'reflect opp', 'weather sun', 'spikes me 2']) {
      const r = parseCommand(l, up);
      expect(r.events, l).toEqual([]);
      expect(r.noop, l).toBe(true);
      expect(r.warnings.map(w => w.code), l).toEqual(['AlreadyUp']);
    }
    expect(one('trickroom off', up)).toMatchObject({value: false});
  });

  it.each([
    ['Garchomp taunted', 'taunt', true], ['Garchomp encored Earthquake', 'encore', 'Earthquake'], ['Garchomp disabled Protect', 'disable', 'Protect'],
    ['Garchomp confused', 'confusion', true], ['Garchomp seeded', 'leechseed', true], ['Garchomp is yawned', 'yawn', true],
    ['Garchomp substitute', 'substitute', true], ['Garchomp perish 3', 'perish', 3], ['Garchomp taunted off', 'taunt', false],
    ['Garchomp encore off', 'encore', false], ['Garchomp perish off', 'perish', false], ['Garchomp substitute off', 'substitute', false],
  ])('%s', (text, volatile, value) => {
    expect(one(text)).toMatchObject({type: 'VolatileChanged', species: 'Garchomp', volatile, value});
  });

  it('exact HP, critical hits and causes', () => {
    expect(one('my Kingambit hp 80/160')).toMatchObject({type: 'HpChanged', side: 'me', hp: 80, hpPct: 50});
    expect(one('my Kingambit hp 40 crit')).toMatchObject({hpPct: 40, crit: true});
    expect(one('Garchomp hp 88 from sandstorm')).toMatchObject({hpPct: 88, from: 'sandstorm'});
    expect(one('Garchomp hp 88 from leech seed crit')).toMatchObject({from: 'leech seed', crit: true});
    expect(parseCommand('Garchomp hp 80/135', S).events).toEqual([]);
    expect(parseCommand('my Kingambit hp 140/135', S).events).toEqual([]);
  });

  it('a Pokemon named with "opp" or "my" is not read as a team list or a field command', () => {
    expect(one('opp Garchomp burned')).toMatchObject({type: 'StatusChanged', side: 'opp'});
    expect(one('my Kingambit asleep')).toMatchObject({side: 'me', status: 'slp'});
  });

  it('help is a command', () => {
    expect(parseCommand('help').command).toEqual({kind: 'help'});
    expect(parseCommand('help field').command).toEqual({kind: 'help', topic: 'field'});
    for (const t of Object.keys(HELP_TOPICS)) expect(helpText(t).length).toBeGreaterThan(0);
    expect(helpText('nope')[0]).toMatch(/Topics/);
    expect(helpText().join('\n')).toContain('end turn');
  });

  it('splitLine splits on ";" and leaves a paste whole', () => {
    expect(splitLine('a used B on c; c hp 5 ;end turn')).toEqual(['a used B on c', 'c hp 5', 'end turn']);
    expect(splitLine('lead A, B')).toEqual(['lead A, B']);
    expect(splitLine('team X;Y\n- Z')).toEqual(['team X;Y\n- Z']);
    expect(splitLine('  ')).toEqual(['  ']);
  });
});

describe('implied effects', () => {
  const ofKind = (r: {events: BattleEvent[]}) => r.events.slice(1);
  /** [move, user, setup that makes it already up, the added event] */
  const FIELD: [string, string, string | undefined, Record<string, unknown>][] = [
    ['Tailwind', 'Whimsicott', 'tailwind me', {type: 'FieldChanged', kind: 'tailwind', side: 'me', value: true, by: {side: 'me', species: 'Whimsicott'}}],
    ['Reflect', 'Whimsicott', 'reflect me', {kind: 'reflect', side: 'me', value: true}],
    ['Light Screen', 'Whimsicott', 'light screen me', {kind: 'lightscreen', side: 'me', value: true}],
    ['Sunny Day', 'Whimsicott', 'weather sun', {kind: 'weather', value: 'sun'}],
    ['Rain Dance', 'Whimsicott', 'weather rain', {kind: 'weather', value: 'rain'}],
    ['Sandstorm', 'Whimsicott', 'weather sand', {kind: 'weather', value: 'sand'}],
    ['Snowscape', 'Whimsicott', 'weather snow', {kind: 'weather', value: 'snow'}],
    ['Electric Terrain', 'Whimsicott', 'terrain electric', {kind: 'terrain', value: 'electric'}],
    ['Grassy Terrain', 'Whimsicott', 'terrain grassy', {kind: 'terrain', value: 'grassy'}],
    ['Gravity', 'Whimsicott', 'gravity on', {kind: 'gravity', value: true}],
    ['Stealth Rock', 'Garchomp', 'stealth rock me', {kind: 'stealthrock', side: 'me', value: true}],
    ['Sticky Web', 'Garchomp', 'sticky web me', {kind: 'stickyweb', side: 'me', value: true}],
    ['Spikes', 'Garchomp', 'spikes me 3', {kind: 'spikes', side: 'me', value: 1}],
    ['Toxic Spikes', 'Garchomp', 'toxic spikes me 2', {kind: 'toxicspikes', side: 'me', value: 1}],
  ];
  it.each(FIELD)('%s: added, not added when already up, not added when it failed', (move, user, setup, added) => {
    const r = parseCommand(`${user} used ${move}`, S);
    expect(r.events[0]).toMatchObject({type: 'MoveUsed', move});
    expect(ofKind(r)).toMatchObject([added]);
    if (setup) {
      const again = parseCommand(`${user} used ${move}`, run(S, setup));
      expect(again.events).toHaveLength(1);
      expect(again.warnings.map(w => w.code)).toContain('NoEffect');
    }
    expect(parseCommand(`${user} used ${move} failed`, S).events).toHaveLength(1);
  });

  it('the echo names the effect', () => {
    expect(parseCommand('Whimsicott used Tailwind', S).echo).toBe('Whimsicott (me) used Tailwind; my Tailwind up');
  });

  it('a hazard stacks one layer each time', () => {
    expect(ofKind(parseCommand('Garchomp used Spikes', run(S, 'spikes me 1')))).toMatchObject([{value: 2}]);
  });

  it.each(['Trick Room', 'Magic Room', 'Wonder Room'])('%s toggles: used while up, it ends', move => {
    const key = move === 'Trick Room' ? 'trickRoom' : move === 'Magic Room' ? 'magicRoom' : 'wonderRoom';
    const up = run(S, `Whimsicott used ${move}`);
    expect(up.field[key]).toBeDefined();
    const down = parseCommand(`Garchomp used ${move}`, up);
    expect(down.echo).toContain(`${move} ends`);
    expect(run(up, `Garchomp used ${move}`).field[key]).toBeUndefined();
    expect(parseCommand(`Garchomp used ${move} failed`, up).events).toHaveLength(1);
  });

  it('typing "trickroom on" after the move keeps Trick Room up, and "tailwind me" keeps its timer', () => {
    const s = run(S, 'Whimsicott used Trick Room', 'trickroom on', 'Whimsicott used Tailwind', 'end turn', 'tailwind me');
    expect(s.field.trickRoom?.turnsLeft).toBe(4);
    expect(s.field.sides.me.tailwind?.turnsLeft).toBe(3);
  });

  it('Aurora Veil only in snow', () => {
    expect(parseCommand('Whimsicott used Aurora Veil', S).events).toHaveLength(1);
    expect(parseCommand('Whimsicott used Aurora Veil', S).warnings[0].message).toContain('snow');
    const snow = run(S, 'weather snow');
    expect(ofKind(parseCommand('Whimsicott used Aurora Veil', snow))).toMatchObject([{kind: 'auroraveil', side: 'me'}]);
    expect(parseCommand('Whimsicott used Aurora Veil', run(snow, 'aurora veil me')).events).toHaveLength(1);
    expect(parseCommand('Whimsicott used Aurora Veil failed', snow).events).toHaveLength(1);
  });

  it('a stat raise on the user of a status move, with a note at the limit', () => {
    const r = parseCommand('Garchomp used Swords Dance', S);
    expect(ofKind(r)).toMatchObject([{type: 'StatChanged', side: 'opp', species: 'Garchomp', stat: 'atk', delta: 2}]);
    expect(r.echo).toContain('atk +2');
    expect(parseCommand('Garchomp used Swords Dance', run(S, 'Garchomp atk +6')).events).toHaveLength(1);
    expect(parseCommand('Garchomp used Swords Dance failed', S).events).toHaveLength(1);
    expect(ofKind(parseCommand('Garchomp used Growth', run(S, 'weather sun')))).toMatchObject([{stat: 'atk', delta: 2}, {stat: 'spa', delta: 2}]);
  });

  it('with Contrary known, a raise is a reminder and no event', () => {
    const r = parseCommand('Garchomp used Swords Dance', run(S, 'Garchomp ability Contrary'));
    expect(r.events).toHaveLength(1);
    expect(r.reminders).toEqual([expect.stringContaining('opp Garchomp atk -2')]);
  });

  it('a move on a mon that is not on the field has no effects', () => {
    const r = parseCommand('Sneasler used Swords Dance', S);
    expect(r.events).toHaveLength(1);
  });

  it('a move that is used with a Mega checks the weather after the Mega', () => {
    const r = parseCommand('my Charizard used Sunny Day mega', run(S, 'switch my Charizard in for Whimsicott'));
    expect(r.events.map(e => e.type)).toEqual(['FormeChanged', 'MoveUsed']);
  });

  it('my Mega holder stays in its base forme until it Mega Evolves', () => {
    for (const first of [['lead Charizard, Kingambit'], ['lead Whimsicott, Kingambit', 'switch my Charizard in for Whimsicott']]) {
      const s = run(empty, ...first);
      const zard = () => s.sides.me.team[1];
      expect(zard().form, first.join()).toBe('Charizard');
      expect(s.field.weather, first.join()).toBeUndefined();
      const after = run(s, 'opp lead Garchomp, Incineroar', 'my Charizard used Protect');
      expect(after.sides.me.team[1].form).toBe('Charizard');
      const mega = run(s, 'opp lead Garchomp, Incineroar', 'my Charizard used Protect mega');
      expect(mega.sides.me.team[1].form).toBeUndefined();
      expect(mega.field.weather?.name).toBe('Sun');
    }
  });

  it.each([
    ['Whimsicott used Encore on Garchomp', 'Garchomp used Earthquake', '"opp Garchomp encored Earthquake"'],
    ['Whimsicott used Taunt on Garchomp', '', '"opp Garchomp taunted"'],
    ['Garchomp used Will-O-Wisp on Kingambit', '', '"my Kingambit burned"'],
    ['Garchomp used Thunder Wave on Whimsicott', '', '"my Whimsicott paralyzed"'],
    ['Whimsicott used Charm on Garchomp', '', '"opp Garchomp atk -2"'],
    ['Whimsicott used Moonblast on Garchomp', '', '"opp Garchomp spa -1"'],
    ['Garchomp used Rock Slide', '', undefined],
    ['Whimsicott used Icy Wind', '', '"opp Garchomp spe -1; opp Incineroar spe -1"'],
    ['my Kingambit used Iron Head on opp Garchomp', '', undefined],
    ['my Kingambit used Low Kick on Garchomp', '', undefined],
    ['Garchomp used Draco Meteor on Whimsicott', '', '"opp Garchomp spa -2"'],
    ['Garchomp used Knock Off on Whimsicott', '', '"my Whimsicott item Focus Sash used"'],
    ['Whimsicott used Defog on Garchomp', 'reflect opp', '"reflect opp off"'],
    ['Whimsicott used Haze', 'Garchomp atk +2', '"opp Garchomp atk -2"'],
  ])('%s gives a reminder, never an event', (move, before, text) => {
    const st = before ? run(S, before) : S;
    const r = parseCommand(move, st);
    expect(r.events).toHaveLength(1);
    expect(r.reminders.length).toBeLessThanOrEqual(1);
    if (text) expect(r.reminders[0]).toContain(text);
  });

  it('a reminder command parses', () => {
    const r = parseCommand('Whimsicott used Icy Wind', S);
    const quoted = /"(.+)"/.exec(r.reminders[0])![1];
    run(S, ...splitLine(quoted));
  });

  it('Intimidate on entry is a reminder', () => {
    const r = parseCommand('opp lead Garchomp, Incineroar', run(empty, 'lead Whimsicott, Kingambit'));
    expect(r.events).toHaveLength(2);
    // Kingambit has Defiant: one down and two up.
    expect(r.reminders).toEqual([expect.stringContaining('"my Whimsicott atk -1; my Kingambit atk +1" (Kingambit has Defiant)')]);
  });

  it('a stat drop reminder knows the ability of the target', () => {
    const drop = (ability: string) => parseCommand('opp Garchomp used Icy Wind', run(S, `my Whimsicott ability ${ability}`)).reminders[0];
    expect(drop('Clear Body')).not.toContain('my Whimsicott');
    expect(drop('Competitive')).toContain('my Whimsicott spa +2; my Whimsicott spe -1');
    expect(drop('Contrary')).toContain('my Whimsicott spe +1');
  });

  it('"mega" may stand after the move, before the target, or in the printed form', () => {
    for (const text of ['what if Whimsicott Moonblast mega Garchomp', 'what if Whimsicott: Moonblast (Mega) → Garchomp', 'what if Whimsicott mega Moonblast Garchomp']) {
      const c = parseCommand(text, S).command;
      expect(c?.kind === 'whatIf' && c.play.real.find(Boolean), text).toMatchObject({move: 'Moonblast', mega: true, target: {kind: 'foe', slot: 0}});
    }
  });

  it('Magic Bounce turns a hazard into a reminder', () => {
    const r = parseCommand('Garchomp used Stealth Rock', run(S, 'Whimsicott ability Magic Bounce'));
    expect(r.events).toHaveLength(1);
    expect(r.reminders[0]).toContain('Magic Bounce');
  });
});

describe('fuzz: the new words never throw', () => {
  it('random mixes of the new words give valid events', () => {
    let seed = 1;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const W = ['my', 'opp', 'Garchomp', 'Whimsicott', 'Kingambit', 'burned', 'is', 'asleep', 'atk', 'spe', '+2', '-1', '+9', 'item', 'ability', 'used', 'Sitrus Berry',
      'Rough Skin', 'tailwind', 'spikes', 'toxic', 'stealth', 'rock', 'me', 'off', 'on', '2', '9', 'gravity', 'magic', 'room', 'taunted', 'encored', 'perish', 'substitute',
      'hp', '80/135', '50', 'crit', 'from', 'lead', 'help', ';', 'Tailwind', 'Swords Dance', 'Trick Room', 'failed', 'mega'];
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({length: 1 + Math.floor(rnd() * 6)}, () => W[Math.floor(rnd() * W.length)]).join(' ');
      for (const part of splitLine(text)) {
        const r = parseCommand(part, rnd() < 0.8 ? S : undefined);
        expect(r.warnings.map(w => w.code), text).not.toContain('ParseFailed');
        expect(r.warnings.map(w => w.code), text).not.toContain('InvalidEvent');
        for (const e of r.events) expect(validateEvent(e).ok, text).toBe(true);
      }
    }
  });
});
