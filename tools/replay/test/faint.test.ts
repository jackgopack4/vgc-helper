/** Replay fixes, step 2: knockouts by Knock Off, Hospitality and a second Round. Every log here is a synthetic, hand-written line sequence, not a real replay. */
import {describe, expect, it} from 'vitest';
import {initBattle, observeAll, type BattleEvent} from '../../../packages/vgc-core/src';
import {parseReplay} from '../parse';

const team = [
  'Sinistcha||Leftovers|Hospitality|MatchaGotcha,Protect,RagePowder,TrickRoom|Quiet|||||50|',
  'Tyranitar||ChopleBerry|SandStream|KnockOff,Protect,RockSlide,LowKick|Adamant|||||50|',
  'Garchomp||AssaultVest|RoughSkin|DragonClaw,Earthquake,RockSlide,StompingTantrum|Jolly|||||50|',
  'Sneasler||WhiteHerb|Unburden|CloseCombat,DireClaw,Protect,FakeOut|Jolly|||||50|',
].join(']');
const sw = (ident: string, species: string) => `|switch|${ident}|${species}, L50|100/100`;
const LOG = [
  '|player|p1|Alice|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D', `|showteam|p1|${team}`, `|showteam|p2|${team}`,
  sw('p1a: Tyranitar', 'Tyranitar'), sw('p1b: Sneasler', 'Sneasler'), sw('p2a: Garchomp', 'Garchomp'), sw('p2b: Sneasler', 'Sneasler'), '|turn|1',
  '|move|p1a: Tyranitar|Knock Off|p2a: Garchomp', '|-damage|p2a: Garchomp|0 fnt', '|-damage|p1a: Tyranitar|82/100|[from] ability: Rough Skin|[of] p2a: Garchomp',
  '|-enditem|p2a: Garchomp|Assault Vest|[from] move: Knock Off|[of] p1a: Tyranitar', '|faint|p2a: Garchomp',
  '|upkeep', sw('p1b: Sinistcha', 'Sinistcha'), '|-heal|p1a: Tyranitar|100/100|[from] ability: Hospitality|[of] p1b: Sinistcha', '|turn|2',
].join('\n');

const replay = parseReplay(LOG);
const events: BattleEvent[] = replay.turns.flatMap(t => t.events.p1View);

describe('a knockout by Knock Off', () => {
  it('folds past the item of the Pokémon that has just fainted and records it', () => {
    const out = observeAll(initBattle({me: replay.sheets!.p1.sets}), events, {infer: {hpRounding: 'floor'}});
    expect(out.error).toBeUndefined();
    const garchomp = out.state.sides.opp.team.find(m => m.species === 'Garchomp')!;
    expect(garchomp.fainted).toBe(true);
    expect(garchomp.revealed).toMatchObject({item: 'Assault Vest', itemConsumed: true});
    expect(out.state.turn).toBe(2);
  });
});

describe('Hospitality', () => {
  it('belongs to the [of] Pokémon, not to the one it heals', () => {
    expect(events.filter(e => e.type === 'AbilityRevealed' && e.ability === 'Hospitality')).toEqual([
      expect.objectContaining({side: 'me', species: 'Sinistcha'}),
    ]);
  });
});

describe('a second Round', () => {
  // My slow Sylveon's Round follows its partner's, ahead of a faster Charizard.
  const sets = [
    'Regieleki||Leftovers|Transistor|Round,Protect,VoltSwitch,ElectroWeb|Timid|||||50|',
    'Sylveon||FairyFeather|Pixilate|Round,Protect,HyperVoice,QuickAttack|Modest|||||50|',
    'Garchomp||AssaultVest|RoughSkin|DragonClaw,Earthquake,RockSlide,StompingTantrum|Jolly|||||50|',
    'Charizard||CharizarditeY|Blaze|Protect,WeatherBall,HeatWave,ScorchingSands|Modest|||||50|',
  ].join(']');
  const log = [
    '|player|p1|Alice|1|1500', '|player|p2|bobby|2|1480', '|tier|[Gen 9 Champions] VGC 2026 Reg M-D', `|showteam|p1|${sets}`, `|showteam|p2|${sets}`,
    sw('p1a: Regieleki', 'Regieleki'), sw('p1b: Sylveon', 'Sylveon'), sw('p2a: Garchomp', 'Garchomp'), sw('p2b: Charizard', 'Charizard'), '|turn|1',
    '|move|p1a: Regieleki|Round|p2a: Garchomp', '|-damage|p2a: Garchomp|78/100',
    '|move|p1b: Sylveon|Round|p2a: Garchomp|[from] move: Round', '|-damage|p2a: Garchomp|20/100',
    '|move|p2b: Charizard|Weather Ball|p1a: Regieleki', '|-damage|p1a: Regieleki|40/100', '|upkeep', '|turn|2',
  ].join('\n');
  it('says nothing about speed, so it rules out no set', () => {
    const r = parseReplay(log);
    const moves = r.turns.flatMap(t => t.events.p1View).filter(e => e.type === 'MoveUsed');
    const out = observeAll(initBattle({me: r.sheets!.p1.sets}), r.turns.flatMap(t => t.events.p1View), {infer: {hpRounding: 'floor'}});
    expect(out.error).toBeUndefined();
    expect(out.warnings.map(w => w.code)).not.toContain('InferenceContradiction');
    expect(moves[1]).toMatchObject({species: 'Sylveon', outOfOrder: true});
  });
});
