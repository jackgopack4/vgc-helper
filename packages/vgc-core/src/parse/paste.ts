import {Teams} from '@pkmn/sets';
import {FORMAT, isLegalSpecies, toId} from '../format';
import {canonicalName, lookupSpecies} from '../dex';
import {STAT_IDS, type PokemonSet, type StatPoints, type UnknownEntity, type Warning} from '../types';

export interface PasteResult {
  sets: PokemonSet[];
  /** Rule violations. A non-empty list means the team is not legal. */
  errors: Warning[];
  /** Non-fatal findings, including UnknownEntity for names missing from gen 0. */
  warnings: (Warning | UnknownEntity)[];
}

const zeroPoints = (): StatPoints => ({hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0});

/** Parse PokePaste / Showdown text. Never throws on user input. */
export function parsePaste(text: string): PasteResult {
  const result: PasteResult = {sets: [], errors: [], warnings: []};
  const err = (code: string, message: string, index?: number) => result.errors.push({code, message, index});
  const warn = (code: string, message: string, index?: number) => result.warnings.push({code, message, index});
  const unknown = (kind: UnknownEntity['kind'], name: string, index: number) =>
    result.warnings.push({code: 'UnknownEntity', kind, name, message: `${kind} "${name}" is not in Champions data`, index});

  if (typeof text !== 'string' || !text.trim()) {
    err('EmptyPaste', 'paste is empty');
    return result;
  }
  let imported: ReturnType<typeof Teams.importTeam>;
  try {
    imported = Teams.importTeam(text.replace(/\r\n?/g, '\n'));
  } catch (e) {
    err('ParseFailed', `could not parse paste: ${(e as Error).message}`);
    return result;
  }
  const raw = imported?.team ?? [];
  if (raw.length === 0) {
    err('NoSets', 'no Pokémon found in paste');
    return result;
  }
  if (raw.length > FORMAT.teamSize) err('TeamTooLarge', `team has ${raw.length} Pokémon, max ${FORMAT.teamSize}`);

  raw.forEach((s, i) => {
    const speciesName = s.species ?? '';
    const label = speciesName || `#${i + 1}`;

    // species
    const sp = canonicalName('species', speciesName);
    if (!sp) unknown('species', speciesName, i);
    if (!isLegalSpecies(sp ?? speciesName)) err('IllegalSpecies', `${sp ?? speciesName} is not legal in ${FORMAT.name}`, i);

    // stat points (Champions: 0-32 each, capped total). @pkmn/sets stores them in `evs`.
    const statPoints = zeroPoints();
    if (!s.evs || STAT_IDS.every(k => !s.evs![k])) {
      warn('NoStatPoints', `${label} has no EVs line, assuming all stat points 0`, i);
    }
    let total = 0;
    for (const k of STAT_IDS) {
      const v = s.evs?.[k] ?? 0;
      if (!Number.isInteger(v) || v < 0 || v > FORMAT.maxStatPoint) {
        err('StatPointRange', `${label} ${k} stat points ${v} not in 0-${FORMAT.maxStatPoint}`, i);
      }
      statPoints[k] = v;
      total += v;
    }
    if (total > FORMAT.statPointTotal) err('StatPointTotal', `${label} stat points total ${total} exceeds ${FORMAT.statPointTotal}`, i);

    // item / ability / moves
    let item = s.item || undefined;
    if (item) {
      const c = canonicalName('item', item);
      if (c) item = c; else unknown('item', item, i);
    }
    let ability = s.ability || undefined;
    if (ability) {
      const c = canonicalName('ability', ability);
      if (c) ability = c; else unknown('ability', ability, i);
    }
    const moves = (s.moves ?? []).map(m => {
      const c = canonicalName('move', m);
      if (!c) unknown('move', m, i);
      return c ?? m;
    });
    if (moves.length < 1 || moves.length > FORMAT.maxMoves) err('MoveCount', `${label} has ${moves.length} moves, need 1-${FORMAT.maxMoves}`, i);
    if (new Set(moves.map(toId)).size !== moves.length) err('DuplicateMove', `${label} repeats a move`, i);

    let nature = s.nature;
    if (!nature) {
      nature = 'Serious';
      warn('NoNature', `${label} has no nature, assuming Serious`, i);
    }
    const level = s.level ?? FORMAT.level;
    if (level !== FORMAT.level) warn('LevelAdjusted', `${label} level ${level} is adjusted to ${FORMAT.level} in ${FORMAT.name}`, i);

    result.sets.push({
      species: sp ?? speciesName,
      nickname: s.name && toId(s.name) !== toId(speciesName) ? s.name : undefined,
      item, ability, nature, moves, statPoints,
      level: FORMAT.level,
      gender: s.gender || undefined,
      teraType: s.teraType || undefined,
    });
  });

  // team-wide clauses
  const seenItems = new Map<string, number>();
  const seenSpecies = new Map<string, number>();
  result.sets.forEach((s, i) => {
    if (s.item) {
      const k = toId(s.item);
      if (seenItems.has(k)) err('ItemClause', `${s.item} is on both #${seenItems.get(k)! + 1} and #${i + 1}`, i);
      else seenItems.set(k, i);
    }
    const base = (lookupSpecies(s.species) as {baseSpecies?: string} | undefined)?.baseSpecies ?? s.species;
    const k = toId(base);
    if (seenSpecies.has(k)) err('SpeciesClause', `${base} appears on #${seenSpecies.get(k)! + 1} and #${i + 1}`, i);
    else seenSpecies.set(k, i);
  });
  return result;
}
