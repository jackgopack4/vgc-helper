import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parsePaste} from '../../src';

const paste = readFileSync(resolve(__dirname, '../../../../fixtures/pastes/valid-regmd.txt'), 'utf8');
/** Whimsicott, Charizard-Mega-Y, Kingambit, Sneasler, Basculegion, Regidrago. */
export const mySets = parsePaste(paste).sets;
/** The six opponents M5's tests use. */
export const OPP6 = ['Garchomp', 'Incineroar', 'Dragonite', 'Charizard', 'Staraptor', 'Kingambit'];

import type {BaseRows, DealtCell, MoveRoles, PreviewMatrix, SpeedCell, TakenCell} from '../../src';
export const noRoles = (o: Partial<MoveRoles> = {}): MoveRoles => ({
  fakeOut: false, redirect: false, tailwind: false, trickRoom: false, protect: false, wideGuard: false,
  helpingHand: false, setup: false, speedDrops: 0, megaHolder: false, spreadFoes: [], spreadAll: [], ...o,
});
export interface MatrixSpec {
  names?: {me: string[]; opp: string[]};
  oppWeight: number[];
  /** [me][opp] pressure. koProb = pressure unless `dealtKo` is given. */
  dealt: number[][];
  dealtKo?: number[][];
  dealtBest?: (string | undefined)[][];
  taken: number[][];
  first?: number | number[][];
  firstTW?: number | number[][];
  firstTR?: number | number[][];
  roles?: Partial<MoveRoles>[];
  immuneTo?: string[][];
  oppShrink?: number[];
  base?: Record<number, BaseRows>;
}
const at = (v: number | number[][] | undefined, d: number, i: number, j: number) => (v === undefined ? d : typeof v === 'number' ? v : v[i][j]);
/** A PreviewMatrix built by hand. Every cell value is the one given, so assertions can be exact. */
export function mkMatrix(s: MatrixSpec): PreviewMatrix {
  const nMe = s.dealt.length, nOpp = s.oppWeight.length;
  const dealt = s.dealt.map((row, i) => row.map((p, j): DealtCell => ({
    best: s.dealtBest?.[i][j], meanPct: p * 100, koProb: s.dealtKo ? s.dealtKo[i][j] : p, pressure: p, moves: [], spread: false,
  })));
  const taken = s.taken.map(row => row.map((p): TakenCell => ({meanPct: p * 100, koProb: p, pressure: p, moves: []})));
  const speed = s.dealt.map((row, i) => row.map((_, j): SpeedCell => {
    const first = at(s.first, 0.5, i, j);
    return {first, firstTW: at(s.firstTW, first, i, j), firstTR: at(s.firstTR, first, i, j)};
  }));
  return {
    n: {me: nMe, opp: nOpp}, dealt, taken, speed, oppWeight: s.oppWeight,
    oppShrink: s.oppShrink ?? Array(nOpp).fill(0), oppFlags: Array.from({length: nOpp}, () => []),
    roles: Array.from({length: nMe}, (_, i) => noRoles(s.roles?.[i])),
    immuneTo: s.immuneTo ?? Array.from({length: nMe}, () => []),
    names: s.names ?? {me: Array.from({length: nMe}, (_, i) => String.fromCharCode(65 + i)), opp: Array.from({length: nOpp}, (_, j) => `j${j}`)},
    ...(s.base ? {base: s.base} : {}),
  };
}

/** The matrix in fixtures/preview/handcheck-matrix.json (see its _comment). */
export function handcheck(): PreviewMatrix {
  const j = JSON.parse(readFileSync(resolve(__dirname, '../../../../fixtures/preview/handcheck-matrix.json'), 'utf8'));
  return mkMatrix({names: j.names, oppWeight: j.oppWeight, dealt: j.dealt, taken: j.taken});
}

/** Sets from a paste in fixtures/pastes. */
export const loadSets = (name: string) => parsePaste(readFileSync(resolve(__dirname, `../../../../fixtures/pastes/${name}.txt`), 'utf8')).sets;
