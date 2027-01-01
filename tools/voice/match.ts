/**
 * Matches a transcript against a small set of names (methods A and B of plans/voice-input-research.md, section 4).
 * Pure and deterministic. It stays in tools/ until the reading test shows that voice is used.
 */

export interface MatchSettings {
  /** A name is accepted only with at least this score. */
  minScore: number;
  /** ...and only if it leads the second by at least this. An exact spelling needs no margin. */
  margin: number;
}
/** Not fitted: no real speech has been logged yet. Fit both on block 1 of the reading test. */
export const MATCH_SETTINGS: MatchSettings = {minScore: 0.6, margin: 0.1};

export interface Scored {name: string; score: number; spelling: number}
export interface Match {
  /** Best first. */
  ranked: Scored[];
  /** The name taken without asking, if any. */
  accepted?: string;
}

export const toId = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const FRONT = 'eiy';
/**
 * A coarse key for how a word sounds: ph→f, ck→k, soft and hard c and g, z→s, v→f, d→t, b→p; ch, sh and th are one sound;
 * w is dropped; vowels, y and h are dropped after marking a leading vowel; doubled sounds are merged.
 */
export function soundKey(text: string): string {
  const s = text.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ph/g, 'f').replace(/ck/g, 'k');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i], next = s[i + 1] ?? '';
    if (next === 'h' && (c === 'c' || c === 's' || c === 't')) { out += c === 'c' ? 'C' : c === 's' ? 'S' : 'T'; i++; continue; }
    let k = c;
    if (c === 'c') k = FRONT.includes(next) && next ? 's' : 'k';
    else if (c === 'g') k = FRONT.includes(next) && next ? 'j' : 'k';
    else if (c === 'z') k = 's';
    else if (c === 'v') k = 'f';
    else if (c === 'd') k = 't';
    else if (c === 'b') k = 'p';
    else if (c === 'q') k = 'k';
    if (k === 'w') continue;
    if ('aeiouyh'.includes(k)) { if (i === 0 && 'aeiou'.includes(k)) out += 'A'; continue; }
    if (out[out.length - 1] !== k) out += k;
  }
  return out;
}

/** Optimal string alignment distance: edits and swaps of neighbours. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({length: a.length + 1}, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const similarity = (a: string, b: string): number => (a && b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0);

interface Keyed {id: string; key: string}
const cache = new Map<string, Keyed>();
const keyed = (name: string): Keyed => {
  let k = cache.get(name);
  if (!k) cache.set(name, (k = {id: toId(name), key: soundKey(name)}));
  return k;
};

/** Candidates best first. The score is the better of spelling and sound; ties go to spelling, then to the earlier candidate. */
export function rankNames(heard: string, candidates: readonly string[]): Scored[] {
  const h = {id: toId(heard), key: soundKey(heard)};
  return [...new Set(candidates)]
    .map((name, order) => {
      const c = keyed(name);
      const spelling = similarity(h.id, c.id);
      return {name, spelling, score: Math.max(spelling, similarity(h.key, c.key)), order};
    })
    .sort((a, b) => b.score - a.score || b.spelling - a.spelling || a.order - b.order)
    .map(({name, score, spelling}) => ({name, score, spelling}));
}

export function decide(ranked: readonly Scored[], settings: MatchSettings = MATCH_SETTINGS): string | undefined {
  const [first, second] = ranked;
  if (!first) return undefined;
  if (first.spelling === 1) return first.name;
  if (first.score < settings.minScore) return undefined;
  return first.score - (second?.score ?? 0) >= settings.margin - 1e-9 ? first.name : undefined;
}

const dexCache = new WeakMap<readonly string[], Map<string, Scored[]>>();
/** As `rankNames`, remembered: the wider pools are the whole dex. */
function rankWide(heard: string, pool: readonly string[]): Scored[] {
  let byHeard = dexCache.get(pool);
  if (!byHeard) dexCache.set(pool, (byHeard = new Map()));
  let out = byHeard.get(heard);
  if (!out) byHeard.set(heard, (out = rankNames(heard, pool).slice(0, 3)));
  return out;
}

/**
 * `candidates` are the names possible at this point. `wider` holds every other name: when one of those matches clearly better
 * (by the margin), nothing is accepted and it is offered first, so a name outside the set is only ever taken with a confirmation.
 */
export function matchName(heard: string, candidates: readonly string[], settings: MatchSettings = MATCH_SETTINGS, wider?: readonly string[]): Match {
  const ranked = rankNames(heard, candidates);
  const outside = wider ? rankWide(heard, wider)[0] : undefined;
  if (outside && outside.score - (ranked[0]?.score ?? 0) >= settings.margin - 1e-9) return {ranked: [outside, ...ranked]};
  return {ranked, accepted: decide(ranked, settings)};
}
