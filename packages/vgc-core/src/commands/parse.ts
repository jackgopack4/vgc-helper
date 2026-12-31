import type {BattleEvent} from '../events';
import {validateEvent} from '../events';
import {toId} from '../format';
import {canonicalName} from '../dex';
import {parsePaste} from '../parse';
import {findMon} from '../state';
import {isMegaForme} from '../state/select';
import type {BattleState, MonState} from '../state/types';
import {megaFormeOf, type ObservedMine} from '../turn/actions';
import type {TargetRef} from '../turn/types';
import type {OpponentSheet, PokemonSet, SideId, Warning} from '../types';
import {legalSpeciesNames, resolveName, type NameResult} from './names';

/** A command that is not a battle event. */
export type Command =
  | {kind: 'team'; sets: PokemonSet[]}
  | {kind: 'preview'} | {kind: 'advise'} | {kind: 'undo'} | {kind: 'state'};

export interface ParseResult {
  events: BattleEvent[];
  /** What my side did, for commands about my own mons (`<mon> used`, `switch`): the observed action of that slot. */
  action?: ObservedMine;
  command?: Command;
  warnings: Warning[];
  /** The parsed command in words, so the user can check it. Empty when nothing was parsed. */
  echo: string;
}

const MAX_TEXT = 200_000;
const WEATHER = new Set(['sun', 'sunny', 'rain', 'sand', 'sandstorm', 'snow', 'hail', 'none', 'clear']);

interface MonRef { side: SideId; idx: number; mon: MonState; typed: string }

const base = {source: 'cli' as const, confidence: 1};
const other = (s: SideId): SideId => (s === 'me' ? 'opp' : 'me');
const label = (side: SideId, species: string): string => `${species} (${side})`;

function describe(e: BattleEvent): string {
  switch (e.type) {
    case 'OpponentTeamSeen': return `opponent team: ${e.species.join(', ')}`;
    case 'OpponentSheetSeen': return `opponent sheet: ${e.sheets.map(s => s.species).join(', ')}`;
    case 'BroughtRevealed': return `${e.side} brought ${e.species.join(', ')}`;
    case 'SwitchedIn': return `${label(e.side, e.species)} switched in${e.replaces ? ` for ${e.replaces}` : ''}`;
    case 'MoveUsed': return `${label(e.side, e.species)} used ${e.move}${e.target ? ` on ${e.target}` : ''}${e.failed ? ' (failed)' : ''}`;
    case 'HpChanged': return `${label(e.side, e.species)} HP ${e.hpPct}%`;
    case 'FormeChanged': return `${label(e.side, e.species)} became ${e.forme}`;
    case 'Fainted': return `${label(e.side, e.species)} fainted`;
    case 'FieldChanged': return `${e.kind} ${String(e.value)}`;
    case 'TurnEnded': return 'end of turn';
    default: return e.type;
  }
}

/**
 * Parse one line of the command language into events. Pure, and it never throws: a bad command gives warnings and no events.
 * `state` is needed for every command that names a Pokémon in play; the setup commands (`team`, `oppsheet`, `opp`) work without it.
 */
export function parseCommand(text: string, state?: BattleState): ParseResult {
  const res: ParseResult = {events: [], warnings: [], echo: ''};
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
    else if (!res.echo) res.echo = res.events.map(describe).join('; ');
  } catch (e) {
    return {events: [], warnings: [{code: 'ParseFailed', message: `could not parse the command: ${(e as Error)?.message ?? 'unknown error'}`}], echo: ''};
  }
  return res;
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
  /** The species name an event carries: the team name, or the Mega forme when the user typed it. */
  const evName = (m: MonRef): string => (isMegaForme(m.typed) && toId(m.typed) !== toId(m.mon.species) ? m.typed : m.mon.species);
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
  const used = /^(.+?)\s+(?:used|uses)\s+(.+)$/.exec(norm);
  const hp = /^(.+?)\s+hp\s+(\d+(?:\.\d+)?)\s*%?$/.exec(norm);
  const fainted = /^(.+?)\s+(?:fainted|faints|faint)$/.exec(norm);
  const mega = /^(.+?)\s+mega(?:\s+evolves?|\s+evolved)?(?:\s+([xyz]))?$/.exec(norm);
  const isEvent = !!(used || hp || fainted || mega);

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

  if (head === 'lead') {
    const st = needState();
    if (!st) return;
    const pool = poolOf(st, ['me']);
    let parts = rest.split(/\s*(?:,|&|\band\b)\s*/).map(s => s.trim()).filter(Boolean);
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
      const i = findMon(st, 'me', r.name);
      if (i < 0) { warn('NotInBattle', `${r.name} is not on my team`); continue; }
      guessed(p, r);
      names.push(st.sides.me.team[i].species);
    }
    if (names.length !== 2) return;
    if (toId(names[0]) === toId(names[1])) { warn('SameMon', 'the two leads must differ'); return; }
    names.forEach((species, slot) => res.events.push({...base, type: 'SwitchedIn', side: 'me', species, slot: slot as 0 | 1}));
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
    res.events.push({...base, type: 'FieldChanged', kind: 'weather', value: w === 'clear' ? 'none' : w});
    return;
  }
  if (head === 'terrain') {
    const t = rest.toLowerCase().replace(/\s+/g, ' ').replace(/ terrain$/, '');
    if (!['electric', 'grassy', 'misty', 'psychic', 'none', 'clear'].includes(t)) { warn('BadSyntax', 'terrain is one of electric, grassy, misty, psychic, none'); return; }
    res.events.push({...base, type: 'FieldChanged', kind: 'terrain', value: t === 'clear' ? 'none' : t});
    return;
  }
  if (head === 'trickroom' || (head === 'trick' && /^room\b/.test(rest.toLowerCase()))) {
    const arg = (head === 'trick' ? rest.replace(/^room\s*/i, '') : rest).toLowerCase().trim();
    if (arg !== '' && arg !== 'on' && arg !== 'off') { warn('BadSyntax', 'say "trickroom on" or "trickroom off"'); return; }
    res.events.push({...base, type: 'FieldChanged', kind: 'trickroom', value: arg !== 'off'});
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
        if (j !== undefined && j !== null) { target = sd.team[j].species; targetAlly = true; }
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
    const n = Number(hp[2]);
    if (!(n >= 0 && n <= 100)) { warn('BadNumber', 'HP is a percentage from 0 to 100'); return; }
    res.events.push({...base, type: 'HpChanged', side: m.side, species: m.mon.species, hpPct: n});
    return;
  }
  if (fainted) {
    const m = monRef(fainted[1]);
    if (m) res.events.push({...base, type: 'Fainted', side: m.side, species: m.mon.species});
    return;
  }
  if (mega) {
    const m = monRef(mega[1]);
    if (!m) return;
    const f = megaForme(m, mega[2]);
    if (f) res.events.push({...base, type: 'FormeChanged', side: m.side, species: m.mon.species, forme: f});
    return;
  }

  warn('UnknownCommand', `did not understand "${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}". Try: advise, preview, <mon> used <move> on <mon>, <mon> hp 50%, switch <mon> in for <mon>, end turn, undo`);
}
