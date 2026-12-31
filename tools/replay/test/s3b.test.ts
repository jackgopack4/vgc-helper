/** M8 S3b. Every log here is a synthetic, hand-written line sequence, not a real replay. */
import {describe, expect, it} from 'vitest';
import {initBattle, observeAll, type BattleEvent, type BattleState} from '../../../packages/vgc-core/src';
import {legalActions} from '../../../packages/vgc-core/src/turn/actions';
import {anonymize} from '../fetch';
import {parseReplay, type ParsedReplay} from '../parse';

// Packed set: `name|species|item|ability|moves|...`; with no nickname the species sits in the name field.
const team = (nick = '') => [
  `${nick ? `${nick}|Incineroar` : 'Incineroar|'}|SitrusBerry|Intimidate|FakeOut,FlareBlitz,Protect,PartingShot|Adamant|||||50|`,
  `Torkoal||Charcoal|Drought|Protect,Eruption,HeatWave,SolarBeam|Quiet|||||50|`,
  `Sneasler||FocusSash|Unburden|AllySwitch,CloseCombat,Protect,FakeOut|Jolly|||||50|`,
  `Gardevoir||ChoiceScarf|Trace|Moonblast,Protect,Psychic,DazzlingGleam|Timid|||||50|`,
].join(']');
const head = (p1 = 'Alice Smith', p2 = 'bobby') => [
  `|player|p1|${p1}|1|1500`, `|player|p2|${p2}|2|1480`, '|tier|[Gen 9 Champions] VGC 2026 Reg M-D',
  `|showteam|p1|${team()}`, `|showteam|p2|${team()}`,
];
const sw = (ident: string, species: string) => `|switch|${ident}|${species}, L50|100/100`;
const LEADS = [sw('p1a: Sneasler', 'Sneasler'), sw('p1b: Incineroar', 'Incineroar'), sw('p2a: Incineroar', 'Incineroar'), sw('p2b: Sneasler', 'Sneasler')];
const game = (...lines: string[]): ParsedReplay => parseReplay([...head(), ...LEADS, '|turn|1', ...lines].join('\n'));

const view = (r: ParsedReplay): BattleEvent[] => r.turns.flatMap(t => t.events.p1View);
const fold = (r: ParsedReplay): {state: BattleState; codes: string[]} => {
  const out = observeAll(initBattle({me: r.sheets!.p1.sets}), view(r), {infer: {hpRounding: 'floor'}});
  expect(out.error).toBeUndefined();
  return {state: out.state, codes: out.warnings.map(w => w.code)};
};
const mon = (s: BattleState, side: 'me' | 'opp', species: string) => s.sides[side].team.find(m => m.species === species)!;

describe('F1: TurnEnded at upkeep', () => {
  const ko = ['|faint|p1b: Incineroar', '|upkeep', sw('p1b: Torkoal', 'Torkoal'), '|-weather|SunnyDay|[from] ability: Drought|[of] p1b: Torkoal', '|turn|2'];
  it('a refill has turnsActive 0 at its first decision and a field it sets keeps its full duration', () => {
    const {state} = fold(game(...ko));
    expect(mon(state, 'me', 'Torkoal').turnsActive).toBe(0);
    expect(mon(state, 'me', 'Sneasler').turnsActive).toBe(1);
    expect(state.field.weather?.turnsLeft).toBe(5);
    expect(state.turn).toBe(2);
  });
  it('a refilled Fake Out user may use Fake Out', () => {
    const lines = ['|faint|p1b: Gardevoir', '|upkeep', sw('p1b: Incineroar', 'Incineroar'), '|turn|2'];
    const r = parseReplay([...head(), sw('p1a: Sneasler', 'Sneasler'), sw('p1b: Gardevoir', 'Gardevoir'), sw('p2a: Incineroar', 'Incineroar'), sw('p2b: Sneasler', 'Sneasler'), '|turn|1', ...lines].join('\n'));
    const {state} = fold(r);
    expect(legalActions(state, 1).some(a => a.kind === 'move' && a.move === 'Fake Out')).toBe(true);
  });
  it('one TurnEnded per turn, and a turn with no upkeep ends cleanly', () => {
    const r = game('|move|p1a: Sneasler|Protect|p1a: Sneasler', '|upkeep', '|turn|2', '|move|p1a: Sneasler|Close Combat|p2a: Incineroar', '|win|Alice Smith');
    expect(view(r).filter(e => e.type === 'TurnEnded')).toHaveLength(1);
    expect(r.winner).toBe('p1');
    expect(fold(r).state.turn).toBe(2);
  });
});

describe('F2: Ally Switch', () => {
  const MOVE = '|move|p1a: Sneasler|Ally Switch|p1a: Sneasler';
  const SWAP = '|swap|p1a: Sneasler|1|[from] move: Ally Switch';
  const moveUsed = (r: ParsedReplay) => view(r).find(e => e.type === 'MoveUsed' && e.move === 'Ally Switch') as Extract<BattleEvent, {type: 'MoveUsed'}>;
  it('a swap moves both positions, so the next switch replaces the mon now there', () => {
    const r = game(MOVE, SWAP, '|upkeep', '|turn|2', sw('p1b: Torkoal', 'Torkoal'), '|upkeep', '|turn|3');
    expect(moveUsed(r).failed).toBeUndefined();
    expect(view(r).find(e => e.type === 'SwitchedIn' && e.side === 'me' && e.species === 'Torkoal')).toMatchObject({slot: 1, replaces: 'Sneasler'});
    expect(r.warnings).toEqual([]);
    fold(r);
  });
  it('the mon moved into the other position keeps its own choice slot', () => {
    const r = game(MOVE, SWAP, '|move|p1a: Incineroar|Flare Blitz|p2a: Incineroar', '|upkeep', '|turn|2');
    expect(r.turns[1].observed.p1.slots.map(s => (s?.kind === 'move' ? s.move : s))).toEqual(['Ally Switch', 'Flare Blitz']);
  });
  it('a -fail line marks it failed; any other line does too and warns', () => {
    const failed = game(MOVE, '|-fail|p1a: Sneasler|move: Ally Switch', '|upkeep', '|turn|2');
    expect(moveUsed(failed).failed).toBe(true);
    expect(failed.warnings).toEqual([]);
    const lost = game(MOVE, '|upkeep', '|turn|2');
    expect(moveUsed(lost).failed).toBe(true);
    expect(lost.warnings.map(w => w.code)).toEqual(['AllySwitchUnresolved']);
  });
  it('a later move and switch after a swap fold without NotActive', () => {
    const r = game(MOVE, SWAP, '|upkeep', '|turn|2', '|switch|p1a: Torkoal|Torkoal, L50|100/100', '|upkeep', '|turn|3',
      '|move|p1b: Sneasler|Close Combat|p2a: Incineroar', '|upkeep', '|turn|4');
    fold(r);
  });
});

describe('F3: anonymize every line', () => {
  const log = [
    ...head('Alice Smith', 'bobby').slice(0, 3), `|showteam|p1|${team('Fluffy')}`, `|showteam|p2|${team()}`,
    sw('p1a: Fluffy', 'Incineroar'), sw('p1b: Sneasler', 'Sneasler'), sw('p2a: Incineroar', 'Incineroar'), sw('p2b: Sneasler', 'Sneasler'), '|turn|1',
    '|move|p1a: Fluffy|Flare Blitz|p2a: Incineroar', '|-damage|p2a: Incineroar|40/100', '|-damage|p1a: Fluffy|80/100|[from] Recoil|[of] p2a: Incineroar',
    '|-heal|p1: Fluffy|90/100', '|-sidestart|p1: Alice Smith|move: Tailwind', '|-sideend|p2: bobby|move: Reflect', '|-message|Alice Smith forfeited.', '||bobby is ready for game 2.',
    '|upkeep', '|win|Alice Smith',
  ].join('\n');
  it('no line keeps a player name or a nickname', () => {
    const a = anonymize(log);
    expect(a.log).not.toMatch(/Alice|bobby|Fluffy/);
    expect(a.log).toContain('|-sidestart|p1: p1|move: Tailwind');
    expect(a.log).toContain('|-sideend|p2: p2|move: Reflect');
    expect(a.log).toContain('|-heal|p1: Incineroar|90/100');
  });
  it('the anonymized log parses to the same events', () => {
    const before = parseReplay(log), after = parseReplay(anonymize(log).log);
    expect(after.turns.map(t => t.events)).toEqual(before.turns.map(t => t.events));
    expect(after.winner).toBe(before.winner);
    expect(after.warnings.map(w => w.code)).toEqual(before.warnings.map(w => w.code));
  });
  it('blanks a custom avatar, which is named after the account', () => {
    expect(anonymize('|player|p1|Zed|#zed|1500').log).toBe('|player|p1|p1||1500');
  });
});

describe('F5 to F8', () => {
  const reveals = (r: ParsedReplay) => view(r).flatMap(e => (e.type === 'AbilityRevealed' ? [[e.side, e.species, e.ability]] : []));
  it('-block, -immune, -activate and Trace reveal the right mon; -fieldactivate is ignored', () => {
    const r = game(
      '|-block|p1a: Sneasler|ability: Flower Veil|[of] p1b: Incineroar',
      '|-immune|p2a: Incineroar|[from] ability: Good as Gold',
      '|-activate|p2b: Sneasler|ability: Unburden',
      '|-ability|p1a: Sneasler|Intimidate|[from] ability: Trace|[of] p2a: Incineroar',
      '|-fieldactivate|move: Perish Song',
    );
    expect(reveals(r)).toEqual([
      ['me', 'Incineroar', 'Flower Veil'], ['opp', 'Incineroar', 'Good as Gold'], ['opp', 'Sneasler', 'Unburden'],
      ['me', 'Sneasler', 'Trace'], ['opp', 'Incineroar', 'Intimidate'],
    ]);
    expect(r.warnings).toEqual([]);
  });
  it('an ability that activates on the knock-out hit gives no event for the fainted mon', () => {
    const r = game('|-damage|p2a: Incineroar|0 fnt', '|-activate|p2a: Incineroar|ability: Intimidate', '|faint|p2a: Incineroar', '|upkeep', '|turn|2');
    expect(reveals(r)).toEqual([]);
    fold(r);
  });
  it('-fieldstart takes the setter from [of], so Terrain Extender applies', () => {
    const r = game('|-fieldstart|move: Electric Terrain|[from] ability: Electric Surge|[of] p2a: Incineroar');
    expect(view(r).find(e => e.type === 'FieldChanged')).toMatchObject({kind: 'terrain', by: {side: 'opp', species: 'Incineroar'}});
  });
  it('a locked move leaves the turn full', () => {
    const r = game('|move|p1a: Sneasler|Close Combat|p2a: Incineroar|[from]lockedmove', '|move|p1b: Incineroar|Protect|p1b: Incineroar', '|upkeep', '|turn|2');
    expect(r.turns[1].observed.p1.complete).toBe('full');
  });
});

describe('a move on the partner', () => {
  it('is marked on the event, also when the other side has the same species', () => {
    const r = game('|move|p1b: Incineroar|Helping Hand|p1a: Sneasler', '|move|p1a: Sneasler|Close Combat|p2a: Incineroar', '|upkeep', '|turn|2');
    for (const events of [r.turns[1].events.p1View, r.turns[1].events.p2View]) {
      const moves = events.filter(e => e.type === 'MoveUsed');
      expect(moves[0]).toMatchObject({move: 'Helping Hand', target: 'Sneasler', targetAlly: true});
      expect(moves[1]).not.toHaveProperty('targetAlly');
    }
  });
});
