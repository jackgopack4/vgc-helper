/** Bug N2: a fainted Pokémon comes back by Revival Blessing, and only by the event that says so. */
import {describe, expect, it} from 'vitest';
import {apply, currentForme, faintedCount, megaUsed, undo, validateEvent, type BattleEvent, type BattleState} from '../../src';
import {legalActions} from '../../src/turn';
import {mkSet, scenario} from '../turn/helpers';

const me = [
  mkSet('Pawmot', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Revival Blessing', 'Protect']}),
  mkSet('Scovillain', 'Modest', [0, 0, 0, 32, 0, 32], {moves: ['Flamethrower', 'Protect']}),
  mkSet('Incineroar', 'Careful', [32, 0, 0, 0, 32, 0], {moves: ['Fake Out', 'Protect']}),
  mkSet('Sneasler', 'Jolly', [0, 32, 0, 0, 0, 32], {moves: ['Close Combat', 'Protect']}),
];
const OPP = ['Garchomp', 'Aegislash', 'Palafin', 'Gholdengo'];
const base = {source: 'cli' as const, confidence: 1};
const start = () => scenario({me, opp: OPP});
const run = (state: BattleState, ...events: Array<Record<string, unknown>>): BattleState => events.reduce<BattleState>((s, e) => {
  const r = apply(s, {...base, ...e} as unknown as BattleEvent);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
}, state);
const refused = (state: BattleState, e: Record<string, unknown>) => { const r = apply(state, {...base, ...e} as unknown as BattleEvent); return r.ok ? 'applied' : r.error.code; };
const down = (side: 'me' | 'opp', species: string) => ({type: 'Fainted', side, species});
const back = (side: 'me' | 'opp', species: string) => ({type: 'Revived', side, species, hpPct: 50});
const mon = (s: BattleState, side: 'me' | 'opp', species: string) => s.sides[side].team.find(m => m.species.startsWith(species))!;

describe('a revival', () => {
  for (const [side, species] of [['me', 'Incineroar'], ['opp', 'Palafin']] as const) {
    it(`puts the ${side} Pokémon back on the bench, healthy but at the HP given`, () => {
      const before = run(start(), {type: 'SwitchedIn', side, species, replaces: side === 'me' ? 'Pawmot' : 'Garchomp'},
        {type: 'StatChanged', side, species, stat: 'atk', delta: 2}, {type: 'StatusChanged', side, species, status: 'brn'}, down(side, species));
      const s = run(before, back(side, species));
      expect(mon(s, side, species)).toMatchObject({fainted: false, hpPct: 50, status: null, active: false, brought: true, turnsActive: 0, boosts: {atk: 0}});
      expect(mon(s, side, species).volatiles).toBeUndefined();
      expect(s.sides[side].team.filter(m => m.brought).length).toBe(before.sides[side].team.filter(m => m.brought).length);
    });
  }

  it('makes it a legal switch again, with no fifth Pokémon brought', () => {
    const fainted = run(start(), down('me', 'Incineroar'), down('me', 'Sneasler'));
    const switches = (s: BattleState) => legalActions(s, 0).filter(a => a.kind === 'switch').map(a => (a as {to: number}).to);
    expect(switches(fainted)).toEqual([]);
    const s = run(fainted, back('me', 'Incineroar'));
    expect(switches(s)).toEqual([2]);
    expect(s.sides.me.team.filter(m => m.brought).length).toBe(4);
    expect(run(s, {type: 'SwitchedIn', side: 'me', species: 'Incineroar', replaces: 'Pawmot'}).sides.me.actives).toContain(2);
  });

  it('does not lower the count of fainted allies, and a second faint raises it', () => {
    const s = run(start(), down('me', 'Incineroar'), back('me', 'Incineroar'));
    expect(faintedCount(s, 'me')).toBe(1);
    expect(faintedCount(run(s, down('me', 'Incineroar')), 'me')).toBe(2);
    expect(faintedCount(s, 'opp')).toBe(0);
  });

  it('keeps the Mega forme, so the side has still used its Mega, and keeps the item used up', () => {
    const s = run(start(), {type: 'SwitchedIn', side: 'opp', species: 'Gholdengo', replaces: 'Garchomp'},
      {type: 'ItemRevealed', side: 'opp', species: 'Gholdengo', item: 'Sitrus Berry', consumed: true},
      {type: 'FormeChanged', side: 'opp', species: 'Aegislash', forme: 'Aegislash-Blade'}, {type: 'FormeChanged', side: 'me', species: 'Scovillain', forme: 'Scovillain-Mega'},
      down('me', 'Scovillain'), down('opp', 'Gholdengo'), down('opp', 'Aegislash'), back('me', 'Scovillain'), back('opp', 'Gholdengo'), back('opp', 'Aegislash'));
    expect(currentForme(mon(s, 'me', 'Scovillain'))).toBe('Scovillain-Mega');
    expect(megaUsed(s, 'me')).toBe(true);
    expect(mon(s, 'opp', 'Gholdengo').revealed).toMatchObject({item: 'Sitrus Berry', itemConsumed: true});
    // Stance Change ends when it leaves the field.
    expect(currentForme(mon(s, 'opp', 'Aegislash'))).toBe('Aegislash-Shield');
  });

  it('does not turn Palafin into its Hero forme: that takes a switch-out', () => {
    const s = run(start(), down('opp', 'Palafin'), back('opp', 'Palafin'));
    expect(currentForme(mon(s, 'opp', 'Palafin'))).toBe('Palafin');
  });

  it('is the only way back: other events for a fainted Pokémon stay errors', () => {
    const s = run(start(), down('me', 'Incineroar'));
    expect(refused(s, {type: 'HpChanged', side: 'me', species: 'Incineroar', hpPct: 50})).toBe('ActorFainted');
    expect(refused(s, back('me', 'Sneasler'))).toBe('NotFainted');
    expect(refused(s, {...back('me', 'Incineroar'), hpPct: 0})).toBe('BadHp');
    expect(validateEvent({...base, ...back('me', 'Incineroar')}).ok).toBe(true);
    expect(validateEvent({...base, ...back('me', 'Incineroar'), hpPct: 0}).ok).toBe(false);
  });

  it('can be undone', () => {
    const fainted = run(start(), down('me', 'Incineroar'));
    const r = undo(run(fainted, back('me', 'Incineroar')));
    expect(r.ok && r.state).toEqual(fainted);
  });
});
