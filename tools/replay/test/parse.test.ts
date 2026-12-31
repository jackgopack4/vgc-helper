import {describe, it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {initBattle, observeAll, validateEvent, type BattleEvent} from '../../../packages/vgc-core/src';
import {parseHp, parseReplay, warningCounts, type ParsedReplay, type Player} from '../parse';

const read = (n: string) => readFileSync(resolve(__dirname, n), 'utf8');
const DOUBLES = read('synthetic-doubles.log');
const EFFECTS = read('synthetic-effects.log');
const ODD = read('synthetic-odd.log');

const doubles = parseReplay(DOUBLES, {id: 'synthetic-doubles'});
const effects = parseReplay(EFFECTS);
const odd = parseReplay(ODD);

const turn = (r: ParsedReplay, n: number) => r.turns.find(t => t.n === n)!;
const view = (r: ParsedReplay, v: Player, n?: number): BattleEvent[] =>
  (n === undefined ? r.turns : r.turns.filter(t => t.n === n)).flatMap(t => (v === 'p1' ? t.events.p1View : t.events.p2View));
const of = <T extends BattleEvent['type']>(evs: BattleEvent[], type: T) => evs.filter((e): e is Extract<BattleEvent, {type: T}> => e.type === type);

describe('parseHp', () => {
  it('reads N/100 with the y, r and g suffixes and a status', () => {
    expect(parseHp('100/100')).toEqual({pct: 100, status: undefined, fainted: false});
    expect(parseHp('50/100g')?.pct).toBe(50);
    expect(parseHp('48/100y')?.pct).toBe(48);
    expect(parseHp('20/100r')?.pct).toBe(20);
    expect(parseHp('88/100 par')).toEqual({pct: 88, status: 'par', fainted: false});
    expect(parseHp('0 fnt')).toEqual({pct: 0, status: 'fnt', fainted: true});
  });
  it('is undefined for text that is not an HP', () => {
    expect(parseHp('weird hp')).toBeUndefined();
    expect(parseHp('')).toBeUndefined();
    expect(parseHp(undefined)).toBeUndefined();
    expect(parseHp('5/0')).toBeUndefined();
  });
});

describe('header, preview, leads, sheets', () => {
  it('reads id, format, players, winner, preview and leads', () => {
    expect(doubles.id).toBe('synthetic-doubles');
    expect(doubles.format).toBe('[Gen 9 Champions] VGC 2026 Reg M-D');
    expect(doubles.players).toEqual({p1: 'p1', p2: 'p2'});
    expect(doubles.winner).toBe('p1');
    expect(doubles.preview.p1).toEqual(['Charizard', 'Whimsicott', 'Kingambit', 'Sneasler', 'Basculegion', 'Garchomp']);
    expect(doubles.preview.p2).toHaveLength(6);
    expect(doubles.leads).toEqual({p1: ['Charizard', 'Whimsicott'], p2: ['Incineroar', 'Dragonite']});
    expect(doubles.turns.map(t => t.n)).toEqual([0, 1, 2, 3]);
  });
  it('unpacks the showteam into sets with stat points, and an opponent sheet without any', () => {
    const s = doubles.sheets!;
    expect(s.p1.sets.map(x => x.species)).toEqual(['Charizard', 'Whimsicott', 'Kingambit', 'Sneasler', 'Basculegion', 'Garchomp']);
    expect(s.p1.sets[0]).toMatchObject({item: 'Charizardite Y', ability: 'Blaze', nature: 'Timid', level: 50, moves: ['Heat Wave', 'Protect', 'Solar Beam', 'Air Slash']});
    expect(s.p1.choices).toHaveLength(6);
    for (const x of [...s.p1.sets, ...s.p2.sets]) {
      const sp = Object.values(x.statPoints);
      expect(sp.every(n => n >= 0 && n <= 32)).toBe(true);
      expect(sp.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(66);
    }
    expect(Object.keys(s.p2.opp[0]).sort()).toEqual(['ability', 'item', 'moves', 'nature', 'species']);
  });
  it('the archetype rule picks fast for Timid and Jolly, bulky for Adamant, trick room for Brave', () => {
    const r = parseReplay(DOUBLES, {spRule: 'archetype'});
    expect(r.sheets!.p1.choices.map(c => [c.source, c.tag])).toEqual([
      ['archetype', 'fast'], ['archetype', 'fast'], ['archetype', 'bulky'], ['archetype', 'fast'], ['archetype', 'bulky'], ['archetype', 'fast'],
    ]);
    expect(r.sheets!.p2.choices[3].tag).toBe('trickroom');
  });
  it('is clean: no warnings on the doubles fragment', () => {
    expect(doubles.warnings).toEqual([]);
  });
});

describe('each event carries source replay, confidence 1, and passes validateEvent', () => {
  for (const [name, r] of [['doubles', doubles], ['effects', effects], ['odd', odd]] as const) {
    it(name, () => {
      let n = 0;
      for (const v of ['p1', 'p2'] as const) {
        for (const e of view(r, v)) {
          n++;
          expect(e.source).toBe('replay');
          expect(e.confidence).toBe(1);
          expect(validateEvent(e).ok, JSON.stringify(e)).toBe(true);
        }
      }
      expect(n).toBeGreaterThan(10);
    });
  }
});

describe('the doubles fragment folds through observeAll in both views', () => {
  it.each(['p1', 'p2'] as const)('%s view', v => {
    const sets = doubles.sheets![v].sets;
    const state = initBattle({me: sets});
    const r = observeAll(state, view(doubles, v), {infer: {hpRounding: 'floor'}});
    expect(r.error).toBeUndefined();
    expect(r.state.sides.me.team.length).toBe(6);
  });
});

describe('rows of the log-line table', () => {
  it('switch: SwitchedIn with the slot, replaces, and HP and status', () => {
    const t0 = of(view(doubles, 'p1', 0), 'SwitchedIn');
    expect(t0.map(e => [e.side, e.species, e.slot])).toEqual([['me', 'Charizard', 0], ['me', 'Whimsicott', 1], ['opp', 'Incineroar', 0], ['opp', 'Dragonite', 1]]);
    expect(t0.every(e => e.replaces === undefined)).toBe(true);
    const sw = of(view(doubles, 'p1', 2), 'SwitchedIn')[0];
    expect(sw).toMatchObject({side: 'me', species: 'Garchomp', slot: 1, replaces: 'Whimsicott'});
    const hp = view(odd, 'p1', 0);
    expect(of(hp, 'HpChanged')).toContainEqual(expect.objectContaining({side: 'opp', species: 'Dragonite', hpPct: 88}));
    expect(of(hp, 'StatusChanged')).toContainEqual(expect.objectContaining({side: 'opp', species: 'Dragonite', status: 'par'}));
  });
  it('the two views swap me and opp', () => {
    const a = of(view(doubles, 'p1', 0), 'SwitchedIn').map(e => e.side);
    const b = of(view(doubles, 'p2', 0), 'SwitchedIn').map(e => e.side);
    expect(a).toEqual(['me', 'me', 'opp', 'opp']);
    expect(b).toEqual(['opp', 'opp', 'me', 'me']);
    expect(of(view(doubles, 'p1', 0), 'OpponentTeamSeen')[0].species).toEqual(doubles.preview.p2);
    expect(of(view(doubles, 'p2', 0), 'OpponentTeamSeen')[0].species).toEqual(doubles.preview.p1);
    expect(of(view(doubles, 'p1', 0), 'OpponentSheetSeen')[0].sheets).toEqual(doubles.sheets!.p2.opp);
  });
  it('move: MoveUsed with the target species, and none for a spread move', () => {
    const t1 = of(view(doubles, 'p1', 1), 'MoveUsed');
    expect(t1.find(e => e.move === 'Extreme Speed')).toMatchObject({side: 'opp', species: 'Dragonite', target: 'Charizard-Mega-Y'});
    const hw = t1.find(e => e.move === 'Heat Wave')!;
    expect(hw.species).toBe('Charizard-Mega-Y');
    expect(hw.target).toBeUndefined();
  });
  it('move: a locked move is the slot choice, a called move gives a MoveUsed but no observed action', () => {
    expect(turn(effects, 1).observed.p2.slots[1]).toMatchObject({kind: 'move', move: 'Outrage'});
    const called = parseReplay(EFFECTS.replace('|[from]lockedmove', '|[from] move: Sleep Talk'));
    expect(of(view(called, 'p1', 1), 'MoveUsed').some(e => e.move === 'Outrage')).toBe(true);
    expect(turn(called, 1).actions.p2.find(a => a.move === 'Outrage')?.choice).toBe(false);
    expect(turn(called, 1).observed.p2.slots[1]).toBeUndefined();
  });
  it('move: [still] with -prepare gives a twoturn volatile, and the move is the choice', () => {
    const v = of(view(effects, 'p1', 1), 'VolatileChanged').find(e => e.volatile === 'twoturn')!;
    expect(v).toMatchObject({side: 'me', species: 'Charizard', value: 'Solar Beam'});
    expect(turn(effects, 1).observed.p1.slots[0]).toMatchObject({kind: 'move', move: 'Solar Beam'});
  });
  it('move: a Protect right before -fail is marked failed, in both views; a Protect with no -fail is not', () => {
    for (const v of ['p1', 'p2'] as const) {
      const p = of(view(doubles, v, 1), 'MoveUsed').find(e => e.move === 'Protect')!;
      expect(p.failed).toBe(true);
    }
    const z = of(view(doubles, 'p1', 3), 'MoveUsed').find(e => e.move === 'Protect')!;
    expect(z.failed).toBe(true);
    const odd2 = of(view(odd, 'p1', 2), 'MoveUsed').find(e => e.move === 'Protect')!;
    expect(odd2.failed).toBeUndefined();
  });
  it('cant: no event, the action is recorded with its reason, and the slot is not observed', () => {
    const t3 = turn(doubles, 3);
    expect(t3.actions.p2.find(a => a.kind === 'cant')).toMatchObject({slot: 1, reason: 'par', choice: false});
    expect(t3.observed.p2.slots[1]).toBeUndefined();
    expect(t3.observed.p2.complete).toBe('partial');
  });
  it('-damage, -heal, -sethp: HpChanged with the suffix stripped and from set', () => {
    const t = view(doubles, 'p1');
    expect(of(t, 'HpChanged')).toContainEqual(expect.objectContaining({side: 'opp', species: 'Dragonite', hpPct: 48}));
    expect(of(t, 'HpChanged')).toContainEqual(expect.objectContaining({side: 'opp', species: 'Incineroar', hpPct: 1, from: 'Recoil'}));
    expect(of(t, 'HpChanged')).toContainEqual(expect.objectContaining({side: 'me', species: 'Garchomp', hpPct: 50}));
    const e = of(view(effects, 'p1'), 'HpChanged');
    expect(e).toContainEqual(expect.objectContaining({species: 'Whimsicott', hpPct: 100, from: 'item: Leftovers'}));
    expect(e).toContainEqual(expect.objectContaining({species: 'Incineroar', hpPct: 50, from: 'move: Pain Split'}));
    expect(e).toContainEqual(expect.objectContaining({species: 'Incineroar', hpPct: 20, from: 'Sandstorm'}));
    expect(e.find(x => x.species === 'Charizard' && x.hpPct === 80)?.from).toBeUndefined();
  });
  it('-damage [from] item or ability also reveals it, the owner from [of]', () => {
    const t = view(doubles, 'p1');
    expect(of(t, 'AbilityRevealed')).toContainEqual(expect.objectContaining({side: 'me', species: 'Garchomp', ability: 'Rough Skin'}));
    expect(of(t, 'ItemRevealed')).toContainEqual(expect.objectContaining({side: 'me', species: 'Charizard-Mega-Y', item: 'Life Orb'}));
  });
  it('faint gives Fainted', () => {
    expect(of(view(doubles, 'p1', 2), 'Fainted')).toEqual([expect.objectContaining({side: 'opp', species: 'Dragonite'})]);
  });
  it('-status, -curestatus and -cureteam', () => {
    const s = of(view(effects, 'p1', 1), 'StatusChanged').map(e => [e.species, e.status]);
    expect(s).toEqual([
      ['Incineroar', 'par'], ['Incineroar', null], ['Incineroar', 'brn'], ['Dragonite', 'psn'], ['Incineroar', null], ['Dragonite', null],
    ]);
    expect(warningCounts(effects.warnings).CureTeam).toBe(1);
  });
  it('-boost, -unboost, -setboost and the clear, invert, copy and swap lines give StatChanged deltas', () => {
    const z = of(view(effects, 'p1'), 'StatChanged').filter(e => e.species === 'Charizard').map(e => `${e.stat}${e.delta > 0 ? '+' : ''}${e.delta}`);
    expect(z).toEqual(['atk-1', 'atk+2', 'spe-1', 'atk+5', 'atk-6', 'atk-6', 'spe+2', 'spe-1', 'atk+6', 'spa+3', 'spa-3']);
    const w = of(view(effects, 'p1'), 'StatChanged').filter(e => e.species === 'Whimsicott').map(e => e.delta);
    expect(w).toEqual([-1, 1]);
  });
  it('accuracy and evasion changes give a warning and no event', () => {
    expect(warningCounts(effects.warnings).UnmodeledStat).toBe(1);
  });
  it('-weather: a name, none, upkeep changes nothing, by from [of] or the last mover', () => {
    const w = of(view(effects, 'p1', 1), 'FieldChanged').filter(e => e.kind === 'weather');
    expect(w.map(e => e.value)).toEqual(['rain', 'none', 'harsh sunshine', 'none']);
    expect(w[2].by).toEqual({side: 'opp', species: 'Incineroar'});
    expect(of(view(effects, 'p2', 1), 'FieldChanged').filter(e => e.kind === 'weather')[2].by).toEqual({side: 'me', species: 'Incineroar'});
    const d = of(view(doubles, 'p1'), 'FieldChanged').filter(e => e.kind === 'weather');
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({value: 'sun', by: {side: 'me', species: 'Charizard-Mega-Y'}});
  });
  it('-fieldstart and -fieldend: rooms and terrain, an unmodeled field warns', () => {
    const f = of(view(effects, 'p1', 1), 'FieldChanged').filter(e => e.kind !== 'weather' && !e.side);
    expect(f.map(e => [e.kind, e.value])).toEqual([
      ['trickroom', true], ['trickroom', false], ['terrain', 'Electric'], ['terrain', 'none'], ['gravity', true], ['gravity', false],
    ]);
    expect(warningCounts(effects.warnings).UnmodeledField).toBe(1);
  });
  it('-sidestart and -sideend: hazards go on the side they hurt, Spikes counts layers', () => {
    const f = of(view(effects, 'p1', 1), 'FieldChanged').filter(e => e.side);
    expect(f.map(e => [e.kind, e.value, e.side])).toEqual([
      ['spikes', 1, 'opp'], ['spikes', 2, 'opp'], ['stealthrock', true, 'opp'], ['toxicspikes', 1, 'opp'], ['stickyweb', true, 'me'],
      ['reflect', true, 'me'], ['lightscreen', true, 'me'], ['auroraveil', true, 'me'], ['spikes', 0, 'opp'], ['reflect', false, 'me'],
    ]);
    const tw = of(view(doubles, 'p1', 1), 'FieldChanged').find(e => e.kind === 'tailwind')!;
    expect(tw).toMatchObject({value: true, side: 'me'});
    expect(of(view(doubles, 'p2', 1), 'FieldChanged').find(e => e.kind === 'tailwind')!.side).toBe('opp');
    expect(warningCounts(effects.warnings).UnmodeledSide).toBe(1);
  });
  it('-start and -end: the volatiles, encore from the last move, disable from the line, other kinds warn', () => {
    const v = of(view(effects, 'p1', 1), 'VolatileChanged').filter(e => e.volatile !== 'twoturn').map(e => [e.species, e.volatile, e.value]);
    expect(v).toEqual([
      ['Charizard', 'taunt', true], ['Charizard', 'taunt', false], ['Incineroar', 'encore', 'Fake Out'], ['Incineroar', 'disable', 'Fake Out'],
      ['Charizard', 'confusion', true], ['Charizard', 'confusion', false], ['Charizard', 'substitute', true], ['Charizard', 'substitute', false],
      ['Charizard', 'perish', 2], ['Incineroar', 'leechseed', true], ['Incineroar', 'yawn', true], ['Incineroar', 'imprison', true],
      ['Incineroar', 'torment', true], ['Incineroar', 'throatchop', true], ['Incineroar', 'encore', 'Fake Out'], ['Incineroar', 'encore', false],
    ]);
    expect(warningCounts(effects.warnings).UnmodeledVolatile).toBe(1);
  });
  it('-item and -enditem: swapped for Trick, consumed for an eaten or knocked-off item', () => {
    const i = of(view(effects, 'p1', 1), 'ItemRevealed');
    expect(i).toEqual([
      expect.objectContaining({species: 'Charizard', item: 'Choice Scarf', swapped: true}),
      expect.objectContaining({species: 'Incineroar', item: 'Black Glasses'}),
      expect.objectContaining({species: 'Incineroar', item: 'Sitrus Berry', consumed: true}),
      expect.objectContaining({species: 'Charizard', item: 'Choice Scarf', consumed: true}),
      expect.objectContaining({species: 'Whimsicott', item: 'Leftovers'}),
    ]);
    expect(i[1].swapped).toBeUndefined();
  });
  it('-ability: a reveal, and both mons for a Trace line', () => {
    const a = of(view(effects, 'p1'), 'AbilityRevealed').map(e => [e.species, e.ability]);
    expect(a).toEqual([['Incineroar', 'Intimidate'], ['Dragonite', 'Multiscale'], ['Charizard', 'Trace'], ['Incineroar', 'Intimidate']]);
  });
  it('detailschange, -mega and -formechange: FormeChanged, and -mega sets the mega flag on the observed move', () => {
    const f = of(view(doubles, 'p1', 1), 'FormeChanged');
    expect(f).toEqual([expect.objectContaining({side: 'me', species: 'Charizard', forme: 'Charizard-Mega-Y'})]);
    expect(of(view(effects, 'p1', 1), 'FormeChanged')).toEqual([expect.objectContaining({species: 'Whimsicott', forme: 'Whimsicott'})]);
    expect(turn(doubles, 1).observed.p1.slots[0]).toMatchObject({kind: 'move', move: 'Heat Wave', mega: true});
    expect(turn(doubles, 3).observed.p1.slots[0]).toMatchObject({move: 'Protect', mega: false});
  });
  it('turn: TurnEnded closes every turn from 1 at upkeep, residual changes before it carry from', () => {
    const t1 = view(doubles, 'p1', 1);
    expect(t1[t1.length - 1].type).toBe('TurnEnded');
    expect(view(doubles, 'p1', 0).some(e => e.type === 'TurnEnded')).toBe(false);
    expect(of(view(doubles, 'p1', 3), 'TurnEnded')).toHaveLength(1);
    expect(of(view(doubles, 'p1', 2), 'HpChanged').find(e => e.species === 'Charizard-Mega-Y' && e.hpPct === 65)?.from).toBe('item: Life Orb');
    expect(of(view(effects, 'p1'), 'TurnEnded')).toHaveLength(2);
  });
  it('win and tie', () => {
    expect(doubles.winner).toBe('p1');
    expect(effects.winner).toBeNull();
  });
  it('replace and -transform warn and mark the turn unreliable', () => {
    expect(warningCounts(odd.warnings).Unmodeled).toBe(2);
    expect(turn(odd, 1).unreliable).toBe(true);
    expect(turn(odd, 2).unreliable).toBe(false);
  });
});

describe('observed actions', () => {
  it('a full turn: every slot has the choice, with target refs and the mega flag', () => {
    const t = turn(doubles, 1);
    expect(t.observed.p1).toEqual({
      complete: 'full',
      slots: [{kind: 'move', move: 'Heat Wave', target: {kind: 'spreadFoes'}, mega: true}, {kind: 'move', move: 'Tailwind', target: {kind: 'side'}, mega: false}],
    });
    expect(t.observed.p2).toEqual({
      complete: 'full',
      slots: [{kind: 'move', move: 'Protect', target: {kind: 'self'}, mega: false}, {kind: 'move', move: 'Extreme Speed', target: {kind: 'foe', slot: 0}, mega: false}],
    });
  });
  it('a switch before the moves is a choice, with the team index', () => {
    const t = turn(doubles, 2);
    expect(t.observed.p1.slots[1]).toEqual({kind: 'switch', to: 5});
    expect(t.observed.p1.slots[0]).toMatchObject({kind: 'move', move: 'Solar Beam', target: {kind: 'foe', slot: 1}});
    expect(t.observed.p1.complete).toBe('full');
  });
  it('a refill after a faint is not an action', () => {
    const t = turn(doubles, 2);
    const refill = t.actions.p2.find(a => a.kind === 'switch')!;
    expect(refill).toMatchObject({slot: 1, species: 'Staraptor', choice: false});
    expect(t.observed.p2.slots[1]).toBeUndefined();
    expect(t.observed.p2.slots[0]).toMatchObject({move: 'Fake Out', target: {kind: 'foe', slot: 1}});
    expect(t.observed.p2.complete).toBe('partial');
    const sw = of(view(doubles, 'p1', 2), 'SwitchedIn').find(e => e.species === 'Staraptor')!;
    expect(sw.replaces).toBeUndefined();
  });
  it('turn 0 holds the leads and no choices', () => {
    expect(turn(doubles, 0).observed.p1.complete).toBe('none');
    expect(turn(doubles, 0).actions.p1.every(a => !a.choice)).toBe(true);
  });
  it('a spread move seen with a spread tag is spread, an ally-hitting one is spreadAll', () => {
    expect(turn(doubles, 3).observed.p1.slots[1]).toMatchObject({move: 'Earthquake', target: {kind: 'spreadAll'}});
  });
  it('a pivot or drag switch after a move is not a choice', () => {
    const r = parseReplay(DOUBLES.replace('|move|p1a: Zard|Solar Beam|p2b: Draggy', '|move|p1a: Zard|Solar Beam|p2b: Draggy\n|drag|p2a: Incin|Incineroar, L50, M|36/100'));
    expect(turn(r, 2).observed.p2.slots[0]).toMatchObject({kind: 'move', move: 'Fake Out'});
  });
});

describe('warnings and robustness', () => {
  it('unknown lines, names and HP give warnings with line numbers', () => {
    const lines = ODD.split('\n');
    const at = (code: string) => odd.warnings.filter(w => w.code === code).map(w => lines[w.line - 1]);
    expect(at('UnknownLine')).toEqual(['|frobnicate|p1a: Fire']);
    expect(at('UnknownName')).toEqual(expect.arrayContaining([expect.stringContaining('Notamon')]));
    expect(at('BadHp')).toEqual(expect.arrayContaining(['|switch|p2a: Chomp|Garchomp, L50, M|weird hp', '|-damage|p2a: Chomp|garbage']));
    expect(at('UnknownMon')).toEqual(['|-heal|p1: Ghost|50/100']);
    expect(at('UnknownWinner')).toEqual(['|win|Somebody Else']);
    expect(odd.warnings.map(w => w.code)).toContain('NoShowteam');
    expect(odd.sheets).toBeNull();
    expect(odd.winner).toBeNull();
  });
  it('chat, lobby and html lines are ignored without a warning', () => {
    expect(odd.warnings.some(w => /^\|(j|raw|html|c)\|/.test(ODD.split('\n')[w.line - 1]))).toBe(false);
  });
  it('never throws, on every prefix of the fragments or on junk', () => {
    for (const text of [DOUBLES, EFFECTS, ODD]) {
      const lines = text.split('\n');
      for (let i = 0; i <= lines.length; i++) expect(() => parseReplay(lines.slice(0, i).join('\n'))).not.toThrow();
      expect(() => parseReplay(lines.map(l => l.slice(0, Math.floor(l.length / 2))).join('\n'))).not.toThrow();
    }
    for (const junk of ['', '|', '||||', 'abc', '|switch|', '|switch|p1a: |', '|move|p1a: X|', '|-damage|', '|turn|x', '\u0000|win|']) {
      expect(() => parseReplay(junk)).not.toThrow();
    }
  });
  it('a log with no lines at all has one empty turn', () => {
    const r = parseReplay('');
    expect(r.turns).toHaveLength(1);
    expect(r.winner).toBeNull();
  });
});
