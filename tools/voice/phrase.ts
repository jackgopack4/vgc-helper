/** Splits a transcript into the slots of the phrase grammar, trying every split and keeping the best. */
import {MATCH_SETTINGS, matchName, soundKey, toId, type Match, type MatchSettings, type Scored} from './match';

export type NameKind = 'actor' | 'move' | 'target' | 'item' | 'ability';
export interface Pools {species: readonly string[]; moves: readonly string[]; items: readonly string[]; abilities: readonly string[]}
export interface Candidates extends Pools {
  /** Every name there is, for names outside the set: see `matchName`. */
  wider?: Pools;
}
export interface ParsedSlot {
  kind: NameKind | 'number' | 'result' | 'word';
  /** The words heard for this slot. */
  heard: string;
  /** The name accepted, the number, or the keyword. Undefined: the user would be asked. */
  value?: string;
  ranked?: Scored[];
  their?: boolean;
}

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Lower-case words, without punctuation; number words become digits; "there" and "they're" become "their". */
export function tokens(text: string): string[] {
  const words = text.toLowerCase().replace(/they're/g, 'their').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const tens = TENS.indexOf(w);
    if (tens >= 0) {
      const unit = UNITS.indexOf(words[i + 1]);
      if (unit > 0 && unit < 10) i++;
      out.push(String((tens + 2) * 10 + (unit > 0 && unit < 10 ? unit : 0)));
    } else if (w === 'hundred') {
      if (out[out.length - 1] === '1' || out[out.length - 1] === 'a') out.pop();
      out.push('100');
    } else if (UNITS.includes(w)) {
      out.push(String(UNITS.indexOf(w)));
    } else out.push(w === 'there' ? 'their' : w);
  }
  return out;
}

const RESULTS = ['failed', 'missed', 'blocked'];
const STATUSES = ['burned', 'paralyzed', 'asleep', 'frozen', 'poisoned'];
const keyword = (token: string | undefined, words: readonly string[]): string | undefined =>
  token === undefined ? undefined : words.find(w => w === token || (token.length > 2 && soundKey(w) === soundKey(token)));

/** The longest name, in words, that a slot takes. Recognisers split coined names. */
const MAX_WORDS = 4;

interface Parse {slots: ParsedSlot[]; total: number}

/** The best reading of `text` as one phrase, or no slots when no grammar line fits. */
export function parsePhrase(text: string, candidates: Candidates, settings: MatchSettings = MATCH_SETTINGS): ParsedSlot[] {
  const t = tokens(text);
  const poolOf: Record<NameKind, keyof Pools> = {actor: 'species', target: 'species', move: 'moves', item: 'items', ability: 'abilities'};
  const memo = new Map<string, Match>();
  let best: Parse | undefined;
  const offer = (slots: ParsedSlot[], total: number) => {
    if (!best || total > best.total + 1e-9 || (total > best.total - 1e-9 && slots.length < best.slots.length)) best = {slots, total};
  };
  /** Each way to read a name starting at `i`. */
  const names = (kind: NameKind, i: number): {slot: ParsedSlot; end: number; total: number}[] => {
    const their = (kind === 'actor' || kind === 'target') && t[i] === 'their';
    const from = their ? i + 1 : i;
    const out = [];
    for (let end = from + 1; end <= Math.min(t.length, from + MAX_WORDS); end++) {
      const heard = t.slice(from, end).join(' ');
      const key = `${kind}|${heard}`;
      let m = memo.get(key);
      if (!m) memo.set(key, (m = matchName(heard, candidates[poolOf[kind]], settings, candidates.wider?.[poolOf[kind]])));
      const ranked = m.ranked.slice(0, 5);
      if (!ranked.length) continue;
      const slot: ParsedSlot = {kind, heard, ranked, value: m.accepted, ...(their ? {their} : {})};
      out.push({slot, end, total: ranked[0].score * (end - from) + (their ? 1 : 0)});
    }
    return out;
  };
  const word = (kind: ParsedSlot['kind'], value: string, heard: string): ParsedSlot => ({kind, value, heard});
  const end = t.length;

  for (const a of names('actor', 0)) {
    const i = a.end, head = [a.slot];
    const rest = end - i;
    if (rest === 1) {
      if (/^\d+$/.test(t[i])) offer([...head, word('number', t[i], t[i])], a.total + 1);
      for (const w of ['down', 'mega', ...STATUSES]) if (keyword(t[i], [w])) offer([...head, word('word', w, t[i])], a.total + 1);
      if (keyword(t[i], RESULTS)) offer([...head, word('result', keyword(t[i], RESULTS)!, t[i])], a.total + 1);
    }
    if (keyword(t[i], ['in'])) {
      if (rest === 1) offer([...head, word('word', 'in', t[i])], a.total + 1);
      // "for" is often written as the digit.
      if (keyword(t[i + 1], ['for']) || t[i + 1] === '4') {
        for (const b of names('target', i + 2)) {
          if (b.end === end) offer([...head, word('word', 'in for', 'in for'), b.slot], a.total + 2 + b.total);
        }
      }
    }
    for (const kind of ['item', 'ability'] as const) {
      if (!keyword(t[i], [kind])) continue;
      for (const b of names(kind, i + 1)) if (b.end === end) offer([...head, word('word', kind, t[i]), b.slot], a.total + 1 + b.total);
    }
    for (const m of names('move', i)) {
      const tail = (slots: ParsedSlot[], total: number, j: number) => {
        if (j === end) offer(slots, total);
        if (j !== end - 1) return;
        if (/^\d+$/.test(t[j])) offer([...slots, word('number', t[j], t[j])], total + 1);
        const result = keyword(t[j], RESULTS);
        if (result) offer([...slots, word('result', result, t[j])], total + 1);
      };
      const slots = [...head, m.slot], total = a.total + m.total;
      tail(slots, total, m.end);
      const on = t[m.end] === 'on' ? 1 : 0;
      for (const b of names('target', m.end + on)) tail([...slots, b.slot], total + b.total + on, b.end);
    }
  }
  return best?.slots ?? [];
}

export const sameName = (a: string | undefined, b: string): boolean => a !== undefined && toId(a) === toId(b);
