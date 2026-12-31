// Frozen copy of preview/matrix.ts as of commit f7a9fa2, before the stepped team preview. reference-preview.ts uses it.
// Never edit this file. Only the import paths differ from the original.
import {calcStats} from '../../../packages/vgc-core/src/calc/damage';
import {lookupMove, lookupSpecies} from '../../../packages/vgc-core/src/dex';
import {toId} from '../../../packages/vgc-core/src/format';
import {expectedDamage, moveProbs, outspeedProb} from '../../../packages/vgc-core/src/infer/query';
import {moveCategory, typeEffectiveness} from '../../../packages/vgc-core/src/infer/rules';
import type {Warning} from '../../../packages/vgc-core/src/types';
import type {PreviewConfig} from '../../../packages/vgc-core/src/preview/config';
import {oppWeights, usageAffinity} from '../../../packages/vgc-core/src/preview/oppweights';
import {buildPreviewState, type PreviewState} from '../../../packages/vgc-core/src/preview/input';
import {moveRolesOf} from '../../../packages/vgc-core/src/preview/roles';
import {toMyCalcMon} from '../../../packages/vgc-core/src/state/select';
import type {BattleState} from '../../../packages/vgc-core/src/state/types';
import type {BaseRows, DealtCell, PreviewInput, PreviewMatrix, PreviewOptions, SpeedCell, TakenCell} from '../../../packages/vgc-core/src/preview/types';

export interface JobProgress {done: boolean; cellsDone: number; cellsTotal: number}
export interface MatrixResult {
  matrix: PreviewMatrix;
  /** Input warnings first, then matrix warnings. */
  warnings: Warning[];
  names: {me: string[]; opp: string[]};
  calcs: {computed: number; hits: number};
  /** False when the input cannot give options (too few sets, no opponent). */
  usable: boolean;
}

/**
 * A resumable matrix build. One work unit is one (my mon, opponent mon) cell: damage both ways plus speed.
 * The core has no clock, so the caller picks `maxCells` per frame from its own timing.
 */
export interface PreviewJob {
  run(maxCells: number): JobProgress;
  /** The finished matrix, or undefined before `done`. */
  result(): MatrixResult | undefined;
}

const pressureOf = (cfg: PreviewConfig, move: string, meanPct: number, koProb: number): number => {
  const rel = cfg.reliability[toId(move)] ?? 1;
  return rel * (cfg.koBlend * koProb + (1 - cfg.koBlend) * Math.min(1, meanPct / 100));
};
const byPressureThenName = (a: {move: string; pressure: number}, b: {move: string; pressure: number}) =>
  b.pressure - a.pressure || (a.move < b.move ? -1 : a.move > b.move ? 1 : 0);
const isSpread = (move: string | undefined): boolean => {
  const t = move ? (lookupMove(move) as {target?: string} | undefined)?.target : undefined;
  return t === 'allAdjacentFoes' || t === 'allAdjacent';
};
const TYPES = ['Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'];
/** Ability to the move type it makes the holder immune to. */
export const IMMUNITY_ABILITIES: Record<string, string> = {
  levitate: 'Ground', eartheater: 'Ground', flashfire: 'Fire', waterabsorb: 'Water', stormdrain: 'Water', dryskin: 'Water',
  voltabsorb: 'Electric', lightningrod: 'Electric', motordrive: 'Electric', sapsipper: 'Grass',
};
const immunitiesOf = (species: string, ability?: string): string[] => {
  const types = (lookupSpecies(species) as {types?: string[]} | undefined)?.types ?? [];
  const out = new Set(TYPES.filter(t => types.length > 0 && typeEffectiveness(t, types) === 0));
  const ab = IMMUNITY_ABILITIES[toId(ability ?? '')];
  if (ab) out.add(ab);
  return [...out];
};
const LOW_CONF_FLAGS = ['NoUsageData', 'NatureNotInUsage', 'EvidenceContradictsAll'];

const emptyDealt = (v: number): DealtCell => ({meanPct: 0, koProb: 0, pressure: v, moves: [], spread: false});
const emptyTaken = (v: number): TakenCell => ({meanPct: 0, koProb: 0, pressure: v, moves: []});

/** Mean of the top two `taken` pressures per opponent mon (usable rows only). */
function threatOf(taken: TakenCell[][], nOpp: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < nOpp; j++) {
    const col = taken.map(row => row[j].pressure).sort((a, b) => b - a).slice(0, 2);
    out.push(col.length ? col.reduce((s, x) => s + x, 0) / col.length : 0);
  }
  return out;
}

/** Start a resumable matrix build. Never throws. */
export function createPreviewJob(input: PreviewInput, opts: PreviewOptions = {}): PreviewJob {
  const ps: PreviewState = buildPreviewState(input, opts);
  const cfg = ps.config;
  const {state} = ps;
  const forms = opts.forms ?? 'worst';
  const nMe = ps.usable ? state.sides.me.team.length : 0;
  const nOpp = ps.usable ? state.sides.opp.team.length : 0;
  const mainTotal = nMe * nOpp;
  const names = {me: state.sides.me.team.map(m => m.species), opp: state.sides.opp.team.map(m => m.species)};

  const warnings = new Map<string, Warning>();
  const warn = (w: Warning) => { const k = `${w.code}|${w.message}`; if (!warnings.has(k)) warnings.set(k, w); };
  const excluded = new Set(cfg.excluded.map(toId));

  const dealt: DealtCell[][] = Array.from({length: nMe}, () => Array<DealtCell>(nOpp));
  const taken: TakenCell[][] = Array.from({length: nMe}, () => Array<TakenCell>(nOpp));
  const speed: SpeedCell[][] = Array.from({length: nMe}, () => Array<SpeedCell>(nOpp));
  const roles = state.sides.me.team.map(m => (m.set ? moveRolesOf(m.set) : moveRolesOf({species: m.species, nature: 'Hardy', moves: [], statPoints: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0}, level: 50})));

  // Two or more Mega holders: each also gets rows with the holder in base forme (it did not Mega Evolve).
  const holders = ps.baseState && nMe ? roles.map((r, i) => (r.megaHolder ? i : -1)).filter(i => i >= 0) : [];
  const baseOn = !!ps.baseState && holders.length >= 2;
  const baseOut = baseOn ? holders.map(() => ({
    dealt: [Array<DealtCell>(nOpp)], taken: [Array<TakenCell>(nOpp)], speed: [Array<SpeedCell>(nOpp)],
  })) : [];
  const total = mainTotal + (baseOn ? holders.length * nOpp : 0);

  // My damaging moves, once per mon.
  const myMoves: string[][] = state.sides.me.team.map(m => {
    const out: string[] = [];
    for (const mv of m.set?.moves ?? []) {
      const ws: Warning[] = [];
      const cat = moveCategory(mv, ws);
      ws.forEach(warn);
      const name = (lookupMove(mv) as {name?: string} | undefined)?.name;
      if (!name || (cat !== 'Physical' && cat !== 'Special') || excluded.has(toId(name)) || out.includes(name)) continue;
      out.push(name);
    }
    return out;
  });
  // Each opponent mon's most likely damaging moves, once per mon.
  const oppMoves: {move: string; p: number}[][] = [];
  for (let j = 0; j < nOpp; j++) {
    if (ps.unknownOpp[j]) { oppMoves.push([]); continue; }
    const probs = moveProbs(state, j);
    const list: {move: string; p: number}[] = [];
    for (const [mv, p] of Object.entries(probs)) {
      const cat = moveCategory(mv);
      if ((cat === 'Physical' || cat === 'Special') && !excluded.has(toId(mv))) list.push({move: mv, p});
    }
    list.sort((a, b) => b.p - a.p || (a.move < b.move ? -1 : a.move > b.move ? 1 : 0));
    oppMoves.push(list.slice(0, cfg.oppMoves));
  }

  let cursor = 0;
  let spent = {computed: 0, hits: 0};
  let finished: MatrixResult | undefined;

  type Out = {dealt: DealtCell[][]; taken: TakenCell[][]; speed: SpeedCell[][]};
  /** One cell: my mon `i` against opponent `j`, read from state `st`, written to row `row` of `o`. */
  const doCell = (st: BattleState, i: number, j: number, o: Out, row: number) => {
    const dealt = o.dealt, taken = o.taken, speed = o.speed;
    if (ps.unusableMe[i]) { dealt[row][j] = emptyDealt(0); taken[row][j] = emptyTaken(0); speed[row][j] = {first: 0.5, firstTW: 0.5, firstTR: 0.5}; return; }
    if (ps.unknownOpp[j]) { dealt[row][j] = emptyDealt(cfg.neutral); taken[row][j] = emptyTaken(cfg.neutral); speed[row][j] = {first: 0.5, firstTW: 0.5, firstTR: 0.5}; return; }
    const me = {side: 'me' as const, idx: i};
    const op = {side: 'opp' as const, idx: j};
    // damage I deal
    const dm: DealtCell['moves'] = [];
    for (const mv of myMoves[i]) {
      const r = expectedDamage(st, me, mv, op, {forms});
      r.warnings.forEach(warn);
      dm.push({move: mv, meanPct: r.meanPct, koProb: r.koProb, pressure: pressureOf(cfg, mv, r.meanPct, r.koProb)});
    }
    dm.sort(byPressureThenName);
    const db = dm[0];
    dealt[row][j] = db
      ? {best: db.move, meanPct: db.meanPct, koProb: db.koProb, pressure: db.pressure, moves: dm, spread: isSpread(db.move)}
      : emptyDealt(0);
    // damage I take: E[max] over their likely moves
    const tm: TakenCell['moves'] = [];
    for (const {move: mv, p} of oppMoves[j]) {
      const r = expectedDamage(st, op, mv, me, {forms});
      r.warnings.forEach(warn);
      tm.push({move: mv, p, meanPct: r.meanPct, koProb: r.koProb, pressure: pressureOf(cfg, mv, r.meanPct, r.koProb)});
    }
    tm.sort(byPressureThenName);
    let e = 0, miss = 1, best: TakenCell['moves'][number] | undefined, bestScore = -1;
    for (const m of tm) {
      const p = Math.min(1, m.p);
      e += m.pressure * p * miss;
      miss *= 1 - p;
      if (m.p * m.pressure > bestScore) { bestScore = m.p * m.pressure; best = m; }
    }
    taken[row][j] = {best: best?.move, meanPct: best?.meanPct ?? 0, koProb: best?.koProb ?? 0, pressure: e, moves: tm};
    // speed
    const first = (field?: {trickRoom?: boolean; sides?: {me: {tailwind: boolean}}}) => {
      const r = outspeedProb(st, j, me, {forms, field});
      return r.oppSecond + r.tie / 2;
    };
    speed[row][j] = {first: first(), firstTW: first({sides: {me: {tailwind: true}}}), firstTR: first({trickRoom: true})};
  };

  const finish = (): MatrixResult => {
    // Low-confidence columns are pulled toward `neutral`. Per-move entries keep their raw values.
    const oppShrink = state.sides.opp.team.map((_, j) => {
      if (ps.unknownOpp[j]) return 1;
      const m = state.inference?.opp[j];
      return m && (m.lowConfidence || m.mode === 'default' || m.flags.some(f => LOW_CONF_FLAGS.includes(f))) ? cfg.lowConfShrink : 0;
    });
    const shrink = (d: DealtCell, t: TakenCell, j: number): [DealtCell, TakenCell] => {
      const s = oppShrink[j];
      return s > 0 && s < 1
        ? [{...d, pressure: (1 - s) * d.pressure + s * cfg.neutral}, {...t, pressure: (1 - s) * t.pressure + s * cfg.neutral}]
        : [d, t];
    };
    for (let i = 0; i < nMe; i++) for (let j = 0; j < nOpp; j++) {
      if (!ps.unusableMe[i]) [dealt[i][j], taken[i][j]] = shrink(dealt[i][j], taken[i][j], j);
    }
    const base: Record<number, BaseRows> = {};
    holders.forEach((h, k) => {
      if (!baseOn) return;
      const o = baseOut[k];
      if (!ps.unusableMe[h]) for (let j = 0; j < nOpp; j++) [o.dealt[0][j], o.taken[0][j]] = shrink(o.dealt[0][j], o.taken[0][j], j);
      const c = toMyCalcMon(ps.baseState!.sides.me.team[h]);
      base[h] = {dealt: o.dealt[0], taken: o.taken[0], speed: o.speed[0], immuneTo: immunitiesOf(c.species, c.ability)};
    });
    const oppFlags = state.sides.opp.team.map((_, j) => {
      const f = [...(state.inference?.opp[j]?.flags ?? [])];
      if (ps.unknownOpp[j] && !f.includes('UnknownSpecies')) f.push('UnknownSpecies');
      return f;
    });
    const matrix: PreviewMatrix = {
      n: {me: nMe, opp: nOpp}, dealt, taken, speed,
      oppWeight: oppWeights(threatOf(taken, nOpp), usageAffinity(names.opp.map((sp, j) => (ps.unknownOpp[j] ? '' : sp))), cfg.oppWeights),
      oppShrink, oppFlags, roles: nMe ? roles : [], names,
      immuneTo: nMe ? state.sides.me.team.map(m => immunitiesOf(m.set?.species ?? m.species, m.set?.ability)) : [],
      ...(baseOn ? {base} : {}),
    };
    return {matrix, warnings: [...ps.warnings, ...warnings.values()], names, calcs: {...spent}, usable: ps.usable};
  };

  return {
    run(maxCells: number): JobProgress {
      if (!finished) {
        const before = calcStats();
        const stop = Math.min(total, cursor + (Number.isFinite(maxCells) ? Math.max(0, Math.floor(maxCells)) : total));
        for (; cursor < stop; cursor++) {
          if (cursor < mainTotal) doCell(state, Math.floor(cursor / nOpp), cursor % nOpp, {dealt, taken, speed}, Math.floor(cursor / nOpp));
          else {
            const k = Math.floor((cursor - mainTotal) / nOpp);
            doCell(ps.baseState!, holders[k], (cursor - mainTotal) % nOpp, baseOut[k], 0);
          }
        }
        const after = calcStats();
        spent = {computed: spent.computed + after.computed - before.computed, hits: spent.hits + after.hits - before.hits};
        if (cursor >= total) finished = finish();
      }
      return {done: !!finished, cellsDone: cursor, cellsTotal: total};
    },
    result: () => finished,
  };
}

/** Build the whole matrix in one call. Needs the calc. */
export function buildPreviewMatrix(input: PreviewInput, opts: PreviewOptions = {}): MatrixResult {
  const job = createPreviewJob(input, opts);
  job.run(Infinity);
  return job.result()!;
}
