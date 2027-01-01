import legalData from '../../data/legal-mD.json';
import {canonicalName, gen} from '../dex';
import {toId} from '../format';

export type NameKind = 'species' | 'move' | 'item' | 'ability';
export type NameResult =
  | {ok: true; name: string; guessed: boolean}
  | {ok: false; code: 'UnknownName' | 'AmbiguousName'; message: string; candidates: string[]};

interface Entry {name: string; id: string}
const entries = (names: readonly string[]): Entry[] => names.map(name => ({name, id: toId(name)}));

let legalSpecies: Entry[] | undefined;
let allMoves: Entry[] | undefined;
/** Legal Reg M-D species, as canonical gen 0 names. */
export const legalSpeciesNames = (): readonly string[] => (legalSpecies ??= entries(
  (legalData as {species: string[]}).species.map(s => canonicalName('species', s) ?? s))).map(e => e.name);
const moveNames = (): Entry[] => (allMoves ??= entries([...(gen.moves as Iterable<{name: string}>)].map(m => m.name).filter(n => n !== '(No Move)')));

let allItems: Entry[] | undefined;
let allAbilities: Entry[] | undefined;
const itemNames = (): Entry[] => (allItems ??= entries([...(gen.items as Iterable<{name: string}>)].map(i => i.name)));
const abilityNames = (): Entry[] => (allAbilities ??= entries([...(gen.abilities as Iterable<{name: string}>)].map(a => a.name).filter(n => n !== 'No Ability')));

/** Optimal string alignment distance (insert, delete, substitute, swap two neighbors). */
export function editDistance(a: string, b: string): number {
  const n = a.length, m = b.length;
  if (!n) return m;
  if (!m) return n;
  const d: number[][] = [];
  for (let i = 0; i <= n; i++) { d.push(new Array<number>(m + 1).fill(0)); d[i][0] = i; }
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[n][m];
}

/** "mega charizard y", "megacharizardy", "mega staraptor": the ids that the Mega forme could have. */
function megaIds(id: string): string[] {
  if (!id.startsWith('mega') || id.length <= 4) return [];
  const rest = id.slice(4);
  const out = [`${rest}mega`];
  if (/[xyz]$/.test(rest) && rest.length > 2) out.push(`${rest.slice(0, -1)}mega${rest.slice(-1)}`);
  return out;
}

const tolerance = (len: number): number => (len <= 3 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : 3);
const show = (xs: string[]): string => xs.slice(0, 4).join(', ') + (xs.length > 4 ? ', …' : '');

function fuzzy(kind: NameKind, input: string, id: string, pool: readonly Entry[]): NameResult | undefined {
  if (id.length >= 3) {
    let pre = pool.filter(e => e.id.startsWith(id));
    // "Garch" matches Garchomp and its Mega formes: the shorter name that the others extend stands for them.
    pre = pre.filter(e => !pre.some(o => o !== e && e.id.startsWith(o.id)));
    if (pre.length === 1) return {ok: true, name: pre[0].name, guessed: true};
    if (pre.length > 1) return {ok: false, code: 'AmbiguousName', candidates: pre.map(e => e.name), message: `"${input}" could be ${show(pre.map(e => e.name))}: say which ${kind}`};
  }
  const t = tolerance(id.length);
  if (t === 0) return undefined;
  const scored = pool.map(e => ({e, d: editDistance(id, e.id)})).filter(x => x.d <= t).sort((a, b) => a.d - b.d);
  if (!scored.length) return undefined;
  const close = scored.filter(x => x.d <= scored[0].d + 1);
  if (close.length > 1) {
    const names = close.map(x => x.e.name);
    return {ok: false, code: 'AmbiguousName', candidates: names, message: `"${input}" is close to ${show(names)}: say which ${kind}`};
  }
  return {ok: true, name: scored[0].e.name, guessed: true};
}

/**
 * Resolve a typed name to a canonical gen 0 name. Order: the exact name (with Mega aliases for species), then each pool in turn
 * (prefix, then edit distance). With no pool, the search covers the legal species or every move. Two close matches give an
 * `AmbiguousName` result that names both; one is never picked silently. Never throws.
 */
export function resolveName(kind: NameKind, input: string, ...pools: (readonly string[])[]): NameResult {
  const id = toId(typeof input === 'string' ? input : '');
  if (!id) return {ok: false, code: 'UnknownName', candidates: [], message: `missing ${kind} name`};
  for (const cid of kind === 'species' ? [id, ...megaIds(id)] : [id]) {
    const c = canonicalName(kind, cid);
    if (c) return {ok: true, name: c, guessed: false};
  }
  legalSpeciesNames();
  const all = kind === 'species' ? legalSpecies! : kind === 'move' ? moveNames() : kind === 'item' ? itemNames() : abilityNames();
  const list = [...pools.map(entries), all];
  let ambiguous: NameResult | undefined;
  for (const pool of list) {
    const r = fuzzy(kind, input, id, pool);
    if (r?.ok) return r;
    if (r && !ambiguous) ambiguous = r;
  }
  return ambiguous ?? {ok: false, code: 'UnknownName', candidates: [], message: `unknown ${kind} "${input.trim()}"`};
}
