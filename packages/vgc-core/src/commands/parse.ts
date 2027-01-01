import type {BattleEvent, FieldChanged, VolatileKind} from '../events';
import {normalizeTerrain, normalizeWeather} from '../calc/build';
import {validateEvent} from '../events';
import {apply} from '../state/reducer';
import {impliedEvents, STATUS_WORDS} from './effects';
import type {Edit, Room, SideCondition} from './edit';
import {parsePlay, type Play} from './play';
import {toId} from '../format';
import {canonicalName} from '../dex';
import {parsePaste} from '../parse';
import {findMon} from '../state';
import {isMegaForme} from '../state/select';
import type {BattleState, BoostId, MonState} from '../state/types';
import {megaFormeOf, type ObservedMine} from '../turn/actions';
import type {TargetRef} from '../turn/types';
import type {OpponentSheet, PokemonSet, SideId, Warning} from '../types';
import {legalSpeciesNames, resolveName, type NameResult} from './names';

/** A command that is not a battle event. */
export type Command =
  | {kind: 'team'; sets: PokemonSet[]}
  | {kind: 'preview'} | {kind: 'advise'} | {kind: 'state'}
  /** Take back the last entry, or the last `count`. */
  | {kind: 'undo'; count?: number}
  | {kind: 'log'} | {kind: 'fix'; n: number; text: string} | {kind: 'drop'; n: number}
  | {kind: 'teamLoad'; name: string} | {kind: 'teamSave'; name: string}
  | {kind: 'help'; topic?: string}
  | {kind: 'set'; edit: Edit}
  /** Replay battles: fold the next real turn, or move forward to a turn. */
  | {kind: 'next'} | {kind: 'goto'; turn: number}
  /** Review: a comment with the board and top choices, a comment alone, and the report of the battle. */
  | {kind: 'flag'; text: string; turn?: number} | {kind: 'note'; text: string; turn?: number} | {kind: 'report'}
  /** Why option `n` of the advice ranks where it does. */
  | {kind: 'why'; n: number}
  | {kind: 'whatIf'; play: Play; text: string};

export interface ParseResult {
  events: BattleEvent[];
  /** What my side did, for commands about my own mons (`<mon> used`, `switch`): the observed action of that slot. */
  action?: ObservedMine;
  command?: Command;
  warnings: Warning[];
  /** Things to check on screen after a move or an entry; each names the command to type. */
  reminders: string[];
  /** The command was understood and changes nothing (a condition that is already up). */
  noop?: boolean;
  /** The parsed command in words, so the user can check it. Empty when nothing was parsed. */
  echo: string;
}

const MAX_TEXT = 200_000;
const WEATHER = new Set(['sun', 'sunny', 'rain', 'sand', 'sandstorm', 'snow', 'hail', 'none', 'clear']);

interface MonRef { side: SideId; idx: number; mon: MonState; typed: string }

const base = {source: 'cli' as const, confidence: 1};

const STATUS_OF: Record<string, 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz' | null> = {
  burned: 'brn', burnt: 'brn', paralyzed: 'par', paralysed: 'par', poisoned: 'psn', 'badly poisoned': 'tox', asleep: 'slp', frozen: 'frz', cured: null,
};
const STAT_NAME = '(atk|attack|def|defense|defence|spa|sp\\.? ?atk|special attack|spd|sp\\.? ?def|special defen[sc]e|spe|speed)';
function statId(name: string): BoostId {
  const n = name.replace(/[. ]/g, '');
  if (n === 'atk' || n === 'attack') return 'atk';
  if (n === 'spa' || n === 'spatk' || n === 'specialattack') return 'spa';
  if (n === 'spd' || n === 'spdef' || n.startsWith('specialdefen')) return 'spd';
  if (n === 'spe' || n === 'speed') return 'spe';
  return 'def';
}

/** `<mon> [is] <word> [argument] [off]`: group 1 the Pokémon, 2 the argument, 3 "off". */
const volatileRe = (words: string, arg = '()'): RegExp => new RegExp(`^(.+?)\\s+(?:(?:is|was|got)\\s+)?(?:${words})${arg}(\\s+off)?$`);
const VOLATILE: readonly {kind: VolatileKind; re: RegExp}[] = [
  {kind: 'taunt', re: volatileRe('taunted|taunt')},
  {kind: 'encore', re: volatileRe('encored|encore', '(?:\\s+((?!off$).+?))?')},
  {kind: 'disable', re: volatileRe('disabled|disable', '(?:\\s+((?!off$).+?))?')},
  {kind: 'confusion', re: volatileRe('confused|confusion')},
  {kind: 'leechseed', re: volatileRe('seeded|leech seeded|leech seed')},
  {kind: 'yawn', re: volatileRe('yawned|yawn|drowsy')},
  {kind: 'substitute', re: volatileRe('substitute|sub')},
  {kind: 'perish', re: volatileRe('perish(?: song)?', '(?:\\s+(\\d))?')},
];

const SIDE_WORD = /^(me|my|mine|our|us|opp|opponent|opposing|their|foe|enemy)$/;
const SIDED: readonly [RegExp, SidedKind][] = [
  [/\btoxic ?spikes\b/, 'toxicspikes'], [/\bspikes\b/, 'spikes'], [/\bstealth ?rocks?\b/, 'stealthrock'], [/\bsticky ?web\b/, 'stickyweb'],
  [/\btailwind\b/, 'tailwind'], [/\breflect\b/, 'reflect'], [/\blight ?screen\b/, 'lightscreen'], [/\baurora ?veil\b/, 'auroraveil'],
];
type SidedKind = 'tailwind' | 'reflect' | 'lightscreen' | 'auroraveil' | 'stealthrock' | 'spikes' | 'toxicspikes' | 'stickyweb';
/** A side condition or hazard command, in either word order. Undefined when the line holds other words. */
function sidedField(norm: string): {kind: SidedKind; side?: SideId; arg?: 'on' | 'off' | number} | undefined {
  const hit = SIDED.find(([re]) => re.test(norm));
  if (!hit) return undefined;
  let side: SideId | undefined, arg: 'on' | 'off' | number | undefined;
  for (const w of norm.replace(hit[0], ' ').split(' ').filter(Boolean)) {
    const word = w.replace(/['’]s$/, '');
    if (SIDE_WORD.test(word) && !side) side = /^(me|my|mine|our|us)$/.test(word) ? 'me' : 'opp';
    else if (word === 'side') continue;
    else if ((word === 'on' || word === 'off' || word === 'up' || word === 'down') && arg === undefined) arg = word === 'off' || word === 'down' ? 'off' : 'on';
    else if (/^\d$/.test(word) && arg === undefined) arg = Number(word);
    else return undefined;
  }
  return {kind: hit[1], side, arg};
}
const other = (s: SideId): SideId => (s === 'me' ? 'opp' : 'me');
const label = (side: SideId, species: string): string => `${species} (${side})`;

const FIELD_LABEL: Record<string, string> = {
  trickroom: 'Trick Room', magicroom: 'Magic Room', wonderroom: 'Wonder Room', gravity: 'Gravity', tailwind: 'Tailwind', reflect: 'Reflect',
  lightscreen: 'Light Screen', auroraveil: 'Aurora Veil', stealthrock: 'Stealth Rock', spikes: 'Spikes', toxicspikes: 'Toxic Spikes', stickyweb: 'Sticky Web',
};
const HAZARD_KINDS = new Set(['stealthrock', 'spikes', 'toxicspikes', 'stickyweb']);
const sideLabel = (s: SideId): string => (s === 'me' ? 'my' : 'opp');

function describeField(e: FieldChanged, state?: BattleState): string {
  if (e.kind === 'weather' || e.kind === 'terrain') return e.value === 'none' ? `${e.kind} cleared` : `${String(e.value)} ${e.kind} up`;
  const name = FIELD_LABEL[e.kind] ?? e.kind;
  const room = e.kind === 'trickroom' || e.kind === 'magicroom' || e.kind === 'wonderroom';
  // `true` on a room that is up ends it.
  const ends = e.value === false || e.value === 0 || (room && !!state?.field[e.kind === 'trickroom' ? 'trickRoom' : e.kind === 'magicroom' ? 'magicRoom' : 'wonderRoom']);
  if (HAZARD_KINDS.has(e.kind)) return ends ? `${name} gone from ${sideLabel(e.side!)} side` : `${name} on ${sideLabel(e.side!)} side${typeof e.value === 'number' ? ` (${e.value})` : ''}`;
  return `${e.side ? `${sideLabel(e.side)} ` : ''}${name} ${ends ? 'ends' : 'up'}`;
}

function describeEdit(e: Edit): string {
  const turns = (n: number): string => (n > 0 ? ` (${n} turns left)` : ' off');
  switch (e.what) {
    case 'turn': return `set turn ${e.turn}`;
    case 'side': return `set ${sideLabel(e.side)} ${e.condition}${turns(e.turns)}`;
    case 'room': return `set ${e.room}${turns(e.turns)}`;
    case 'weather': case 'terrain': return e.name ? `set ${e.name} ${e.what}${turns(e.turns)}` : `set ${e.what} off`;
    case 'hp': return `set ${label(e.side, e.species)} HP ${Math.round(e.hpPct * 10) / 10}%`;
    case 'boost': return `set ${label(e.side, e.species)} ${e.stat} ${e.stage > 0 ? '+' : ''}${e.stage}`;
    case 'status': return `set ${label(e.side, e.species)} ${e.status ? STATUS_WORDS[e.status] : 'cured'}`;
    case 'item': return `set ${label(e.side, e.species)} item ${e.item ?? 'none'}`;
    case 'presence': return `set ${label(e.side, e.species)} ${e.fresh ? 'fresh' : 'settled'}`;
    case 'field': return `set field: ${e.me.join(', ')} (me) vs ${e.opp.join(', ')} (opp)`;
  }
}

function describe(e: BattleEvent, state?: BattleState): string {
  switch (e.type) {
    case 'OpponentTeamSeen': return `opponent team: ${e.species.join(', ')}`;
    case 'OpponentSheetSeen': return `opponent sheet: ${e.sheets.map(s => s.species).join(', ')}`;
    case 'BroughtRevealed': return `${e.side} brought ${e.species.join(', ')}`;
    case 'SwitchedIn': return `${label(e.side, e.species)} switched in${e.replaces ? ` for ${e.replaces}` : ''}`;
    case 'MoveUsed': return `${label(e.side, e.species)} used ${e.move}${e.target ? ` on ${e.target}` : ''}${e.failed ? ' (failed)' : ''}`;
    case 'HpChanged': return `${label(e.side, e.species)} HP ${e.hp === undefined ? '' : `${e.hp} = `}${Math.round(e.hpPct * 10) / 10}%${e.crit ? ' (crit)' : ''}${e.from ? ` from ${e.from}` : ''}`;
    case 'StatusChanged': return `${label(e.side, e.species)} ${e.status ? STATUS_WORDS[e.status] : 'cured'}`;
    case 'StatChanged': return `${label(e.side, e.species)} ${e.stat} ${e.delta > 0 ? '+' : ''}${e.delta}`;
    case 'VolatileChanged': return `${label(e.side, e.species)} ${e.volatile}${e.value === false ? ' off' : typeof e.value === 'boolean' ? '' : ` ${e.value}`}`;
    case 'ItemRevealed': return `${label(e.side, e.species)} item ${e.item}${e.consumed ? ' (used)' : ''}`;
    case 'AbilityRevealed': return `${label(e.side, e.species)} ability ${e.ability}`;
    case 'FormeChanged': return `${label(e.side, e.species)} became ${e.forme}`;
    case 'Fainted': return `${label(e.side, e.species)} fainted`;
    case 'FieldChanged': return describeField(e, state);
    case 'Revived': return `${label(e.side, e.species)} revived ${e.hp === undefined ? '' : `${e.hp} = `}${Math.round(e.hpPct * 10) / 10}%`;
    case 'TurnEnded': return 'end of turn';
    default: return (e as BattleEvent).type;
  }
}

/**
 * Parse one line of the command language into events. Pure, and it never throws: a bad command gives warnings and no events.
 * `state` is needed for every command that names a Pokémon in play; the setup commands (`team`, `oppsheet`, `opp`) work without it.
 */
export function parseCommand(text: string, state?: BattleState): ParseResult {
  const res: ParseResult = {events: [], warnings: [], echo: '', reminders: []};
  try {
    parseInner(typeof text === 'string' ? text : '', state, res);
    const good: BattleEvent[] = [];
    for (const e of res.events) {
      const v = validateEvent(e);
      if (v.ok) good.push(e);
      else res.warnings.push({code: 'InvalidEvent', message: `${e.type}: ${v.errors.join('; ')}`});
    }
    res.events = good;
    if (!res.events.length && !res.command) { delete res.action; res.echo = ''; }
    else if (!res.echo) res.echo = withEffects(res, state);
  } catch (e) {
    return {events: [], reminders: [], warnings: [{code: 'ParseFailed', message: `could not parse the command: ${(e as Error)?.message ?? 'unknown error'}`}], echo: ''};
  }
  return res;
}

/**
 * The name that says which forme a Pokémon has now. A team lists my Mega holder under its Mega name, and an event with that name would
 * Mega Evolve it: until it does, the base name is sent.
 */
function presentName(m: MonState): string {
  return isMegaForme(m.species) && m.form && !isMegaForme(m.form) ? m.form : m.species;
}

/** Add what follows from the typed events (`effects.ts`) and return the echo that names all of them. */
function withEffects(res: ParseResult, state: BattleState | undefined): string {
  const said: string[] = [];
  const added: BattleEvent[] = [];
  let cur = state;
  for (const e of res.events) {
    const fx = cur ? impliedEvents(cur, e) : undefined;
    said.push(describe(e, cur));
    added.push(e);
    const step = (x: BattleEvent): void => {
      const r = cur && apply(cur, x);
      if (r?.ok) cur = r.state;
    };
    const before = cur;
    step(e);
    // A move that the state refuses (its user is not on the field) has no effects.
    if (!fx || (e.type === 'MoveUsed' && before === cur)) continue;
    for (const x of fx.events) {
      if (!validateEvent(x).ok) continue;
      said.push(describe(x, cur).replace(/^(.*) \((me|opp)\) (atk|def|spa|spd|spe) /, '$1 ($2) $3 '));
      added.push(x);
      step(x);
    }
    res.reminders.push(...fx.reminders);
    for (const n of fx.notes) res.warnings.push({code: 'NoEffect', message: n});
  }
  res.events = added;
  return said.join('; ');
}

function parseInner(text: string, state: BattleState | undefined, res: ParseResult): void {
  const warn = (code: string, message: string) => { res.warnings.push({code, message}); };
  const fail = (r: Extract<NameResult, {ok: false}>) => { warn(r.code, r.message); };
  const guessed = (typed: string, r: Extract<NameResult, {ok: true}>) => {
    if (r.guessed) warn('NameGuessed', `"${typed.trim()}" read as ${r.name}`);
  };

  const raw = text.replace(/\r\n?/g, '\n').trim();
  if (!raw) { warn('EmptyCommand', 'type a command, for example "advise"'); return; }
  if (raw.length > MAX_TEXT) { warn('TooLong', 'the command is too long'); return; }
  const norm = raw.toLowerCase().replace(/\s+/g, ' ');
  const hm = /^(\S+)(?:\s+([\s\S]*))?$/.exec(raw)!;
  const head = hm[1].toLowerCase();
  const rest = (hm[2] ?? '').trim();

  // ---- bare words ----
  if (head === 'help') {
    res.command = {kind: 'help', ...(rest ? {topic: rest.toLowerCase()} : {})};
    res.echo = norm;
    return;
  }
  if (head === 'undo' && /^\d+$/.test(rest)) {
    if (Number(rest) < 1) { warn('BadNumber', 'say "undo" or "undo 2"'); return; }
    res.command = {kind: 'undo', count: Number(rest)};
    res.echo = norm;
    return;
  }
  if (head === 'why') {
    if (rest !== '' && !/^\d+$/.test(rest)) { warn('BadSyntax', 'say "why" or "why 2"'); return; }
    if (rest !== '' && Number(rest) < 1) { warn('BadNumber', 'the first choice is "why 1"'); return; }
    res.command = {kind: 'why', n: rest === '' ? 1 : Number(rest)};
    res.echo = norm;
    return;
  }
  if (/^what ?if\b/.test(norm)) {
    const text = norm.replace(/^what ?if\b[\s:,]*/, '').replace(/\?+$/, '').trim();
    if (!state) { warn('NoState', 'set up the teams first: "team <paste>", then "opp A, B, C, D, E, F"'); return; }
    const r = parsePlay(state, text);
    if (!r.ok) { warn(r.code, r.message); return; }
    res.command = {kind: 'whatIf', play: r.play, text};
    res.echo = norm;
    return;
  }
  if (head === 'flag' || head === 'note') {
    if (!rest) { warn('BadSyntax', `say "${head} <comment>"`); return; }
    const past = /^turn (\d+)\s+([\s\S]+)$/i.exec(rest);
    res.command = {kind: head, text: (past ? past[2] : rest).replace(/\s+/g, ' '), ...(past ? {turn: Number(past[1])} : {})};
    res.echo = norm;
    return;
  }
  if (norm === 'report') { res.command = {kind: 'report'}; res.echo = norm; return; }
  if (norm === 'next') { res.command = {kind: 'next'}; res.echo = norm; return; }
  if (head === 'goto') {
    const m = /^(?:turn )?(\d+)$/.exec(rest.toLowerCase());
    if (!m || Number(m[1]) < 1) { warn('BadSyntax', 'say "goto 4"'); return; }
    res.command = {kind: 'goto', turn: Number(m[1])};
    res.echo = norm;
    return;
  }
  if (norm === 'log') { res.command = {kind: 'log'}; res.echo = norm; return; }
  if (head === 'fix') {
    const m = /^(\d+)\s+([\s\S]+)$/.exec(rest);
    if (!m) { warn('BadSyntax', 'say "fix <entry number> <new line>" (see "log")'); return; }
    res.command = {kind: 'fix', n: Number(m[1]), text: m[2].trim()};
    res.echo = norm;
    return;
  }
  if (head === 'drop') {
    if (!/^\d+$/.test(rest)) { warn('BadSyntax', 'say "drop <entry number>" (see "log")'); return; }
    res.command = {kind: 'drop', n: Number(rest)};
    res.echo = norm;
    return;
  }
  if (head === 'team') {
    const named = /^(?:(save)\s+)?([A-Za-z0-9-]+)$/i.exec(rest);
    if (named) {
      res.command = {kind: named[1] ? 'teamSave' : 'teamLoad', name: named[2]};
      res.echo = norm;
      return;
    }
  }
  if (norm === 'preview' || norm === 'advise' || norm === 'undo' || norm === 'state') {
    res.command = {kind: norm};
    res.echo = norm;
    return;
  }
  if (norm === 'end turn' || norm === 'endturn' || norm === 'turn end' || norm === 'end') {
    res.events.push({...base, type: 'TurnEnded'});
    return;
  }

  // ---- name helpers (they need the state) ----
  const needState = (): BattleState | undefined => {
    if (!state) warn('NoState', 'set up the teams first: "team <paste>", then "opp A, B, C, D, E, F"');
    return state;
  };
  const poolOf = (st: BattleState, sides: SideId[]): string[] => {
    const names = new Set<string>();
    for (const s of sides) for (const m of st.sides[s].team) { names.add(m.species); if (m.form) names.add(m.form); }
    return [...names];
  };
  /** A Pokémon in play. A leading "my" or "opp" picks the side; a bare name on both sides needs `prefer` or a warning. */
  const monRef = (nameText: string, prefer?: SideId): MonRef | undefined => {
    const st = needState();
    if (!st) return undefined;
    let t = nameText.trim();
    let sides: SideId[] = ['me', 'opp'];
    const pm = /^(my|mine|me|our|opp|opposing|opponent|foe|enemy|their)\s+(.+)$/.exec(t.toLowerCase());
    if (pm) { sides = [/^(my|mine|me|our)$/.test(pm[1]) ? 'me' : 'opp']; t = t.slice(t.length - pm[2].length); }
    const r = resolveName('species', t, poolOf(st, sides));
    if (!r.ok) { fail(r); return undefined; }
    const hits = sides.filter(s => findMon(st, s, r.name) >= 0);
    if (!hits.length) { warn('NotInBattle', `${r.name} is not on ${sides.length === 2 ? 'either team' : `the ${sides[0] === 'me' ? 'my' : 'opponent'} team`}`); return undefined; }
    let side = hits[0];
    if (hits.length > 1) {
      if (prefer && hits.includes(prefer)) side = prefer;
      else { warn('AmbiguousSide', `${r.name} is on both teams: say "my ${r.name}" or "opp ${r.name}"`); return undefined; }
    }
    guessed(t, r);
    const idx = findMon(st, side, r.name);
    return {side, idx, mon: st.sides[side].team[idx], typed: r.name};
  };
  const evName = (m: MonRef): string => (isMegaForme(m.typed) && toId(m.typed) !== toId(m.mon.species) ? m.typed : presentName(m.mon));
  const knownMoves = (m: MonState): string[] => [...new Set([...(m.set?.moves ?? m.sheet?.moves ?? []), ...m.revealed.moves])];

  /** The Mega forme a Pokémon takes. `xy` picks between Mega X and Y. */
  const megaForme = (m: MonRef, xy?: string): string | undefined => {
    if (m.side === 'me' && !xy) { const f = megaFormeOf(m.mon); if (f) return f; }
    const baseName = m.mon.species.replace(/-Mega.*$/, '');
    if (xy) {
      const c = canonicalName('species', `${toId(baseName)}mega${xy}`);
      if (c) return c;
      warn('NoMega', `${baseName} has no Mega ${xy.toUpperCase()}`);
      return undefined;
    }
    const all = legalSpeciesNames().filter(n => n === `${baseName}-Mega` || n.startsWith(`${baseName}-Mega-`));
    if (all.length === 1) return all[0];
    if (all.length > 1) warn('AmbiguousMega', `${baseName} has ${all.join(' and ')}: say "mega x" or "mega y"`);
    else warn('NoMega', `${baseName} has no Mega forme`);
    return undefined;
  };

  /** An HP figure: a percentage, or for my side `points/max`. Warns and gives nothing when it cannot be one. */
  const readHp = (m: MonRef, value: string, maxText: string | undefined): {n: number; points?: number} | undefined => {
    let n = Number(value);
    let points: number | undefined;
    if (maxText !== undefined) {
      const max = Number(maxText);
      if (m.side !== 'me') { warn('BadNumber', 'exact HP is for my side only: give a percentage for the opponent'); return undefined; }
      if (!(max > 0) || n > max) { warn('BadNumber', `HP ${value}/${maxText} is not a possible value`); return undefined; }
      points = n;
      n = n / max * 100;
    }
    if (!(n >= 0 && n <= 100)) { warn('BadNumber', 'HP is a percentage from 0 to 100'); return undefined; }
    return {n, ...(points === undefined ? {} : {points})};
  };

  /** `set ...`: the words after `set`. Returns the edit, or warns. */
  const parseSet = (words: string): Edit | undefined => {
    const bad = (): undefined => { warn('BadSyntax', 'see "help set"'); return undefined; };
    const turnsOf = (text: string | undefined, dflt: number): number | undefined => {
      if (text === undefined) return dflt;
      if (text === 'off') return 0;
      const n = Number(text);
      if (!Number.isInteger(n) || n < 0 || n > 8) { warn('BadNumber', 'turns left is 0 to 8'); return undefined; }
      return n;
    };
    let m = /^turn (\d+)$/.exec(words);
    if (m) {
      const n = Number(m[1]);
      if (n < 1 || n > 99) { warn('BadNumber', 'the turn is 1 to 99'); return undefined; }
      return {what: 'turn', turn: n};
    }
    m = /^(?:trick ?room|(gravity)|(magic ?room)|(wonder ?room))(?: (\d+|off))?$/.exec(words);
    if (m) {
      const roomName: Room = m[1] ? 'gravity' : m[2] ? 'magicRoom' : m[3] ? 'wonderRoom' : 'trickRoom';
      const turns = turnsOf(m[4], 5);
      return turns === undefined ? undefined : {what: 'room', room: roomName, turns};
    }
    m = /^(weather|terrain) ([a-z]+)(?: (\d+))?$/.exec(words);
    if (m) {
      const kind = m[1] as 'weather' | 'terrain';
      const off = m[2] === 'none' || m[2] === 'clear';
      const named = off ? undefined : kind === 'weather' ? normalizeWeather(m[2]) : normalizeTerrain(m[2]);
      if (!off && !named) { warn('BadSyntax', `unknown ${kind} "${m[2]}"`); return undefined; }
      const turns = off ? 0 : turnsOf(m[3], 5);
      return turns === undefined ? undefined : {what: kind, name: turns ? named ?? null : null, turns};
    }
    m = /^field (.+)$/.exec(words);
    if (m) {
      const halves = m[1].split(/\s+(?:vs\.?|against)\s+/);
      if (halves.length !== 2) { warn('BadSyntax', 'say "set field A, B vs C, D" (yours first)'); return undefined; }
      const st = needState();
      if (!st) return undefined;
      const sides: string[][] = [];
      for (const [i, side] of (['me', 'opp'] as const).entries()) {
        const names = halves[i].replace(/^(?:my|me|opp|opponent|their)\s+/, '').split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean);
        if (names.length < 1 || names.length > 2) { warn('BadSyntax', 'each side has one or two Pokémon, separated by a comma'); return undefined; }
        const found: string[] = [];
        for (const n of names) {
          const ref = monRef(`${side === 'me' ? 'my' : 'opp'} ${n}`);
          if (!ref) return undefined;
          found.push(ref.mon.species);
        }
        if (found.length === 2 && found[0] === found[1]) { warn('SameMon', 'the two Pokémon of a side must differ'); return undefined; }
        sides.push(found);
      }
      return {what: 'field', me: sides[0], opp: sides[1]};
    }
    const cond = sidedField(words);
    if (cond) {
      const key = ({tailwind: 'tailwind', reflect: 'reflect', lightscreen: 'lightScreen', auroraveil: 'auroraVeil'} as Partial<Record<SidedKind, SideCondition>>)[cond.kind];
      if (!key) { warn('BadSyntax', 'hazards have no timer: use "spikes me 2" or "stealth rock opp off"'); return undefined; }
      if (!cond.side) { warn('MissingArg', 'say whose side: "set tailwind opp 2"'); return undefined; }
      const turns = turnsOf(cond.arg === undefined || cond.arg === 'on' ? undefined : String(cond.arg), key === 'tailwind' ? 4 : 5);
      return turns === undefined ? undefined : {what: 'side', side: cond.side, condition: key, turns};
    }
    // A property of one Pokémon: the property is at the end of the line.
    const of = (re: RegExp): [MonRef, RegExpExecArray] | undefined | null => {
      const hit = re.exec(words);
      if (!hit) return null;
      const ref = monRef(hit[1]);
      return ref ? [ref, hit] : undefined;
    };
    const who = (r: MonRef) => ({side: r.side, species: r.mon.species});
    let r = of(/^(.+?) hp (\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*%?$/);
    if (r !== null) {
      if (!r) return undefined;
      const [ref, h] = r;
      let n = Number(h[2]);
      if (h[3] !== undefined) {
        if (ref.side !== 'me') { warn('BadNumber', 'exact HP is for my side only: give a percentage for the opponent'); return undefined; }
        n = Number(h[3]) > 0 ? n / Number(h[3]) * 100 : NaN;
      }
      if (!(n >= 0 && n <= 100)) { warn('BadNumber', 'HP is a percentage from 0 to 100'); return undefined; }
      return {what: 'hp', ...who(ref), hpPct: n};
    }
    r = of(new RegExp(`^(.+?) ${STAT_NAME} ([+-]?\\d)$`));
    if (r !== null) {
      if (!r) return undefined;
      const stage = Number(r[1][3]);
      if (Math.abs(stage) > 6) { warn('BadNumber', 'a stat stage is -6 to +6'); return undefined; }
      return {what: 'boost', ...who(r[0]), stat: statId(r[1][2]), stage};
    }
    r = of(/^(.+?) item (.+)$/);
    if (r !== null) {
      if (!r) return undefined;
      const [ref, h] = r;
      if (h[2] === 'none') return {what: 'item', ...who(ref), item: null};
      const name = resolveName('item', h[2]);
      if (!name.ok) { fail(name); return undefined; }
      guessed(h[2], name);
      return {what: 'item', ...who(ref), item: name.name};
    }
    r = of(/^(.+?) (?:is )?(burned|burnt|paralyzed|paralysed|badly poisoned|poisoned|asleep|frozen|cured)$/);
    if (r !== null) return r && {what: 'status', ...who(r[0]), status: STATUS_OF[r[1][2]]};
    r = of(/^(.+?) (?:is )?(fresh|settled)$/);
    if (r !== null) return r && {what: 'presence', ...who(r[0]), fresh: r[1][2] === 'fresh'};
    return bad();
  };

  /** A condition that is already up: saying so again must not restart its timer. */
  const already = (what: string): void => {
    res.noop = true;
    warn('AlreadyUp', `${what} is already up: nothing changed`);
  };

  if (head === 'set') {
    const edit = parseSet(rest.toLowerCase().replace(/\s+/g, ' '));
    if (edit) { res.command = {kind: 'set', edit}; res.echo = describeEdit(edit); }
    return;
  }

  // ---- setup commands ----
  if (head === 'team') {
    if (!rest) { warn('MissingArg', '"team" needs a pasted team'); return; }
    const pr = parsePaste(rest);
    for (const w of [...pr.errors, ...pr.warnings]) res.warnings.push({code: w.code, message: w.message, index: w.index});
    if (pr.sets.length && !pr.errors.length) { res.command = {kind: 'team', sets: pr.sets}; res.echo = `team: ${pr.sets.map(s => s.species).join(', ')}`; }
    return;
  }
  if (head === 'oppsheet') {
    if (!rest) { warn('MissingArg', '"oppsheet" needs the pasted open team sheet'); return; }
    let dropped = false;
    const cleaned = rest.split('\n').filter(l => {
      const stat = /^\s*(evs?|ivs?|stat points?|sps?)\s*:/i.test(l);
      if (stat) dropped = true;
      return !stat;
    }).join('\n');
    if (dropped) warn('StatPointsDropped', 'open sheets carry no stat points: the EVs and IVs lines were dropped');
    const pr = parsePaste(cleaned);
    const hard = new Set(['EmptyPaste', 'ParseFailed', 'NoSets', 'TeamTooLarge']);
    for (const w of [...pr.errors, ...pr.warnings]) if (!['NoStatPoints', 'NoNature', 'MoveCount'].includes(w.code)) res.warnings.push({code: w.code, message: w.message, index: w.index});
    if (pr.errors.some(e => hard.has(e.code)) || !pr.sets.length) return;
    // parsePaste fills a missing nature with Serious. A sheet shows a nature only when its block says one.
    const blocks = cleaned.split(/\n\s*\n/).filter(b => b.trim());
    const sheets: OpponentSheet[] = pr.sets.map((s, i) => ({
      species: s.species, moves: s.moves,
      ...(s.ability ? {ability: s.ability} : {}), ...(s.item ? {item: s.item} : {}),
      ...(/\bnature\b/i.test(blocks.length === pr.sets.length ? blocks[i] : cleaned) ? {nature: s.nature} : {}),
    }));
    res.events.push({...base, type: 'OpponentSheetSeen', sheets});
    return;
  }

  // ---- event shapes ----
  const item = /^(.+?)\s+item\s+(.+?)(\s+(?:used|consumed|eaten|gone))?$/.exec(norm);
  const ability = /^(.+?)\s+ability\s+(.+)$/.exec(norm);
  const used = item || ability ? null : /^(.+?)\s+(?:used|uses)\s+(.+)$/.exec(norm);
  const hp = /^(.+?)\s+hp\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*%?((?:\s+(?:crit(?:ical(?: hit)?)?|from\s+(?:(?!crit)\S)+(?:\s+(?!crit)\S+)*))*)$/.exec(norm);
  const fainted = /^(.+?)\s+(?:fainted|faints|faint)$/.exec(norm);
  const revived = /^(.+?)\s+(?:was\s+|is\s+)?(?:revived|revives)(?:\s+(?:with\s+|to\s+)?(?:hp\s+)?(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*%?)?$/.exec(norm);
  const mega = /^(.+?)\s+mega(?:\s+evolves?|\s+evolved)?(?:\s+([xyz]))?$/.exec(norm);
  const status = used ? null : /^(.+?)\s+(?:(?:is|was|got|gets|has been|fell)\s+)?(burned|burnt|paralyzed|paralysed|badly poisoned|poisoned|asleep|frozen|cured)$/.exec(norm);
  const statA = used ? null : new RegExp(`^(.+?)\\s+${STAT_NAME}\\s+([+-]\\d)$`).exec(norm);
  const statB = used || statA ? null : new RegExp(`^(.+?)\\s+([+-]\\d)\\s+${STAT_NAME}$`).exec(norm);
  const vol = used || item || ability ? null : VOLATILE.map(v => ({v, m: v.re.exec(norm)})).find(x => x.m);
  const fieldCmd = used ? undefined : sidedField(norm);
  const room = /^(gravity|magic ?room|wonder ?room)(?:\s+(on|off))?$/.exec(norm);
  const oppLead = /^(my|me|mine|opp|opponent|their|foe|enemy)?\s*lead(?:\s+(my|me|mine|opp|opponent|their|foe|enemy)\b)?\s+(.+)$/.exec(norm);
  const isEvent = !!(used || hp || fainted || revived || mega || status || statA || statB || vol || item || ability || fieldCmd || room || oppLead);

  if (head === 'opp' && !isEvent) {
    const parts = rest.split(/\s*(?:,|&|\band\b)\s*/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) { warn('MissingArg', '"opp" needs the opponent\'s species, for example "opp Garchomp, Incineroar"'); return; }
    const names: string[] = [];
    for (const p of parts) {
      const r = resolveName('species', p);
      if (!r.ok) { fail(r); continue; }
      guessed(p, r);
      names.push(r.name);
    }
    if (names.length !== parts.length) return;
    if (names.length > 6) { warn('TooMany', `an opponent has at most 6 Pokémon, not ${names.length}`); return; }
    res.events.push({...base, type: 'OpponentTeamSeen', species: names});
    return;
  }

  if (head === 'brought') {
    const st = needState();
    if (!st) return;
    const parts = rest.split(/\s*(?:,|&|\band\b)\s*/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) { warn('MissingArg', '"brought" needs your four, for example "brought Whimsicott, Kingambit, Sneasler, Basculegion"'); return; }
    const names: string[] = [];
    const pool = poolOf(st, ['me']);
    for (const p of parts) {
      const r = resolveName('species', p, pool);
      if (!r.ok) { fail(r); continue; }
      if (findMon(st, 'me', r.name) < 0) { warn('NotInBattle', `${r.name} is not on my team`); continue; }
      guessed(p, r);
      names.push(st.sides.me.team[findMon(st, 'me', r.name)].species);
    }
    if (names.length !== parts.length) return;
    if (names.length > 4) { warn('TooMany', `you bring 4, not ${names.length}`); return; }
    res.events.push({...base, type: 'BroughtRevealed', side: 'me', species: names});
    return;
  }

  if (oppLead && !used) {
    const st = needState();
    if (!st) return;
    const word = oppLead[2] ?? oppLead[1];
    const side: SideId = word && !/^(my|me|mine)$/.test(word) ? 'opp' : 'me';
    const pool = poolOf(st, [side]);
    let parts = oppLead[3].split(/\s*(?:,|&|\band\b)\s*/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      // "lead a b": try every place to cut the words. Prefer cuts where both halves are exact names.
      const words = parts[0].split(' ');
      const cuts: {a: string; b: string; score: number}[] = [];
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
        const ra = resolveName('species', a, pool), rb = resolveName('species', b, pool);
        if (ra.ok && rb.ok) cuts.push({a, b, score: (ra.guessed ? 1 : 0) + (rb.guessed ? 1 : 0)});
      }
      const best = Math.min(...cuts.map(c => c.score));
      const top = cuts.filter(c => c.score === best);
      if (top.length === 1) parts = [top[0].a, top[0].b];
      else if (top.length > 1) { warn('AmbiguousName', `could not tell where the two lead names split: use a comma, "lead A, B"`); return; }
    }
    if (parts.length !== 2) { warn('MissingArg', '"lead" needs two Pokémon, for example "lead Whimsicott, Kingambit"'); return; }
    const names: string[] = [];
    for (const p of parts) {
      const r = resolveName('species', p, pool);
      if (!r.ok) { fail(r); continue; }
      const i = findMon(st, side, r.name);
      if (i < 0) { warn('NotInBattle', `${r.name} is not on ${side === 'me' ? 'my' : 'the opponent'} team`); continue; }
      guessed(p, r);
      names.push(presentName(st.sides[side].team[i]));
    }
    if (names.length !== 2) return;
    if (toId(names[0]) === toId(names[1])) { warn('SameMon', 'the two leads must differ'); return; }
    names.forEach((species, slot) => res.events.push({...base, type: 'SwitchedIn', side, species, slot: slot as 0 | 1}));
    return;
  }

  if (head === 'switch') {
    const m = /^switch\s+(?:in\s+)?(.+?)\s+in(?:\s+for\s+(.+))?$/.exec(norm) ?? /^switch\s+(.+?)\s+for\s+(.+)$/.exec(norm);
    if (!m) { warn('BadSyntax', 'say "switch <mon> in for <mon>"'); return; }
    const inn = monRef(m[1]);
    if (!inn) return;
    let replaces: string | undefined;
    if (m[2]) {
      const out = monRef(m[2], inn.side);
      if (!out) return;
      if (out.side !== inn.side) { warn('WrongSide', `${out.mon.species} is on the other side`); return; }
      replaces = out.mon.species;
    }
    res.events.push({...base, type: 'SwitchedIn', side: inn.side, species: evName(inn), ...(replaces ? {replaces} : {})});
    if (inn.side === 'me') res.action = {kind: 'switch', to: inn.idx};
    return;
  }

  if (head === 'weather') {
    const w = rest.toLowerCase().replace(/\s+/g, ' ');
    if (!WEATHER.has(w)) { warn('BadSyntax', `weather is one of ${[...WEATHER].join(', ')}`); return; }
    const wx = normalizeWeather(w === 'clear' ? 'none' : w);
    if (wx && state?.field.weather?.name === wx) { already(`${wx} weather`); return; }
    res.events.push({...base, type: 'FieldChanged', kind: 'weather', value: w === 'clear' ? 'none' : w});
    return;
  }
  if (head === 'terrain') {
    const t = rest.toLowerCase().replace(/\s+/g, ' ').replace(/ terrain$/, '');
    if (!['electric', 'grassy', 'misty', 'psychic', 'none', 'clear'].includes(t)) { warn('BadSyntax', 'terrain is one of electric, grassy, misty, psychic, none'); return; }
    const tn = normalizeTerrain(t === 'clear' ? 'none' : t);
    if (tn && state?.field.terrain?.name === tn) { already(`${tn} Terrain`); return; }
    res.events.push({...base, type: 'FieldChanged', kind: 'terrain', value: t === 'clear' ? 'none' : t});
    return;
  }
  if (head === 'trickroom' || (head === 'trick' && /^room\b/.test(rest.toLowerCase()))) {
    const arg = (head === 'trick' ? rest.replace(/^room\s*/i, '') : rest).toLowerCase().trim();
    if (arg !== '' && arg !== 'on' && arg !== 'off') { warn('BadSyntax', 'say "trickroom on" or "trickroom off"'); return; }
    if (arg !== 'off' && state?.field.trickRoom) { already('Trick Room'); return; }
    res.events.push({...base, type: 'FieldChanged', kind: 'trickroom', value: arg !== 'off'});
    return;
  }
  if (room) {
    const kind = room[1].replace(' ', '') as 'gravity' | 'magicroom' | 'wonderroom';
    const on = room[2] !== 'off';
    const up = state?.field[kind === 'gravity' ? 'gravity' : kind === 'magicroom' ? 'magicRoom' : 'wonderRoom'];
    if (on && up) { already(FIELD_LABEL[kind]); return; }
    res.events.push({...base, type: 'FieldChanged', kind, value: on});
    return;
  }
  if (fieldCmd) {
    const {kind, side, arg} = fieldCmd;
    if (!side) { warn('MissingArg', `say whose side: "${FIELD_LABEL[kind].toLowerCase()} me" or "${FIELD_LABEL[kind].toLowerCase()} opp"`); return; }
    const off = arg === 'off';
    if (kind === 'spikes' || kind === 'toxicspikes') {
      const max = kind === 'spikes' ? 3 : 2;
      const st = needState();
      if (!st) return;
      const cur = st.field.sides[side].hazards?.[kind === 'spikes' ? 'spikes' : 'toxicSpikes'] ?? 0;
      // With no number it is one more layer, as the move adds.
      const n = off ? 0 : typeof arg === 'number' ? arg : cur + 1;
      if (n < 0 || n > max) { warn('BadNumber', `${FIELD_LABEL[kind]} takes 0 to ${max} layers`); return; }
      if (n === cur && n > 0) { already(`${FIELD_LABEL[kind]} (${n})`); return; }
      res.events.push({...base, type: 'FieldChanged', kind, value: n, side});
      return;
    }
    if (typeof arg === 'number') { warn('BadSyntax', `${FIELD_LABEL[kind]} takes "on" or "off", not a number`); return; }
    const sf = state?.field.sides[side];
    const up = kind === 'stealthrock' ? sf?.hazards?.stealthRock : kind === 'stickyweb' ? sf?.hazards?.stickyWeb
      : sf?.[kind === 'tailwind' ? 'tailwind' : kind === 'reflect' ? 'reflect' : kind === 'lightscreen' ? 'lightScreen' : 'auroraVeil'];
    if (!off && up) { already(`${sideLabel(side)} ${FIELD_LABEL[kind]}`); return; }
    res.events.push({...base, type: 'FieldChanged', kind, value: !off, side});
    return;
  }

  // ---- events about a Pokémon ----
  if (used) {
    let what = used[2];
    let megaFlag = false, failed = false;
    for (let i = 0; i < 2; i++) {
      if (/\s*\(?\bfailed\b\)?$/.test(what)) { failed = true; what = what.replace(/\s*\(?\bfailed\b\)?$/, ''); }
      if (/\s*\(?\bmega\b\)?$/.test(what)) { megaFlag = true; what = what.replace(/\s*\(?\bmega\b\)?$/, ''); }
    }
    const cut = /\s+(?:on|at|->|→)\s+/.exec(what);
    const moveText = cut ? what.slice(0, cut.index) : what;
    const targetText = cut ? what.slice(cut.index + cut[0].length).trim() : '';
    const actor = monRef(used[1]);
    if (!actor) return;
    const mr = resolveName('move', moveText, knownMoves(actor.mon));
    if (!mr.ok) { fail(mr); return; }
    guessed(moveText, mr);

    let target: string | undefined;
    let targetAlly = false;
    let tref: TargetRef | undefined;
    if (targetText) {
      const t = targetText.toLowerCase();
      if (t === 'all') tref = {kind: 'spreadAll'};
      else if (t === 'foes' || t === 'both' || t === 'both foes') tref = {kind: 'spreadFoes'};
      else if (t === 'ally' || t === 'partner') {
        tref = {kind: 'ally'};
        const sd = state!.sides[actor.side];
        const j = sd.actives.find(i => i !== null && i !== actor.idx);
        if (j !== undefined && j !== null) { target = presentName(sd.team[j]); targetAlly = true; }
      } else {
        const tm = monRef(targetText, other(actor.side));
        if (!tm) return;
        target = evName(tm);
        targetAlly = tm.side === actor.side;
        if (tm.side === actor.side) tref = tm.idx === actor.idx ? {kind: 'self'} : {kind: 'ally'};
        else if (tm.mon.slot !== undefined) tref = {kind: 'foe', slot: tm.mon.slot};
      }
    }
    if (megaFlag) {
      const f = megaForme(actor);
      if (!f) return;
      res.events.push({...base, type: 'FormeChanged', side: actor.side, species: actor.mon.species, forme: f});
    }
    res.events.push({...base, type: 'MoveUsed', side: actor.side, species: evName(actor), move: mr.name, ...(target ? {target} : {}), ...(targetAlly ? {targetAlly} : {}), ...(failed ? {failed: true} : {})});
    if (actor.side === 'me') res.action = {kind: 'move', move: mr.name, ...(tref ? {target: tref} : {}), ...(megaFlag ? {mega: true} : {})};
    return;
  }
  if (hp) {
    const m = monRef(hp[1]);
    if (!m) return;
    const read = readHp(m, hp[2], hp[3]);
    if (!read) return;
    const {n, points} = read;
    const tail = hp[4] ?? '';
    const crit = /\bcrit/.test(tail);
    const from = /\bfrom\s+(.+?)(?:\s+crit(?:ical(?: hit)?)?)?$/.exec(tail)?.[1];
    res.events.push({...base, type: 'HpChanged', side: m.side, species: m.mon.species, hpPct: n, ...(points === undefined ? {} : {hp: points}), ...(crit ? {crit: true} : {}), ...(from ? {from} : {})});
    return;
  }
  if (item) {
    const m = monRef(item[1]);
    if (!m) return;
    const known = m.side === 'me' ? m.mon.set?.item : m.mon.revealed.item ?? m.mon.sheet?.item;
    const r = resolveName('item', item[2], known ? [known] : []);
    if (!r.ok) { fail(r); return; }
    guessed(item[2], r);
    res.events.push({...base, type: 'ItemRevealed', side: m.side, species: m.mon.species, item: r.name, ...(item[3] ? {consumed: true} : {})});
    return;
  }
  if (ability) {
    const m = monRef(ability[1]);
    if (!m) return;
    const r = resolveName('ability', ability[2]);
    if (!r.ok) { fail(r); return; }
    guessed(ability[2], r);
    res.events.push({...base, type: 'AbilityRevealed', side: m.side, species: m.mon.species, ability: r.name});
    return;
  }
  if (status) {
    const m = monRef(status[1]);
    if (!m) return;
    res.events.push({...base, type: 'StatusChanged', side: m.side, species: m.mon.species, status: STATUS_OF[status[2]]});
    return;
  }
  if (statA || statB) {
    const [who, name, delta] = statA ? [statA[1], statA[2], statA[3]] : [statB![1], statB![3], statB![2]];
    const m = monRef(who);
    if (!m) return;
    const d = Number(delta);
    if (d === 0 || Math.abs(d) > 6) { warn('BadNumber', 'a stat changes by 1 to 6 stages'); return; }
    res.events.push({...base, type: 'StatChanged', side: m.side, species: m.mon.species, stat: statId(name), delta: d});
    return;
  }
  if (vol) {
    const {v, m: hit} = vol;
    const m = monRef(hit![1]);
    if (!m) return;
    const off = !!hit![3];
    const arg = hit![2]?.trim();
    let value: boolean | number | string = !off;
    if (!off && (v.kind === 'encore' || v.kind === 'disable')) {
      if (!arg) { warn('MissingArg', `say which move: "${m.mon.species} ${v.kind === 'encore' ? 'encored' : 'disabled'} <move>"`); return; }
      const mr = resolveName('move', arg, knownMoves(m.mon));
      if (!mr.ok) { fail(mr); return; }
      guessed(arg, mr);
      value = mr.name;
    } else if (!off && v.kind === 'perish') value = arg ? Number(arg) : 3;
    res.events.push({...base, type: 'VolatileChanged', side: m.side, species: m.mon.species, volatile: v.kind, value});
    return;
  }
  if (fainted) {
    const m = monRef(fainted[1]);
    if (m) res.events.push({...base, type: 'Fainted', side: m.side, species: m.mon.species});
    return;
  }
  if (revived) {
    const m = monRef(revived[1]);
    if (!m) return;
    if (revived[2] === undefined) { warn('MissingArg', `say its HP: "${m.mon.species} revived 50"`); return; }
    const read = readHp(m, revived[2], revived[3]);
    if (!read) return;
    const {n, points} = read;
    if (n <= 0) { warn('BadNumber', 'a revived Pokémon has HP above 0'); return; }
    res.events.push({...base, type: 'Revived', side: m.side, species: m.mon.species, hpPct: n, ...(points === undefined ? {} : {hp: points})});
    return;
  }
  if (mega) {
    const m = monRef(mega[1]);
    if (!m) return;
    const f = megaForme(m, mega[2]);
    if (f) res.events.push({...base, type: 'FormeChanged', side: m.side, species: m.mon.species, forme: f});
    return;
  }

  warn('UnknownCommand', `did not understand "${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}". Try: advise, preview, <mon> used <move> on <mon>, <mon> hp 50%, switch <mon> in for <mon>, end turn, undo. "help" lists every command`);
}
