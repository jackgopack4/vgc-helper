import {Generations} from '@smogon/calc';

export interface LegalList {
  format: string;
  source: string;
  /** Pinned pokemon-showdown commit SHA the lists were built from. */
  ref: string;
  species: string[]; // calc gen 0 species names
  unresolved: string[]; // Showdown ids legal in the format but not found in calc gen 0
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Split a Showdown `export const X = { id: {...}, ... }` file into id -> body text. */
export function parseEntries(src: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /^\t([a-z0-9]+): \{\n([\s\S]*?)^\t\},?$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) out.set(m[1], m[2]);
  return out;
}

// Showdown base ids that the calc splits into formes.
const ID_ALIASES: Record<string, string> = {aegislash: 'aegislashshield'};
const BANNED_TAGS = ['Mythical', 'Restricted Legendary'];

export function buildLegalList(formatsDataSrc: string, pokedexSrc: string, source: string, ref: string): LegalList {
  const fd = parseEntries(formatsDataSrc);
  const dex = parseEntries(pokedexSrc);
  const gen = Generations.get(0 as any);
  const species: string[] = [];
  const unresolved: string[] = [];
  for (const [id, body] of fd) {
    if (/isNonstandard:/.test(body)) continue;
    if (/tier: "Illegal"/.test(body)) continue;
    const dexBody = dex.get(id) ?? '';
    if (BANNED_TAGS.some(t => dexBody.includes(`"${t}"`))) continue;
    if (id === 'greninjabond') continue;
    const sp = gen.species.get((ID_ALIASES[id] ?? id) as any);
    if (sp) species.push(sp.name);
    else unresolved.push(id);
  }
  species.sort();
  unresolved.sort();
  return {format: 'gen9championsvgc2026regmd', source, ref, species, unresolved};
}
export {norm};
