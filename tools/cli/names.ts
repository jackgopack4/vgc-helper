/** How a Pokémon is named in the output. */
import type {BattleState} from '../../packages/vgc-core/src';

export const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');

/** An opposing Pokémon says `opp` when my team has the species too, so a bare name always means mine. */
export const oppName = (s: BattleState, name: string): string => {
  const own = plain(name);
  return s.sides.me.team.some(m => plain(m.species) === own) ? `opp ${own}` : own;
};
export const sideName = (s: BattleState, side: 'me' | 'opp', name: string): string => (side === 'opp' ? oppName(s, name) : plain(name));
