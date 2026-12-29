import {Generations} from '@smogon/calc';
import {toId} from './format';
import {previewAlias} from './data/formes';

/** Champions data (calc gen 0). The only data source for names and stats. */
export const gen = Generations.get(0 as any);

export type EntityKind = 'species' | 'item' | 'ability' | 'move';

/** 'Aegislash' (the preview name) resolves to its entering forme; every other name is looked up as given. */
export function lookupSpecies(name: string) { return gen.species.get(toId(previewAlias(name)) as any); }
export function lookupItem(name: string) { return gen.items.get(toId(name) as any); }
export function lookupAbility(name: string) { return gen.abilities.get(toId(name) as any); }
export function lookupMove(name: string) { return gen.moves.get(toId(name) as any); }

/** Canonical gen 0 name, or undefined if the entity is not in gen 0. */
export function canonicalName(kind: EntityKind, name: string): string | undefined {
  const e = kind === 'species' ? lookupSpecies(name)
    : kind === 'item' ? lookupItem(name)
    : kind === 'ability' ? lookupAbility(name)
    : lookupMove(name);
  return e ? (e as {name: string}).name : undefined;
}
