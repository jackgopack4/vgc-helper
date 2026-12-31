/** Markdown helpers for the S7 fit scripts. */
import type {FitTurn} from './lib';

export const mdTable = (head: string[], rows: (string | number)[][]): string => {
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
  return [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
};
export const num = (x: number, digits = 3): string => x.toFixed(digits);
export const signed = (x: number, digits = 4): string => `${x >= 0 ? '+' : ''}${x.toFixed(digits)}`;
export const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;

/** The turns by split and side. The winner's side is the headline. */
export function groupRows(turns: readonly FitTurn[]): {split: string; side: string; turns: FitTurn[]}[] {
  return (['fit', 'held'] as const).flatMap(split => (['winner', 'loser'] as const).map(side => ({
    split, side, turns: turns.filter(t => t.split === split && t.winner === (side === 'winner')),
  }))).filter(g => g.turns.length);
}
