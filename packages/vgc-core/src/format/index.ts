import legalData from '../../data/legal-mD.json';

export const FORMAT = {
  id: 'gen9championsvgc2026regmd',
  name: 'VGC 2026 Reg M-D',
  level: 50,
  teamSize: 6,
  bringSize: 4,
  /** Champions stat points. */
  maxStatPoint: 32,
  /** Total stat point cap across all stats. */
  statPointTotal: 66,
  maxMoves: 4,
  speciesClause: true,
  itemClause: true,
} as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const legalIds = new Set<string>((legalData as {species: string[]}).species.map(norm));

export function toId(s: string): string {
  return norm(s);
}

export function isLegalSpecies(name: string): boolean {
  return legalIds.has(norm(name));
}

export function legalSpeciesCount(): number {
  return legalIds.size;
}
