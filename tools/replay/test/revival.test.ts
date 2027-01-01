/** Bug N2: a replay goes on after Revival Blessing. The log here is a synthetic, hand-written line sequence, not a real replay. */
import {describe, expect, it} from 'vitest';
import {initBattle, observeAll} from '../../../packages/vgc-core/src';
import {parseReplay} from '../parse';

const team = [
  'Pawmot||Leftovers|VoltAbsorb|RevivalBlessing,Protect,CloseCombat,FakeOut|Jolly|||||50|',
  'Garchomp||AssaultVest|RoughSkin|DragonClaw,Earthquake,RockSlide,StompingTantrum|Jolly|||||50|',
  'Scovillain||FocusSash|Chlorophyll|Flamethrower,Protect,LeafStorm,RagePowder|Modest|||||50|',
  'Tyranitar||ChopleBerry|SandStream|KnockOff,Protect,RockSlide,LowKick|Adamant|||||50|',
].join(']');
const sw = (ident: string, species: string) => `|switch|${ident}|${species}, L50|100/100`;

/** On `p`, Scovillain faints on turn 1, Garchomp replaces it, Pawmot revives it on turn 2 and it comes in on turn 3. */
const log = (p: 'p1' | 'p2') => {
  const foe = p === 'p1' ? 'p2' : 'p1';
  return [
    '|player|p1|Alice|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D', `|showteam|p1|${team}`, `|showteam|p2|${team}`,
    sw('p1a: Pawmot', 'Pawmot'), sw(`p1b: ${p === 'p1' ? 'Scovillain' : 'Garchomp'}`, p === 'p1' ? 'Scovillain' : 'Garchomp'),
    sw('p2a: Pawmot', 'Pawmot'), sw(`p2b: ${p === 'p2' ? 'Scovillain' : 'Garchomp'}`, p === 'p2' ? 'Scovillain' : 'Garchomp'), '|turn|1',
    `|move|${foe}a: Pawmot|Close Combat|${p}b: Scovillain`, `|-damage|${p}b: Scovillain|0 fnt`, `|faint|${p}b: Scovillain`,
    '|upkeep', sw(`${p}b: Garchomp`, 'Garchomp'), '|turn|2',
    `|move|${p}a: Pawmot|Revival Blessing|${p}a: Pawmot`, `|-heal|${p}: Scovillain|50/100y|[from] move: Revival Blessing`, '|upkeep', '|turn|3',
    `|switch|${p}b: Scovillain|Scovillain, L50|50/100`, '|upkeep', '|turn|4',
  ].join('\n');
};

describe('a replay with Revival Blessing', () => {
  for (const p of ['p1', 'p2'] as const) {
    it(`runs to the end when ${p} revives`, () => {
      const r = parseReplay(log(p));
      const events = r.turns.flatMap(t => t.events.p1View);
      expect(events.filter(e => e.type === 'Revived')).toEqual([expect.objectContaining({side: p === 'p1' ? 'me' : 'opp', species: 'Scovillain', hpPct: 50})]);
      const out = observeAll(initBattle({me: r.sheets!.p1.sets}), events, {infer: {hpRounding: 'floor'}});
      expect(out.error).toBeUndefined();
      expect(out.state.turn).toBe(4);
      const mon = out.state.sides[p === 'p1' ? 'me' : 'opp'].team.find(m => m.species === 'Scovillain')!;
      expect(mon).toMatchObject({fainted: false, active: true, hpPct: 50});
    });
  }
});
