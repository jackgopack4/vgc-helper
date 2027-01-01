/** Bug N5: a copied or swapped ability is not the Pokémon's own. Every log here is a synthetic, hand-written line sequence, not a real replay. */
import {describe, expect, it} from 'vitest';
import {parseReplay} from '../parse';

const team = [
  'Gardevoir||Gardevoirite|Trace|Moonblast,Protect,SkillSwap,RolePlay|Modest|||||50|',
  'Raichu||Leftovers|LightningRod|Thunderbolt,Protect,FakeOut,Endure|Timid|||||50|',
  'Alakazam||Leftovers|Synchronize|Psychic,Protect,SkillSwap,RolePlay|Timid|||||50|',
  'Garchomp||AssaultVest|RoughSkin|DragonClaw,Earthquake,RockSlide,StompingTantrum|Jolly|||||50|',
].join(']');
const sw = (ident: string, species: string) => `|switch|${ident}|${species}, L50|100/100`;
const G = 'p1a: Gardevoir', R = 'p2a: Raichu';

/** The abilities the log reveals, as "side species ability", in order. */
function revealed(...lines: string[]): string[] {
  const log = [
    '|player|p1|Alice|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D', `|showteam|p1|${team}`, `|showteam|p2|${team}`,
    sw(G, 'Gardevoir'), sw('p1b: Garchomp', 'Garchomp'), sw(R, 'Raichu'), sw('p2b: Alakazam', 'Alakazam'), '|turn|1', ...lines, '|upkeep', '|turn|2',
  ].join('\n');
  return parseReplay(log).turns.flatMap(t => t.events.p1View).flatMap(e => (e.type === 'AbilityRevealed' ? [`${e.side} ${e.species} ${e.ability}`] : []));
}
const rod = (who: string) => `|-ability|${who}|Lightning Rod|boost`;
const trace = `|-ability|${G}|Lightning Rod|Trace|[from] ability: Trace|[of] ${R}`;
const TRACED = ['me Gardevoir Trace', 'opp Raichu Lightning Rod'];

describe('a traced ability', () => {
  it('is not revealed as the tracer\'s own, by any kind of line', () => {
    expect(revealed(trace, rod(G), `|-immune|${G}|[from] ability: Lightning Rod`, `|-activate|${G}|ability: Lightning Rod`,
      `|-block|${G}|ability: Lightning Rod`, `|-damage|p2a: Raichu|90/100|[from] ability: Rough Skin|[of] ${G}`,
      `|-heal|${G}|100/100|[from] ability: Water Absorb`, `|-boost|${G}|spa|1|[from] ability: Lightning Rod`)).toEqual(TRACED);
  });
  it('still lets an item show', () => {
    const log = [trace, `|-heal|${G}|100/100|[from] item: Leftovers`];
    expect(revealed(...log)).toEqual(TRACED);
  });
  it('is over after a switch out and in', () => {
    expect(revealed(trace, sw('p1a: Garchomp', 'Garchomp'), sw(G, 'Gardevoir'), `|-activate|${G}|ability: Trace`)).toEqual([...TRACED, 'me Gardevoir Trace']);
  });
  it('is over when a Mega Evolution gives the forme\'s own', () => {
    expect(revealed(trace, `|detailschange|${G}|Gardevoir-Mega, L50`, `|-mega|${G}|Gardevoir|Gardevoirite`, `|-ability|${G}|Pixilate`))
      .toEqual([...TRACED, 'me Gardevoir-Mega Pixilate']);
  });
});

describe('a swapped or copied ability', () => {
  const Z = 'p2b: Alakazam';
  it('Skill Swap with a foe changes both', () => {
    expect(revealed(`|-activate|${G}|Skill Swap|Lightning Rod|Trace|[of] ${R}`, rod(G), `|-activate|${R}|ability: Trace`)).toEqual([]);
  });
  it('Skill Swap between allies, which names no ability, changes both', () => {
    expect(revealed(`|-activate|${Z}|Skill Swap|||[of] ${R}`, rod(Z), `|-activate|${R}|ability: Synchronize`)).toEqual([]);
  });
  for (const move of ['Role Play', 'Doodle', 'Entrainment', 'Simple Beam', 'Worry Seed']) {
    it(`${move} changes the Pokémon the line names, and no other`, () => {
      expect(revealed(`|-ability|${G}|Lightning Rod|Trace|[from] move: ${move}`, rod(G), rod(R))).toEqual(['opp Raichu Lightning Rod']);
    });
  }
  it('Mummy gives the attacker the holder\'s ability', () => {
    expect(revealed(`|-activate|${R}|ability: Mummy|${G}|[ability] Trace`, `|-activate|${G}|ability: Mummy`)).toEqual(['opp Raichu Mummy']);
  });
  it('Receiver takes a fainted ally\'s', () => {
    expect(revealed('|faint|p1b: Garchomp', `|-ability|${G}|Rough Skin|Receiver|[from] ability: Receiver|[of] p1b: Garchomp`, `|-activate|${G}|ability: Rough Skin`))
      .toEqual(['me Gardevoir Receiver']);
  });
});
