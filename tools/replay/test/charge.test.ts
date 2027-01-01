/** Bug N1: a two-turn move that fires at once must not stay charging. Every log here is a synthetic, hand-written line sequence, not a real replay. */
import {describe, expect, it} from 'vitest';
import {initBattle, observeAll} from '../../../packages/vgc-core/src';
import {legalActions} from '../../../packages/vgc-core/src/turn';
import {parseReplay} from '../parse';

const team = [
  'Archaludon||Leftovers|Stamina|ElectroShot,Protect,DragonPulse,BodyPress|Modest|||||50|',
  'Venusaur||Leftovers|Chlorophyll|SolarBeam,Protect,SludgeBomb,EarthPower|Modest|||||50|',
  'Garchomp||AssaultVest|RoughSkin|DragonClaw,Earthquake,RockSlide,StompingTantrum|Jolly|||||50|',
  'Tyranitar||ChopleBerry|SandStream|KnockOff,Protect,RockSlide,LowKick|Adamant|||||50|',
].join(']');
const sw = (ident: string, species: string) => `|switch|${ident}|${species}, L50|100/100`;

/** Plays each turn's lines to its end. Slot a is the Pokémon that charges, on both sides. */
function run(lead: string, turns: string[][]) {
  const log = [
    '|player|p1|Alice|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D', `|showteam|p1|${team}`, `|showteam|p2|${team}`,
    sw(`p1a: ${lead}`, lead), sw('p1b: Garchomp', 'Garchomp'), sw(`p2a: ${lead}`, lead), sw('p2b: Garchomp', 'Garchomp'),
    '|turn|1', ...turns.flatMap((lines, i) => [...lines, '|upkeep', `|turn|${i + 2}`]),
  ];
  const r = parseReplay(log.join('\n'));
  const out = observeAll(initBattle({me: r.sheets!.p1.sets}), r.turns.flatMap(t => t.events.p1View), {infer: {hpRounding: 'floor'}});
  expect(out.error).toBeUndefined();
  return out.state;
}

const shot = (side: 'p1' | 'p2', move: string, who: string) => [`|move|${side}a: ${who}|${move}||[still]`, `|-prepare|${side}a: ${who}|${move}`];
const hit = (side: 'p1' | 'p2', move: string, who: string) => {
  const foe = side === 'p1' ? 'p2b' : 'p1b';
  return [`|-anim|${side}a: ${who}|${move}|${foe}: Garchomp`, `|-damage|${foe}: Garchomp|60/100`];
};
const charging = (state: ReturnType<typeof run>, side: 'me' | 'opp', species: string) => state.sides[side].team.find(m => m.species === species)!.volatiles?.charging;
const protects = (state: ReturnType<typeof run>) => legalActions(state, 0).some(a => a.kind === 'move' && a.move === 'Protect');

const CASES = [
  {name: 'Electro Shot in rain', who: 'Archaludon', move: 'Electro Shot', field: ['|-weather|RainDance'], extra: (s: string) => [`|-boost|${s}a: Archaludon|spa|1`]},
  {name: 'Solar Beam in sun', who: 'Venusaur', move: 'Solar Beam', field: ['|-weather|SunnyDay'], extra: () => []},
  // No weather on the field says why the move fired: only the log's `-anim` does (Power Herb, or an ability such as Mega Sol).
  {name: 'Solar Beam with Power Herb', who: 'Venusaur', move: 'Solar Beam', field: [], extra: (s: string) => [`|-enditem|${s}a: Venusaur|Power Herb`]},
];

describe('a two-turn move that fires at once', () => {
  for (const c of CASES) for (const side of ['p1', 'p2'] as const) {
    it(`${c.name}, ${side}, leaves nothing charging`, () => {
      const turn = [...c.field, ...shot(side, c.move, c.who), ...c.extra(side), ...hit(side, c.move, c.who)];
      const state = run(c.who, [turn]);
      expect(state.turn).toBe(2);
      expect(charging(state, side === 'p1' ? 'me' : 'opp', c.who)).toBeUndefined();
      if (side === 'p1') expect(protects(state)).toBe(true);
    });
  }
});

describe('a two-turn move that charges', () => {
  for (const side of ['p1', 'p2'] as const) {
    const who = 'Archaludon', move = 'Electro Shot', me = side === 'p1' ? 'me' : 'opp';
    const first = [...shot(side, move, who), `|-boost|${side}a: ${who}|spa|1`];

    it(`is still charging on the next turn, ${side}`, () => {
      const state = run(who, [first]);
      expect(charging(state, me, who)?.move).toBe(move);
      if (side === 'p1') expect(protects(state)).toBe(false);
    });

    it(`strikes on the second turn, ${side}`, () => {
      const strike = [`|move|${side}a: ${who}|${move}|${side === 'p1' ? 'p2b' : 'p1b'}: Garchomp|[from] lockedmove`, ...hit(side, move, who).slice(1)];
      const state = run(who, [first, strike]);
      expect(charging(state, me, who)).toBeUndefined();
      if (side === 'p1') expect(protects(state)).toBe(true);
    });
  }
});
