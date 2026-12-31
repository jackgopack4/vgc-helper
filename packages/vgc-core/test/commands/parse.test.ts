import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {initBattle, matchJoint, observeAll, parseCommand, parsePaste, resolveName, validateEvent, editDistance, type BattleEvent, type BattleState} from '../../src';

const paste = readFileSync(resolve(__dirname, '../../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
const mySets = parsePaste(paste).sets; // Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago
const OPP = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];
const ev = (e: Record<string, unknown>) => ({source: 'cli', confidence: 1, ...e}) as BattleEvent;

/** Whimsicott and Kingambit lead against Garchomp and Incineroar. */
function board(): BattleState {
  const r = observeAll(initBattle({me: mySets, opp: OPP}), [
    ev({type: 'SwitchedIn', side: 'me', species: 'Whimsicott'}), ev({type: 'SwitchedIn', side: 'me', species: 'Kingambit'}),
    ev({type: 'SwitchedIn', side: 'opp', species: 'Garchomp'}), ev({type: 'SwitchedIn', side: 'opp', species: 'Incineroar'}),
  ]);
  expect(r.error).toBeUndefined();
  return r.state;
}
const S = board();
const codes = (r: {warnings: {code: string}[]}) => r.warnings.map(w => w.code);
/** One event, valid, and the parser said nothing. */
function one(text: string, state: BattleState | undefined = S): BattleEvent {
  const r = parseCommand(text, state);
  expect(r.warnings).toEqual([]);
  expect(r.events).toHaveLength(1);
  expect(validateEvent(r.events[0]).ok).toBe(true);
  return r.events[0];
}

describe('parseCommand: setup', () => {
  it('team parses a paste into a command', () => {
    const r = parseCommand(`team ${paste}`);
    expect(r.command?.kind).toBe('team');
    if (r.command?.kind === 'team') expect(r.command.sets.map(s => s.species)).toEqual(mySets.map(s => s.species));
    expect(r.events).toEqual([]);
    expect(r.echo).toContain('Whimsicott');
  });
  it('team with no paste, or an illegal one, gives no command', () => {
    expect(codes(parseCommand('team'))).toEqual(['MissingArg']);
    const r = parseCommand('team Koraidon @ Choice Scarf\nAbility: Orichalcum Pulse\n- Collision Course');
    expect(r.command).toBeUndefined();
    expect(codes(r)).toContain('IllegalSpecies');
  });
  it('opp gives OpponentTeamSeen, with or without a state', () => {
    for (const st of [undefined, S]) {
      expect(one('opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit', st)).toMatchObject({type: 'OpponentTeamSeen', species: OPP});
    }
    expect(one('opp garchomp')).toMatchObject({species: ['Garchomp']});
  });
  it('opp rejects more than six', () => {
    const r = parseCommand('opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit, Sneasler');
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['TooMany']);
  });
  it('oppsheet gives OpponentSheetSeen, and drops the stat-point lines with a warning', () => {
    const sheet = 'Garchomp @ Life Orb\nAbility: Rough Skin\nJolly Nature\nEVs: 32 Atk / 32 Spe\n- Earthquake\n- Dragon Claw\n\nIncineroar @ Sitrus Berry\nAbility: Intimidate\n- Fake Out\n- Flare Blitz';
    const r = parseCommand(`oppsheet ${sheet}`);
    expect(codes(r)).toEqual(['StatPointsDropped']);
    expect(r.events).toHaveLength(1);
    const e = r.events[0];
    expect(validateEvent(e).ok).toBe(true);
    if (e.type !== 'OpponentSheetSeen') throw new Error('wrong type');
    expect(e.sheets.map(s => s.species)).toEqual(['Garchomp', 'Incineroar']);
    expect(e.sheets[0]).toEqual({species: 'Garchomp', item: 'Life Orb', ability: 'Rough Skin', nature: 'Jolly', moves: ['Earthquake', 'Dragon Claw']});
    expect(e.sheets[1]).not.toHaveProperty('nature');
  });
  it('oppsheet with no paste gives a warning', () => {
    expect(codes(parseCommand('oppsheet'))).toEqual(['MissingArg']);
  });
});

describe('parseCommand: flow', () => {
  it('preview, advise, undo and state are commands', () => {
    for (const k of ['preview', 'advise', 'undo', 'state'] as const) {
      const r = parseCommand(`  ${k.toUpperCase()}  `);
      expect(r.command).toEqual({kind: k});
      expect(r.events).toEqual([]);
      expect(r.warnings).toEqual([]);
    }
  });
  it('end turn is TurnEnded', () => {
    expect(one('end turn')).toMatchObject({type: 'TurnEnded'});
    expect(one('End   Turn')).toMatchObject({type: 'TurnEnded'});
  });
  it('brought names my four', () => {
    expect(one('brought Whimsicott, Kingambit, Sneasler, Basculegion')).toMatchObject({type: 'BroughtRevealed', side: 'me', species: ['Whimsicott', 'Kingambit', 'Sneasler', 'Basculegion']});
  });
  it('brought rejects five', () => {
    const r = parseCommand('brought Whimsicott, Kingambit, Sneasler, Basculegion, Regidrago', S);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['TooMany']);
  });
  it('lead gives two switch-ins in slots 0 and 1, with a comma or with spaces', () => {
    for (const t of ['lead Whimsicott, Kingambit', 'lead whimsicott kingambit']) {
      const r = parseCommand(t, initBattle({me: mySets, opp: OPP}));
      expect(r.warnings).toEqual([]);
      expect(r.events).toMatchObject([{type: 'SwitchedIn', side: 'me', species: 'Whimsicott', slot: 0}, {type: 'SwitchedIn', side: 'me', species: 'Kingambit', slot: 1}]);
    }
  });
  it('lead needs two different mons', () => {
    expect(codes(parseCommand('lead Whimsicott', S))).toEqual(['MissingArg']);
    expect(codes(parseCommand('lead Whimsicott, Whimsicott', S))).toEqual(['SameMon']);
  });
});

describe('parseCommand: events', () => {
  it('<mon> used <move> on <target>', () => {
    expect(one('Garchomp used Earthquake on Whimsicott')).toEqual({source: 'cli', confidence: 1, type: 'MoveUsed', side: 'opp', species: 'Garchomp', move: 'Earthquake', target: 'Whimsicott'});
  });
  it('a move with no target, and a failed Protect', () => {
    expect(one('Incineroar used Protect')).toMatchObject({type: 'MoveUsed', side: 'opp', move: 'Protect'});
    expect(one('Incineroar used Protect failed')).toMatchObject({failed: true});
  });
  it('my move gives the observed action with a foe slot', () => {
    const r = parseCommand('Whimsicott used Moonblast on Garchomp', S);
    expect(r.warnings).toEqual([]);
    expect(r.action).toEqual({kind: 'move', move: 'Moonblast', target: {kind: 'foe', slot: 0}});
    const r2 = parseCommand('Whimsicott used Moonblast on Incineroar', S);
    expect(r2.action).toEqual({kind: 'move', move: 'Moonblast', target: {kind: 'foe', slot: 1}});
  });
  it('an opponent move gives no observed action', () => {
    expect(parseCommand('Garchomp used Earthquake', S).action).toBeUndefined();
  });
  it('the action matches the joint it describes', () => {
    const r = parseCommand('Whimsicott used Moonblast on Garchomp', S);
    const joint = {key: 'k', actions: [{kind: 'move', slot: 0, move: 'Moonblast', target: {kind: 'foe', slot: 0}}, {kind: 'pass', slot: 1}]} as any;
    expect(matchJoint([r.action, undefined], joint)).toBe(true);
    expect(matchJoint([{...r.action!, target: {kind: 'foe', slot: 1}} as any, undefined], joint)).toBe(false);
  });
  it('a target that is my own ally, and spread keywords', () => {
    expect(parseCommand('Whimsicott used Helping Hand on ally', S).action).toEqual({kind: 'move', move: 'Helping Hand', target: {kind: 'ally'}});
    expect(parseCommand('Whimsicott used Helping Hand on ally', S).events[0]).toMatchObject({target: 'Kingambit'});
    expect(parseCommand('Garchomp used Earthquake on all', S).events[0]).not.toHaveProperty('target');
    expect(parseCommand('Whimsicott used Moonblast on foes', S).action).toMatchObject({target: {kind: 'spreadFoes'}});
  });
  it('marks a target on the user\'s own side', () => {
    expect(one('Incineroar used Helping Hand on ally')).toMatchObject({target: 'Garchomp', targetAlly: true});
    expect(one('Whimsicott used Helping Hand on my Kingambit')).toMatchObject({target: 'Kingambit', targetAlly: true});
    expect(one('Whimsicott used Moonblast on Garchomp')).not.toHaveProperty('targetAlly');
  });
  it('a side prefix settles a name that is on both teams', () => {
    const r = parseCommand('my Kingambit used Sucker Punch on opp Incineroar', S);
    expect(r.warnings).toEqual([]);
    expect(r.events[0]).toMatchObject({side: 'me', species: 'Kingambit', target: 'Incineroar'});
    expect(r.action).toMatchObject({kind: 'move', move: 'Sucker Punch', target: {kind: 'foe', slot: 1}});
  });
  it('<mon> hp <n>%', () => {
    expect(one('Garchomp hp 55%')).toMatchObject({type: 'HpChanged', side: 'opp', species: 'Garchomp', hpPct: 55});
    expect(one('Whimsicott hp 0')).toMatchObject({side: 'me', hpPct: 0});
    expect(codes(parseCommand('Garchomp hp 150%', S))).toEqual(['BadNumber']);
  });
  it('<mon> fainted', () => {
    expect(one('Garchomp fainted')).toMatchObject({type: 'Fainted', side: 'opp', species: 'Garchomp'});
    expect(one('whimsicott faints')).toMatchObject({type: 'Fainted', side: 'me'});
  });
  it('switch <mon> in for <mon>, and the observed action for my side', () => {
    const r = parseCommand('switch Sneasler in for Whimsicott', S);
    expect(r.warnings).toEqual([]);
    expect(r.events[0]).toMatchObject({type: 'SwitchedIn', side: 'me', species: 'Sneasler', replaces: 'Whimsicott'});
    expect(r.action).toEqual({kind: 'switch', to: 3});
    const o = parseCommand('switch Dragonite in for Garchomp', S);
    expect(o.events[0]).toMatchObject({side: 'opp', species: 'Dragonite', replaces: 'Garchomp'});
    expect(o.action).toBeUndefined();
    expect(one('switch Dragonite in')).toMatchObject({species: 'Dragonite'});
  });
  it('switching in for a mon on the other side is refused', () => {
    const r = parseCommand('switch Sneasler in for opp Garchomp', S);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['WrongSide']);
  });
  it('<mon> mega gives FormeChanged', () => {
    expect(one('opp Charizard mega y')).toMatchObject({type: 'FormeChanged', side: 'opp', species: 'Charizard', forme: 'Charizard-Mega-Y'});
    expect(one('opp Charizard mega x')).toMatchObject({forme: 'Charizard-Mega-X'});
    expect(one('opp Staraptor mega')).toMatchObject({forme: 'Staraptor-Mega'});
    expect(one('my Charizard mega')).toMatchObject({side: 'me', forme: 'Charizard-Mega-Y'});
  });
  it('a Mega with two formes needs x or y', () => {
    const r = parseCommand('opp Charizard mega', S);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['AmbiguousMega']);
    expect(r.warnings[0].message).toContain('Charizard-Mega-X');
    expect(r.warnings[0].message).toContain('Charizard-Mega-Y');
  });
  it('a move with "mega" sets the flag on my action, and gives FormeChanged first', () => {
    const r = parseCommand('my Charizard used Heat Wave mega', S);
    expect(r.events.map(e => e.type)).toEqual(['FormeChanged', 'MoveUsed']);
    expect(r.action).toMatchObject({kind: 'move', move: 'Heat Wave', mega: true});
  });
  it('weather and trick room', () => {
    expect(one('weather rain')).toMatchObject({type: 'FieldChanged', kind: 'weather', value: 'rain'});
    expect(one('weather clear')).toMatchObject({kind: 'weather', value: 'none'});
    expect(one('trickroom on')).toMatchObject({kind: 'trickroom', value: true});
    expect(one('trick room off')).toMatchObject({kind: 'trickroom', value: false});
    expect(codes(parseCommand('weather fog', S))).toEqual(['BadSyntax']);
    expect(codes(parseCommand('trickroom maybe', S))).toEqual(['BadSyntax']);
  });
  it('the echo shows the parsed event', () => {
    expect(parseCommand('garchom used earthquak on whimsicot', S).echo).toBe('Garchomp (opp) used Earthquake on Whimsicott');
    expect(parseCommand('nonsense', S).echo).toBe('');
  });
  it('events from a command run through observeAll with no error', () => {
    const lines = ['Garchomp used Earthquake on Whimsicott', 'Whimsicott hp 60%', 'Whimsicott used Moonblast on Garchomp', 'Garchomp hp 70%', 'weather rain', 'trickroom on', 'end turn',
      'switch Dragonite in for Garchomp', 'opp Dragonite hp 90%', 'Whimsicott fainted'];
    let st = S;
    for (const l of lines) {
      const r = parseCommand(l, st);
      expect(r.warnings, l).toEqual([]);
      const a = observeAll(st, r.events);
      expect(a.error, l).toBeUndefined();
      st = a.state;
    }
    expect(st.sides.me.team[0].fainted).toBe(true);
  });
});

describe('parseCommand: names', () => {
  it('a typo is corrected, the echo shows the fix, and a warning says so', () => {
    const r = parseCommand('garchmop used earthquak on whimsicot', S);
    expect(codes(r)).toEqual(['NameGuessed', 'NameGuessed', 'NameGuessed']);
    expect(r.events[0]).toMatchObject({species: 'Garchomp', move: 'Earthquake', target: 'Whimsicott'});
    expect(r.echo).toContain('Garchomp');
  });
  it('a prefix of one name is accepted', () => {
    expect(parseCommand('opp Garch', undefined).events[0]).toMatchObject({species: ['Garchomp']});
  });
  it('two close matches give a warning that names both, and no event', () => {
    const r = parseCommand('opp Gar', undefined);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['AmbiguousName']);
    expect(r.warnings[0].message).toContain('Garchomp');
    expect(r.warnings[0].message).toMatch(/Gardevoir|Garbodor|Garganacl/);
    const m = parseCommand('Garchomp used Ice', S);
    expect(m.events).toEqual([]);
    expect(codes(m)).toEqual(['AmbiguousName']);
    expect(m.warnings[0].message).toContain('Ice Beam');
  });
  it('an unknown name gives a warning and no event', () => {
    expect(codes(parseCommand('opp Garchomp, Xyzzyplugh'))).toEqual(['UnknownName']);
    expect(codes(parseCommand('Garchomp used Zzzzqqxx', S))).toEqual(['UnknownName']);
    const r = parseCommand('Zzzyx hp 50%', S);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['UnknownName']);
  });
  it('a real species that is not in the battle is reported as such', () => {
    const r = parseCommand('Sylveon hp 50%', S);
    expect(codes(r)).toEqual(['NotInBattle']);
  });
  it('a name on both teams needs a side', () => {
    const r = parseCommand('Kingambit hp 50%', S);
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['AmbiguousSide']);
    expect(r.warnings[0].message).toContain('my Kingambit');
  });
  it('a Mega name resolves through the alias table', () => {
    for (const n of ['Mega Charizard Y', 'Charizard-Mega-Y', 'charizardmegay', 'mega charizard y']) expect(resolveName('species', n)).toMatchObject({ok: true, name: 'Charizard-Mega-Y', guessed: false});
    expect(resolveName('species', 'Mega Staraptor')).toMatchObject({ok: true, name: 'Staraptor-Mega'});
  });
  it('the known moves of the mon settle a close call', () => {
    const r = parseCommand('Whimsicott used Moonbla', S);
    expect(r.events[0]).toMatchObject({move: 'Moonblast'});
  });
  it('a command about a mon in play needs a state', () => {
    const r = parseCommand('Garchomp hp 50%');
    expect(r.events).toEqual([]);
    expect(codes(r)).toEqual(['NoState']);
  });
  it('an unknown command, an empty one, and non-string input give warnings', () => {
    expect(codes(parseCommand('dance', S))).toEqual(['UnknownCommand']);
    expect(codes(parseCommand('   ', S))).toEqual(['EmptyCommand']);
    expect(codes(parseCommand(undefined as unknown as string, S))).toEqual(['EmptyCommand']);
  });
});

describe('editDistance', () => {
  it('counts a swap of neighbors as one edit', () => {
    expect(editDistance('garchmop', 'garchomp')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('abc', 'abc')).toBe(0);
  });
});

/** Seeded PRNG for the fuzz test (mulberry32). It lives here, not in src: the core has no randomness. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('parseCommand: fuzz', () => {
  const WORDS = ['team', 'opp', 'oppsheet', 'brought', 'lead', 'switch', 'in', 'for', 'used', 'uses', 'on', 'at', 'hp', 'fainted', 'mega', 'x', 'y', 'weather', 'rain', 'trickroom', 'trick', 'room', 'on', 'off',
    'end', 'turn', 'undo', 'state', 'advise', 'preview', 'my', 'foe', 'ally', 'all', 'foes', 'failed', '%', ',', '&', 'and', '(mega)', '→', '->',
    'Garchomp', 'Incineroar', 'Whimsicott', 'Kingambit', 'Charizard', 'Mr. Rime', 'Earthquake', 'Protect', 'Moonblast', 'Ice', 'Gar', '55', '-5', '100', '1e9', 'NaN', '0',
    '\n', '\t', '  ', '', '__proto__', 'constructor', 'toString', '\u0000', '😀', 'İ', 'ß'];
  const ALPHA = 'abcdefghijklmnopqrstuvwxyz ABCXYZ0123456789,.%&-()[]{}@/\\:;\'"!?\n\t\u00e9\u4e2d\ud83d';
  it('2,000 random strings never throw and never give an invalid event', () => {
    const rnd = prng(20261230);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
    const states: (BattleState | undefined)[] = [undefined, S, initBattle({me: mySets, opp: OPP})];
    let produced = 0;
    for (let i = 0; i < 2000; i++) {
      let text = '';
      if (rnd() < 0.35) {
        // A real command shape, with random names and a random mutation, so the parser's inner paths run.
        const mon = () => pick(['Garchomp', 'Whimsicott', 'Kingambit', 'Charizard', 'my Kingambit', 'opp Incineroar', 'garchmop', 'Gar', 'Zzz']);
        const mv = () => pick(['Earthquake', 'Protect', 'Moonblast', 'Heat Wave mega', 'Ice', 'earthquak', 'Zzz']);
        text = pick([
          () => `${mon()} used ${mv()} on ${mon()}`, () => `${mon()} used ${mv()}`, () => `${mon()} hp ${pick(['50', '0', '101', '-3', '12.5%'])}`,
          () => `${mon()} fainted`, () => `switch ${mon()} in for ${mon()}`, () => `${mon()} mega ${pick(['', 'x', 'y'])}`, () => `lead ${mon()} ${mon()}`,
          () => `brought ${mon()}, ${mon()}, ${mon()}`, () => `opp ${mon()}, ${mon()}`, () => `weather ${pick(['rain', 'fog'])}`,
        ])();
        if (rnd() < 0.3 && text.length) { const k = Math.floor(rnd() * text.length); text = text.slice(0, k) + pick([...ALPHA]) + text.slice(k + 1); }
      } else if (rnd() < 0.7) {
        const n = 1 + Math.floor(rnd() * 8);
        text = Array.from({length: n}, () => pick(WORDS)).join(rnd() < 0.9 ? ' ' : '');
      } else {
        const n = Math.floor(rnd() * 60);
        text = Array.from({length: n}, () => pick([...ALPHA])).join('');
      }
      const st = pick(states);
      const r = parseCommand(text, st);
      expect(r.warnings.map(w => w.code), JSON.stringify(text)).not.toContain('ParseFailed');
      expect(r.warnings.map(w => w.code), JSON.stringify(text)).not.toContain('InvalidEvent');
      for (const e of r.events) expect(validateEvent(e).ok, JSON.stringify(text)).toBe(true);
      expect(Array.isArray(r.warnings) && typeof r.echo === 'string').toBe(true);
      if (r.events.length) produced++;
    }
    expect(produced).toBeGreaterThan(20); // the generator reaches real commands, not only garbage
  });
  it('non-string and hostile inputs never throw', () => {
    for (const x of [null, undefined, 42, {}, [], 'x'.repeat(300000), 'used '.repeat(5000), '\u0000'.repeat(100)]) {
      expect(() => parseCommand(x as unknown as string, S)).not.toThrow();
    }
  });
});
