/**
 * Turns device logs of the reading test into tables.
 *   npx tsx tools/voice/score.ts <log file...> [--no-engine]
 * Real logs may hold other words spoken in the room: keep them and this output out of git.
 */
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {gen} from '../../packages/vgc-core/src';
import {LIST_VERSION, NAME_PROMPTS, PHRASE_PROMPTS, type Prompt} from '../../lens/Assets/Scripts/Test/reading-list';
import {MATCH_SETTINGS, matchName, toId, type MatchSettings} from './match';
import {parsePhrase, sameName, tokens, type Candidates, type ParsedSlot, type Pools} from './phrase';
import {readLog, type Log, type ReadingRecord} from './log';
import {severity, type Severity, type Wrong} from './severity';

export type Outcome = 'right' | 'silent' | 'asked' | 'missed';
export interface SlotScore {kind: string; truth: string; outcome: Outcome; first: boolean; raw: boolean; got?: string; their?: boolean; truthTheir?: boolean; /** The closed set lacks the truth, so it can only be asked about. */ outside?: boolean}
export interface Scored {
  record: ReadingRecord;
  phrase: boolean;
  heard: string;
  /** No final transcript: the entry is blocked. */
  noResult: boolean;
  names: SlotScore[];
  /** Numbers and keywords, and any name the matcher added that was not said. Keywords and numbers are never asked about. */
  others: SlotScore[];
  whole: boolean;
  raw: boolean;
  /** ms from the last change of the partial text to the final, and from the first partial to the final. */
  delay?: number;
  fromFirst?: number;
  /** The result held the candidate list that was given as `textBefore`. */
  echoed: boolean;
}

const listOf = (kind: string) => NAME_PROMPTS.filter(p => p.kind === kind).map(p => p.text);
const poolKey = (kind: string): keyof Pools => (kind === 'move' ? 'moves' : kind === 'item' ? 'items' : kind === 'ability' ? 'abilities' : 'species');

const byId = new Map<string, Prompt>([...NAME_PROMPTS, ...PHRASE_PROMPTS].map(p => [p.id, p]));

/** The names a reading is matched against. A name read alone has no turn, so it gets every listed name of its kind. */
export function closedSet(records: readonly ReadingRecord[]): (prompt: Prompt) => Candidates {
  // Names of the user's own team are not in the list; the log shows them.
  const own = (kind: string) => records.flatMap(r => (r.kind === kind && r.text ? [r.text] : []));
  const all = {species: [...listOf('species'), ...own('species')], moves: [...listOf('move'), ...own('move')], items: listOf('item'), abilities: listOf('ability')};
  const wider = wholeDex()(NAME_PROMPTS[0]);
  return prompt => ({...(prompt.kind === 'phrase' ? {...all, species: prompt.species ?? [], moves: prompt.moves ?? []} : all), wider});
}

export function wholeDex(): (prompt: Prompt) => Candidates {
  const of = (x: Iterable<{name: string}>) => [...x].map(e => e.name).filter(n => n !== '(No Move)' && n !== 'No Ability').sort();
  dex ??= {species: of(gen.species), moves: of(gen.moves), items: of(gen.items), abilities: of(gen.abilities)};
  const all = dex;
  return () => all;
}
/** One set of arrays, so the matcher can remember what it ranked in them. */
let dex: Pools | undefined;

/** Without the list that the Lens put in `textBefore`, if the result repeats it. */
export function stripHint(heard: string, given: string): {text: string; echoed: boolean} {
  const hint = tokens(given);
  const got = tokens(heard);
  if (hint.length && hint.every((w, i) => got[i] === w)) return {text: got.slice(hint.length).join(' '), echoed: true};
  // A part of the list, four words or more in a row, is reported and left in.
  const joined = ` ${hint.join(' ')} `;
  const echoed = got.some((_, i) => i + 4 <= got.length && joined.includes(` ${got.slice(i, i + 4).join(' ')} `));
  return {text: heard, echoed};
}

function timing(record: ReadingRecord): {delay?: number; fromFirst?: number} {
  const finals = record.results.filter(r => r.isFinal);
  if (!finals.length) return {};
  const final = finals[finals.length - 1].ms;
  const partials = record.results.filter(r => !r.isFinal && r.ms <= final);
  if (!partials.length) return {};
  let changed = partials[0].ms;
  for (let i = 1; i < partials.length; i++) if (partials[i].text !== partials[i - 1].text) changed = partials[i].ms;
  return {delay: final - changed, fromFirst: final - partials[0].ms};
}

const inOrder = (said: string[], heard: string[]) => heard.some((_, i) => said.every((w, j) => heard[i + j] === w));

export function scoreReading(record: ReadingRecord, candidates: (p: Prompt) => Candidates, settings: MatchSettings = MATCH_SETTINGS): Scored | undefined {
  const prompt: Prompt | undefined = byId.get(record.id) ?? (record.kind && record.kind !== 'phrase' && record.text
    ? {id: record.id, kind: record.kind as Prompt['kind'], text: record.text, slots: [{kind: record.kind as 'move', value: record.text}]}
    : undefined);
  if (!prompt) return undefined;
  const phrase = prompt.kind === 'phrase';
  const final = record.results.filter(r => r.isFinal).map(r => r.text).join(' ').trim();
  const {text: heard, echoed} = record.setting === 'hint' ? stripHint(final, record.hint ?? '') : {text: final, echoed: false};
  const heardTokens = tokens(heard);
  const noResult = !heardTokens.length;
  const pools = candidates(prompt);
  const names: SlotScore[] = [], others: SlotScore[] = [];
  const name = (kind: string) => kind !== 'number' && kind !== 'result' && kind !== 'word';

  let parsed: ParsedSlot[] = [];
  if (!noResult && phrase) parsed = parsePhrase(heard, pools, settings);
  else if (!noResult) {
    const key = poolKey(prompt.kind);
    const m = matchName(heard, pools[key], settings, pools.wider?.[key]);
    parsed = [{kind: prompt.slots[0].kind as 'move', heard, ranked: m.ranked, value: m.accepted}];
  }
  const used = new Set<ParsedSlot>();
  for (const s of prompt.slots) {
    const p = parsed.find(x => !used.has(x) && x.kind === s.kind);
    if (p) used.add(p);
    const isName = name(s.kind);
    const right = !!p && sameName(p.value, s.value) && !!p.their === !!s.their;
    const ranked = p?.ranked ?? [];
    const sideRight = !!p && !!p.their === !!s.their;
    const outcome: Outcome = right ? 'right' : p?.value !== undefined ? 'silent'
      : sideRight && ranked.slice(0, 3).some(r => sameName(r.name, s.value)) ? 'asked' : 'missed';
    (isName ? names : others).push({
      kind: s.kind, truth: s.value, outcome, got: p?.value, their: p?.their, ...(s.their ? {truthTheir: true} : {}),
      first: isName ? sideRight && sameName(ranked[0]?.name, s.value) : right,
      raw: inOrder(tokens(s.value), heardTokens),
      ...(isName && !pools[poolKey(s.kind)].some(n => toId(n) === toId(s.value)) ? {outside: true} : {}),
    });
  }
  // A slot that was accepted but never said also changes the turn.
  for (const p of parsed) {
    if (!used.has(p) && p.value !== undefined) others.push({kind: p.kind, truth: '', outcome: 'silent', got: p.value, their: p.their, first: false, raw: false});
  }
  return {
    record, phrase, heard, noResult, names, others, echoed,
    whole: !noResult && [...names, ...others].every(s => s.outcome === 'right'),
    raw: heardTokens.join('') === tokens(prompt.text).join(''),
    ...timing(record),
  };
}

export interface Row {
  group: string;
  block: number;
  setting: string;
  readings: number;
  noResult: number;
  slots: number;
  raw: number;
  first: number;
  accepted: number;
  silent: number;
  top3: number;
  missed: number;
  phrases: number;
  wholePhrases: number;
  delay90?: number;
  fromFirst90?: number;
}

/** Nearest rank. */
export function percentile(values: readonly number[], p: number): number | undefined {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.max(0, Math.ceil(p * s.length) - 1)] : undefined;
}

export function rows(scored: readonly Scored[]): Row[] {
  const groups = new Map<string, Scored[]>();
  for (const s of scored) {
    const key = `${s.record.block}/${s.record.setting}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([group, list]) => {
    const slots = list.flatMap(s => s.names);
    const count = (f: (s: SlotScore) => boolean) => slots.filter(f).length;
    const phrases = list.filter(s => s.phrase);
    return {
      group, block: list[0].record.block, setting: list[0].record.setting,
      readings: list.length, noResult: list.filter(s => s.noResult).length, slots: slots.length,
      raw: count(s => s.raw), first: count(s => s.first), accepted: count(s => s.outcome === 'right'), silent: count(s => s.outcome === 'silent'),
      top3: count(s => s.outcome === 'right' || s.outcome === 'asked'), missed: count(s => s.outcome === 'missed'),
      phrases: phrases.length, wholePhrases: phrases.filter(s => s.whole).length,
      delay90: percentile(list.flatMap(s => (s.delay === undefined ? [] : [s.delay])), 0.9),
      fromFirst90: percentile(list.flatMap(s => (s.fromFirst === undefined ? [] : [s.fromFirst])), 0.9),
    };
  });
}

/** The pass bars of plans/voice-input-research.md: shares of name slots, and of phrases. */
const BARS = [
  {name: 'Good enough (echo and correct)', first: 0.95, top3: 0.99, silent: 0.01, delay: 2000, whole: 0.85},
  {name: 'Good enough with confirmation', first: 0.8, top3: 0.95, silent: 0.03, delay: 3000, whole: 0.65},
];

/** The best bar the row meets. A figure that the log cannot give (no phrase, no partial) is named, not passed silently. */
export function verdict(r: Row): string {
  if (!r.slots) return 'no name slot';
  const untested = [r.phrases ? '' : 'whole phrases', r.delay90 === undefined ? 'delay' : ''].filter(Boolean);
  const bar = BARS.find(b => r.first / r.slots >= b.first && r.top3 / r.slots >= b.top3 && r.silent / r.slots <= b.silent
    && (r.delay90 === undefined || r.delay90 <= b.delay) && (!r.phrases || r.wholePhrases / r.phrases >= b.whole));
  return (bar?.name ?? 'Not good enough') + (untested.length ? ` (not tested: ${untested.join(', ')})` : '');
}

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '-');

export function table(list: readonly Row[]): string {
  const head = ['block/setting', 'readings', 'no result', 'name slots', 'raw', 'first choice', 'accepted', 'silent', 'top 3', 'missed', 'phrases right', 'final p90 ms', 'from first p90 ms'];
  const body = list.map(r => [r.group, r.readings, r.noResult, r.slots, pct(r.raw, r.slots), pct(r.first, r.slots), pct(r.accepted, r.slots),
    `${pct(r.silent, r.slots)} (${r.silent})`, pct(r.top3, r.slots), pct(r.missed, r.slots), `${pct(r.wholePhrases, r.phrases)} (${r.wholePhrases}/${r.phrases})`,
    r.delay90 ?? '-', r.fromFirst90 ?? '-'].map(String));
  return [head, head.map(() => '---'), ...body].map(l => `| ${l.join(' | ')} |`).join('\n');
}

export interface SilentError {scored: Scored; slot: SlotScore; severity?: Severity}

export interface Report {
  log: Log;
  scored: Scored[];
  unknown: string[];
  rows: Row[];
  dexRows: Row[];
  silent: SilentError[];
}

export function score(text: string, options: {engine?: boolean; replayDir?: string; settings?: MatchSettings} = {}): Report {
  const log = readLog(text);
  const run = (candidates: (p: Prompt) => Candidates) => log.readings.flatMap(r => scoreReading(r, candidates, options.settings) ?? []);
  const scored = run(closedSet(log.readings));
  const replayDir = options.replayDir ?? join(resolve(__dirname, '../..'), 'fixtures/replays');
  const silent: SilentError[] = scored.flatMap(s => [...s.names, ...s.others].filter(x => x.outcome === 'silent').map(slot => ({scored: s, slot})));
  if (options.engine !== false) {
    for (const e of silent) {
      const prompt = byId.get(e.scored.record.id);
      if (!prompt || !e.scored.phrase) continue;
      if (!e.slot.truth || e.slot.got === undefined || e.slot.kind === 'word' || e.slot.kind === 'result') {
        e.severity = {ran: false, why: 'an added slot or a changed keyword is not modelled'};
        continue;
      }
      // The right name on the wrong side is a wrong mon too.
      e.severity = severity(prompt, {kind: e.slot.kind as Wrong['kind'], truth: e.slot.truth, heard: e.slot.got, heardTheir: e.slot.their}, replayDir);
    }
  }
  return {
    log, scored, silent,
    unknown: log.readings.filter(r => !scored.some(s => s.record === r)).map(r => r.id),
    rows: rows(scored), dexRows: rows(run(wholeDex())),
  };
}

export function format(report: Report, settings: MatchSettings = MATCH_SETTINGS): string {
  const {log, scored, silent} = report;
  const out: string[] = [];
  const lost = scored.filter(s => s.record.end === 'lost').length;
  const redone = new Map<string, number>();
  for (const r of log.redos) redone.set(`${r.block}/${r.run}/${r.id}/${r.setting}`, (redone.get(`${r.block}/${r.run}/${r.id}/${r.setting}`) ?? 0) + 1);
  out.push(`# Reading test score`, '',
    `${scored.length} prompts scored (first attempt each). Skipped lines: ${log.duplicates} duplicates, ${log.droppedSimulated} simulated or Preview, ${log.unparsed} unreadable.`,
    `Matcher settings, not fitted: minimum score ${settings.minScore}, margin ${settings.margin}.`);
  if (log.lists.some(v => v !== LIST_VERSION)) out.push(`WARNING: the log used list ${log.lists.join(', ')}; this scorer has list ${LIST_VERSION}.`);
  if (report.unknown.length) out.push(`WARNING: ${report.unknown.length} prompts are not in the list: ${report.unknown.join(', ')}.`);
  out.push('', '## Against the names possible at that point', '', table(report.rows));
  const block2 = report.rows.filter(r => r.block === 2);
  out.push('', block2.length ? `Pass bar (block 2): ${block2.map(verdict).join('; ')}` : 'Pass bar: no block 2 yet. The bars are set for block 2.');
  const outside = report.scored.flatMap(s => s.names.filter(x => x.outside));
  if (outside.length) out.push('', `${outside.length} of the name slots are not in their closed set (${[...new Set(outside.map(x => x.truth))].join(', ')}): they can only be asked about, whatever is heard.`);
  out.push('', '## Against the whole dex', '', table(report.dexRows));
  out.push('', '## Entry blocked', '',
    `- No final result: ${scored.filter(s => s.noResult).length} (of these, lost sessions: ${lost}).`,
    `- Prompts redone twice or more: ${[...redone.values()].filter(n => n > 1).length}. Redos in all: ${log.redos.length}.`,
    `- Speech errors: ${scored.reduce((n, s) => n + s.record.errors.length, 0)}.`,
    `- Results that repeated the hint: ${scored.filter(s => s.echoed).length}.`);
  out.push('', '## Silent errors', '');
  if (!silent.length) out.push('None.');
  const kinds = new Map<string, number>();
  for (const e of silent) kinds.set(e.slot.kind, (kinds.get(e.slot.kind) ?? 0) + 1);
  if (silent.length) out.push(`By what changes: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}.`, '');
  for (const {scored: s, slot, severity: v} of silent) {
    const side = (name: string | undefined, their?: boolean) => (their ? `their ${name}` : name);
    out.push(`- ${s.record.block}/${s.record.setting}, heard "${s.heard}": ${slot.kind} ${slot.truth ? side(slot.truth, slot.truthTheir) : '(nothing said)'} → ${side(slot.got, slot.their)}`);
    if (v && !v.ran) out.push(`  - engine: ${v.why}`);
    else if (v?.ran) out.push(v.changed
      ? `  - first choice CHANGES: ${v.truthChoice} → ${v.heardChoice}; value lost ${v.cost === undefined ? 'unknown (not a choice in the true turn)' : v.cost.toFixed(3)}`
      : '  - first choice unchanged');
  }
  return out.join('\n');
}

if (require.main === module) {
  const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
  if (!files.length) {
    console.error('usage: npx tsx tools/voice/score.ts <log file...> [--no-engine]');
    process.exit(1);
  }
  const text = files.map(f => readFileSync(f, 'utf8')).join('\n');
  console.log(format(score(text, {engine: !process.argv.includes('--no-engine')})));
}
