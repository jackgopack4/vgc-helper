/**
 * Stat points for "me" in a replay (M8 plan, Decision 4). The log never carries stat points: the open team sheet
 * (`|showteam|`, sim/battle.ts:3249-3297) has `evs: null`. Two rules, both deterministic:
 *  - `usage`: the species' most used spread whose nature equals the sheet's nature; with none, the archetype.
 *  - `archetype`: always the `genericSpreads` archetype that fits the nature (S5 compares the two rules).
 */
import {genericSpreads, isLegalSpread, usageFor, type Archetype, type SpreadArr} from '../../packages/vgc-core/src';

export type SpRule = 'usage' | 'archetype';

/** What was chosen for one mon, kept so a report can say how much the guess matters. */
export interface SpChoice {
  species: string;
  nature: string;
  rule: SpRule;
  /** `usage` = a usage spread matched the nature; `archetype` = the archetype by rule; `archetype-fallback` = the usage rule found no spread. */
  source: 'usage' | 'archetype' | 'archetype-fallback';
  sp: SpreadArr;
  tag?: Archetype;
  share?: number;
}

const SPEED_UP = new Set(['timid', 'jolly', 'hasty', 'naive']);
const SPEED_DOWN = new Set(['brave', 'quiet', 'relaxed', 'sassy']);

/** The archetype for a nature: speed-raising natures are `fast`, speed-lowering ones or a Trick Room set are `trickroom`, else `bulky`. */
export function archetypeFor(nature: string, moves: readonly string[]): Archetype {
  const n = nature.toLowerCase();
  if (SPEED_UP.has(n)) return 'fast';
  if (SPEED_DOWN.has(n) || moves.some(m => m.toLowerCase().replace(/[^a-z]/g, '') === 'trickroom')) return 'trickroom';
  return 'bulky';
}

export function chooseStatPoints(species: string, nature: string, moves: readonly string[], rule: SpRule): SpChoice {
  if (rule === 'usage') {
    const spreads = [...(usageFor(species)?.spreads ?? [])].sort((a, b) => b.share - a.share);
    const hit = spreads.find(s => s.nature.toLowerCase() === nature.toLowerCase() && isLegalSpread(s.sp));
    if (hit) return {species, nature, rule, source: 'usage', sp: hit.sp, share: hit.share};
  }
  const tag = archetypeFor(nature, moves);
  const g = genericSpreads(species, nature).find(x => x.tag === tag)!;
  return {species, nature, rule, source: rule === 'usage' ? 'archetype-fallback' : 'archetype', sp: g.sp, tag};
}


