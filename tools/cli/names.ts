/** How a Pokémon is named in the output. */
import type {BattleState} from '../../packages/vgc-core/src';

export const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');

/** An opposing Pokémon says `opp` when my team has the species too, so a bare name always means mine. */
export const oppName = (s: BattleState, name: string): string => {
  const own = plain(name);
  return s.sides.me.team.some(m => plain(m.species) === own) ? `opp ${own}` : own;
};
export const sideName = (s: BattleState, side: 'me' | 'opp', name: string): string => (side === 'opp' ? oppName(s, name) : plain(name));

/**
 * One of my actions as the CLI writes it: the label, and the target after an arrow. The label of a pivot holds the Pokémon
 * that comes in after an arrow too, which reads as a chain, so that is said in words: "Volt Switch → Garchomp, then Heatran comes in".
 */
export function actionText(label: string, target?: string): string {
  const [move, incoming] = label.split(' → ');
  return `${move}${target ? ` → ${target}` : ''}${incoming === undefined ? '' : `, then ${incoming} comes in`}`;
}
