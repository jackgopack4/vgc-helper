/**
 * Showdown replay log parser (M8 S3). `parseReplay(log)` turns the text of a `.log` into, for each player, the event stream the core
 * expects (`BattleEvent[]`, `source: 'replay'`), plus what each player really chose each turn (`ObservedMine`).
 *
 * Every protocol claim cites the pinned Showdown ref 3d04c821e98f0eb57591433cd517e0a25963319e: `sim/SIM-PROTOCOL.md` for the message
 * formats, `sim/battle-actions.ts`, `sim/battle.ts` and `data/*.ts` for who writes them. The parser never throws on log input: a line it
 * cannot use becomes a warning with its line number.
 */
import {Teams} from '@pkmn/sets';
import {canonicalName, spToRecord, type BattleEvent, type FieldKind, type ObservedMine, type OpponentSheet, type PokemonSet, type SideId, type TargetRef, type VolatileKind} from '../../packages/vgc-core/src';
import {GUARD_MOVES, STALL_MOVES, moveId, targetClass} from '../../packages/vgc-core/src/turn/movedata';
import {chooseStatPoints, type SpChoice, type SpRule} from './statpoints';

export type Player = 'p1' | 'p2';
export interface ReplayWarning {code: string; line: number; message: string}
/** What a player did in one slot, as the log shows it. `cant`: the mon did not act, and why. */
export interface ActionRecord {
  slot: 0 | 1; species: string; kind: 'move' | 'switch' | 'cant';
  move?: string; target?: string; to?: string; reason?: string;
  /** False for a called or forced move (`[from]...`) and for a refill or pivot switch. */
  choice: boolean; mega?: boolean;
}
export interface ObservedTurn {
  /** `full`: every active slot has an observed choice. `partial`: some. `none`: none. */
  complete: 'full' | 'partial' | 'none';
  slots: [ObservedMine | undefined, ObservedMine | undefined];
}
export interface ReplayTurn {
  /** 0 holds the lead switch-ins, 1.. the turns. */
  n: number;
  events: {p1View: BattleEvent[]; p2View: BattleEvent[]};
  actions: {p1: ActionRecord[]; p2: ActionRecord[]};
  observed: {p1: ObservedTurn; p2: ObservedTurn};
  /** The turn has a `replace` or `-transform`: the engine cannot model it, so scoring skips the turn. */
  unreliable: boolean;
}
export interface SideSheet {
  /** The full sets with stat points filled by Decision 4, in showteam order (the index `observed` switches use). */
  sets: PokemonSet[];
  /** The same mons as the opponent sees them: no stat points. */
  opp: OpponentSheet[];
  choices: SpChoice[];
}
export interface ParsedReplay {
  id: string;
  format: string;
  players: {p1: string; p2: string};
  winner: Player | null;
  sheets: {p1: SideSheet; p2: SideSheet} | null;
  preview: {p1: string[]; p2: string[]};
  leads: {p1: string[]; p2: string[]};
  turns: ReplayTurn[];
  warnings: ReplayWarning[];
}
/** `closed` keeps the opponent's sheet out of the events, as on the in-game ladder. */
export type SheetMode = 'open' | 'closed';
export interface ParseOptions {id?: string; spRule?: SpRule; sheets?: SheetMode}

type Draft = BattleEvent extends infer E ? E extends BattleEvent ? Omit<E, 'source' | 'confidence'> : never : never;
type Stat = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
const STATS: readonly Stat[] = ['atk', 'def', 'spa', 'spd', 'spe'];
const STATUSES = new Set(['brn', 'par', 'psn', 'tox', 'slp', 'frz']);
const toId = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const other = (p: Player): Player => (p === 'p1' ? 'p2' : 'p1');

/** Lines the table in the plan ignores (S3). `t:` is the timestamp line `|t:|123`. */
const IGNORED = new Set([
  '', 'c', 'c:', 'j', 'l', 'raw', 'html', 'uhtml', 'uhtmlchange', 'inactive', 'inactiveoff', 't:', 'gametype', 'gen', 'rule', 'clearpoke',
  'teampreview', 'start', '-supereffective', '-resisted', '-miss', '-hitcount', '-notarget', '-anim', '-hint',
  '-message', '-center', '-fieldactivate', '-singleturn', 'rated', 'teamsize', 'bigerror', 'n', 'b', 'B', 'J', 'L', 'N', 'chat', 'debug',
]);

/** `-weather` names are condition ids (data/conditions.ts: raindance 506, sunnyday 580, sandstorm 655, hail 685, snowscape 721, primordialsea 539, desolateland 617, deltastream 745). */
const WEATHER: Record<string, string> = {
  raindance: 'rain', sunnyday: 'sun', sandstorm: 'sand', hail: 'hail', snowscape: 'snow', snow: 'snow',
  primordialsea: 'heavy rain', desolateland: 'harsh sunshine', deltastream: 'strong winds',
};
const TERRAIN: Record<string, string> = {electricterrain: 'Electric', grassyterrain: 'Grassy', mistyterrain: 'Misty', psychicterrain: 'Psychic'};
/** `-fieldstart` effect ids: `move: Trick Room` (data/moves.ts:19968), `move: Gravity`, `move: Magic Room`, `move: Wonder Room`, terrains. */
const ROOMS: Record<string, FieldKind> = {trickroom: 'trickroom', gravity: 'gravity', magicroom: 'magicroom', wonderroom: 'wonderroom'};
/** `-sidestart` effect ids: Tailwind (moves.ts:18903), Reflect 14875, Light Screen 10350, Aurora Veil 865, Stealth Rock 17834, Spikes 17520, Toxic Spikes, Sticky Web 17954. */
const SIDE: Record<string, FieldKind> = {
  tailwind: 'tailwind', reflect: 'reflect', lightscreen: 'lightscreen', auroraveil: 'auroraveil',
  stealthrock: 'stealthrock', spikes: 'spikes', toxicspikes: 'toxicspikes', stickyweb: 'stickyweb',
};
const MAX_LAYERS: Partial<Record<FieldKind, number>> = {spikes: 3, toxicspikes: 2};
/** `-start`/`-end` effect ids: Taunt moves.ts:18997, Encore 4755, Disable 3695, confusion conditions.ts:171, Substitute 18339, Leech Seed 10221, Yawn 21163, Imprison 9507, Torment 19726, Throat Chop 19408. */
const VOLATILE: Record<string, VolatileKind> = {
  taunt: 'taunt', encore: 'encore', disable: 'disable', confusion: 'confusion', substitute: 'substitute', leechseed: 'leechseed',
  yawn: 'yawn', imprison: 'imprison', torment: 'torment', throatchop: 'throatchop',
};

interface Ident {player: Player; slot?: 0 | 1; nick: string}
/** `p1a: Nickname` (active) or `p1: Nickname` (bench, or a side). SIM-PROTOCOL.md:25-40. */
function parseIdent(s: string | undefined): Ident | undefined {
  const m = /^(p[1-4])([a-d])?: (.*)$/.exec((s ?? '').trim());
  if (!m || (m[1] !== 'p1' && m[1] !== 'p2')) return undefined;
  const slot = m[2] === undefined ? undefined : m[2] === 'a' ? 0 : m[2] === 'b' ? 1 : undefined;
  return {player: m[1], slot, nick: m[3]};
}

/** HP field `N/100`, optionally with a color suffix, then an optional status (sim/pokemon.ts:2083-2123); a faint is `0 fnt`. */
export function parseHp(s: string | undefined): {pct: number; status?: string; fainted: boolean} | undefined {
  const m = /^(\d+)(?:\/(\d+))?[ygr]?(?: (\w+))?$/.exec((s ?? '').trim());
  if (!m) return undefined;
  const max = m[2] === undefined ? 100 : Number(m[2]);
  if (!(max > 0)) return undefined;
  const pct = Math.max(0, Math.min(100, (Number(m[1]) / max) * 100));
  return {pct, status: m[3], fainted: m[3] === 'fnt'};
}

interface MonInfo {species: string; boosts: Record<Stat, number>; status: string | null; fainted?: boolean; /** Its ability is copied or swapped (Trace, Skill Swap) until it leaves the field. */ borrowed?: boolean}
const newInfo = (species: string): MonInfo => ({species, boosts: {atk: 0, def: 0, spa: 0, spd: 0, spe: 0}, status: null, borrowed: false});

interface TurnBuilder {
  n: number; p1View: BattleEvent[]; p2View: BattleEvent[];
  actions: {p1: ActionRecord[]; p2: ActionRecord[]};
  choice: {p1: [ObservedMine?, ObservedMine?]; p2: [ObservedMine?, ObservedMine?]};
  expected: {p1: number; p2: number};
  unreliable: boolean; anyMove: boolean; afterUpkeep: boolean;
  /** For each current position, the position that mon had when the turn started (Ally Switch moves it). Choices are keyed by the start. */
  origin: {p1: [0 | 1, 0 | 1]; p2: [0 | 1, 0 | 1]};
}
const startOrigin = (): TurnBuilder['origin'] => ({p1: [0, 1], p2: [0, 1]});

export function parseReplay(log: string, opts: ParseOptions = {}): ParsedReplay {
  const rule: SpRule = opts.spRule ?? 'usage';
  const warnings: ReplayWarning[] = [];
  let ln = 0;
  /** Pokémon with a `-crit` line whose damage has not come yet. */
  const crits = new Set<string>();
  const warn = (code: string, message: string) => { warnings.push({code, line: ln, message}); };

  const players = {p1: '', p2: ''};
  let format = '';
  let winner: Player | null = null;
  const preview: {p1: string[]; p2: string[]} = {p1: [], p2: []};
  const packed: {p1?: string; p2?: string} = {};
  let sheets: ParsedReplay['sheets'] = null;
  const leads: {p1: string[]; p2: string[]} = {p1: [], p2: []};
  const turns: ReplayTurn[] = [];

  const speciesCache = new Map<string, string>();
  const canon = (kind: 'species' | 'move' | 'item' | 'ability', name: string): string => {
    const key = `${kind}:${name}`;
    const hit = speciesCache.get(key);
    if (hit !== undefined) return hit;
    const c = canonicalName(kind, name);
    if (!c && name) warn('UnknownName', `unknown ${kind} "${name}"`);
    const out = c ?? name;
    speciesCache.set(key, out);
    return out;
  };

  const infos = new Map<string, MonInfo>();
  const slotMon: Record<Player, [string | null, string | null]> = {p1: [null, null], p2: [null, null]};
  const lastMoveOf = new Map<string, string>();
  const layers: Record<Player, {spikes: number; toxicspikes: number}> = {p1: {spikes: 0, toxicspikes: 0}, p2: {spikes: 0, toxicspikes: 0}};
  const megaPending: Record<Player, [boolean, boolean]> = {p1: [false, false], p2: [false, false]};
  let teamList: Record<Player, string[]> = {p1: [], p2: []};
  let lastActor: string | undefined;
  let lastMove: {events: BattleEvent[]; key: string; move: string} | null = null;
  let initDone = false;

  let cur: TurnBuilder = {
    n: 0, p1View: [], p2View: [], actions: {p1: [], p2: []}, choice: {p1: [], p2: []}, expected: {p1: 0, p2: 0},
    unreliable: false, anyMove: false, afterUpkeep: false, origin: startOrigin(),
  };

  const sideOf = (view: Player) => (p: Player): SideId => (p === view ? 'me' : 'opp');
  /** Add one event to both views and return the two objects. */
  const emit = (make: (s: (p: Player) => SideId) => Draft): BattleEvent[] => {
    const out: BattleEvent[] = [];
    for (const view of ['p1', 'p2'] as const) {
      const ev = {...make(sideOf(view)), source: 'replay', confidence: 1} as BattleEvent;
      (view === 'p1' ? cur.p1View : cur.p2View).push(ev);
      out.push(ev);
    }
    return out;
  };
  /** Add an event to one view only. */
  const emitTo = (view: Player, draft: Draft) => {
    (view === 'p1' ? cur.p1View : cur.p2View).push({...draft, source: 'replay', confidence: 1} as BattleEvent);
  };

  const info = (id: Ident): MonInfo => {
    const key = `${id.player}:${id.nick}`;
    let i = infos.get(key);
    if (!i) {
      warn('UnknownMon', `no switch-in seen for ${key}`);
      i = newInfo(canon('species', id.nick));
      infos.set(key, i);
    }
    return i;
  };
  const keyOf = (id: Ident) => `${id.player}:${id.nick}`;

  const ensureInit = () => {
    if (initDone) return;
    initDone = true;
    if (packed.p1 !== undefined && packed.p2 !== undefined) {
      const built = {p1: buildSheet(packed.p1), p2: buildSheet(packed.p2)};
      if (built.p1 && built.p2) sheets = {p1: built.p1, p2: built.p2};
    } else if (packed.p1 !== undefined || packed.p2 !== undefined) {
      warn('PartialShowteam', 'only one player has a showteam; no sheets');
    }
    if (!sheets) warn('NoShowteam', 'no open team sheets in this log');
    teamList = {
      p1: sheets ? sheets.p1.sets.map(s => s.species) : preview.p1,
      p2: sheets ? sheets.p2.sets.map(s => s.species) : preview.p2,
    };
    for (const view of ['p1', 'p2'] as const) {
      const o = other(view);
      const seen = preview[o].length ? preview[o] : sheets ? sheets[o].sets.map(s => s.species) : [];
      if (seen.length) emitTo(view, {type: 'OpponentTeamSeen', species: seen});
      if (sheets && opts.sheets !== 'closed') emitTo(view, {type: 'OpponentSheetSeen', sheets: sheets[o].opp});
    }
  };

  /** `|showteam|p1|PACKED` is the open team sheet: sim/battle.ts:3249-3297 (name '', evs null, nature kept in Champions). */
  const buildSheet = (pack: string): SideSheet | undefined => {
    let team: ReturnType<typeof Teams.unpackTeam>;
    try { team = Teams.unpackTeam(pack); } catch { team = undefined; }
    if (!team || !team.team.length) { warn('BadShowteam', 'cannot unpack the showteam'); return undefined; }
    const sets: PokemonSet[] = [];
    const opp: OpponentSheet[] = [];
    const choices: SpChoice[] = [];
    for (const t of team.team) {
      const species = canon('species', t.species || t.name);
      const moves = t.moves.map(m => canon('move', m));
      const nature = t.nature || 'Serious';
      const item = t.item ? canon('item', t.item) : undefined;
      const ability = t.ability ? canon('ability', t.ability) : undefined;
      const choice = chooseStatPoints(species, nature, moves, rule);
      choices.push(choice);
      sets.push({
        species, ...(item ? {item} : {}), ...(ability ? {ability} : {}), nature, moves, statPoints: spToRecord(choice.sp),
        level: t.level || 50, ...(t.gender ? {gender: t.gender} : {}),
      });
      opp.push({species, ...(ability ? {ability} : {}), ...(item ? {item} : {}), moves, ...(t.nature ? {nature: t.nature} : {})});
    }
    return {sets, opp, choices};
  };

  const teamIndex = (p: Player, species: string): number | undefined => {
    const list = teamList[p];
    const id = toId(species);
    let i = list.findIndex(s => toId(s) === id);
    if (i < 0) {
      const base = (s: string) => toId(s.replace(/-Mega(-[XYZ])?$/, '').split('-')[0]);
      const hits = list.map((s, k) => (base(s) === base(species) ? k : -1)).filter(k => k >= 0);
      i = hits.length === 1 ? hits[0] : -1;
    }
    return i >= 0 ? i : undefined;
  };

  const closeTurn = () => {
    const observed = {} as ReplayTurn['observed'];
    for (const p of ['p1', 'p2'] as const) {
      const slots: ObservedTurn['slots'] = [cur.choice[p][0], cur.choice[p][1]];
      const got = slots.filter(Boolean).length;
      const want = cur.n === 0 ? 0 : cur.expected[p];
      observed[p] = {complete: got === 0 ? 'none' : got >= want ? 'full' : 'partial', slots};
    }
    turns.push({
      n: cur.n, events: {p1View: cur.p1View, p2View: cur.p2View}, actions: cur.actions, observed, unreliable: cur.unreliable,
    });
  };
  const startTurn = (n: number) => {
    const expected = {p1: 0, p2: 0};
    for (const p of ['p1', 'p2'] as const) expected[p] = slotMon[p].filter(Boolean).length;
    cur = {n, p1View: [], p2View: [], actions: {p1: [], p2: []}, choice: {p1: [], p2: []}, expected, unreliable: false, anyMove: false, afterUpkeep: false, origin: startOrigin()};
    // A Mega Evolution whose user did not move (flinch, KO) is not a choice of a later move in that slot.
    megaPending.p1 = [false, false];
    megaPending.p2 = [false, false];
  };

  /** Where a move goes, from the mover's side. Unknown stays undefined, which matches any target. SIM-PROTOCOL.md:239 (`move|POKEMON|MOVE|TARGET`). */
  const targetRef = (mover: Ident, move: string, target: Ident | undefined): TargetRef | undefined => {
    const cls = targetClass(move);
    if (cls === 'spreadFoes') return {kind: 'spreadFoes'};
    if (cls === 'spreadAll') return {kind: 'spreadAll'};
    if (cls === 'self') return {kind: 'self'};
    if (cls === 'side') return {kind: 'side'};
    if (cls === 'field') return {kind: 'field'};
    if (cls === 'ally') return {kind: 'ally'};
    if (!target || target.slot === undefined) return undefined;
    if (target.player !== mover.player) return {kind: 'foe', slot: target.slot};
    return target.slot === mover.slot ? undefined : {kind: 'ally'};
  };

  const stat = (s: string | undefined): Stat | undefined => {
    if (s === 'accuracy' || s === 'evasion') { warn('UnmodeledStat', `${s} changes are not modeled`); return undefined; }
    return STATS.find(x => x === s);
  };
  const boost = (id: Ident, st: Stat, delta: number) => {
    const i = info(id);
    const next = Math.max(-6, Math.min(6, i.boosts[st] + delta));
    const d = next - i.boosts[st];
    i.boosts[st] = next;
    // validateEvent allows -6..6 for one event, so a bigger swing (an inverted +6) is sent as several.
    for (let left = d; left !== 0;) {
      const step = Math.max(-6, Math.min(6, left));
      left -= step;
      emit(s => ({type: 'StatChanged', side: s(id.player), species: i.species, stat: st, delta: step}));
    }
  };
  const setBoost = (id: Ident, st: Stat, to: number) => boost(id, st, Math.max(-6, Math.min(6, to)) - info(id).boosts[st]);

  const reveal = (owner: Ident, from: string | undefined) => {
    const m = /^(item|ability): (.+)$/.exec(from ?? '');
    if (!m) return;
    const i = info(owner);
    // The core takes no events for a fainted mon (Toxic Debris activates on the hit that knocks its holder out).
    if (i.fainted) return;
    // What a copied or swapped ability does says nothing about the Pokémon's own.
    if (m[1] === 'ability' && i.borrowed) return;
    if (m[1] === 'item') {
      const item = canon('item', m[2]);
      emit(s => ({type: 'ItemRevealed', side: s(owner.player), species: i.species, item}));
    } else {
      const ability = canon('ability', m[2]);
      emit(s => ({type: 'AbilityRevealed', side: s(owner.player), species: i.species, ability}));
    }
  };

  const setStatus = (id: Ident, status: string | null) => {
    const i = info(id);
    i.status = status;
    emit(s => ({type: 'StatusChanged', side: s(id.player), species: i.species, status: status as 'brn' | null}));
  };

  const setFieldSide = (p: Player, kind: FieldKind, value: boolean | number) =>
    emit(s => ({type: 'FieldChanged', kind, value, side: s(p)}));

  const handleVolatile = (id: Ident, effect: string, arg: string | undefined, on: boolean) => {
    const i = info(id);
    const eid = toId(effect.replace(/^(move|ability|item): /, ''));
    const perish = /^perish([0-3])$/.exec(eid);
    if (perish) {
      emit(s => ({type: 'VolatileChanged', side: s(id.player), species: i.species, volatile: 'perish', value: on ? Number(perish[1]) : false}));
      return;
    }
    const kind = VOLATILE[eid];
    if (!kind) { warn('UnmodeledVolatile', `-${on ? 'start' : 'end'} ${effect}`); return; }
    let value: boolean | number | string = on;
    if (on && kind === 'encore') {
      const last = lastMoveOf.get(keyOf(id));
      if (!last) { warn('EncoreNoMove', `Encore on ${i.species} with no earlier move`); return; }
      value = last;
    } else if (on && kind === 'disable') {
      if (!arg) { warn('DisableNoMove', 'Disable without a move'); return; }
      value = canon('move', arg);
    }
    emit(s => ({type: 'VolatileChanged', side: s(id.player), species: i.species, volatile: kind, value}));
  };

  /** The mon that set a weather or terrain: `[of]`, else whoever acted last. */
  const setterOf = (ofTag: string | undefined): {player: Player; species: string} | undefined => {
    const of = parseIdent(ofTag);
    const key = of ? keyOf(of) : lastActor;
    const i = key ? infos.get(key) : undefined;
    return key && i ? {player: key.slice(0, 2) as Player, species: i.species} : undefined;
  };

  /** An Ally Switch is held until the next line says whether it worked (`swap`) or not. */
  let allySwitch: {player: Player; species: string; move: string} | null = null;
  const flushAllySwitch = (failed: boolean) => {
    if (!allySwitch) return;
    const {player, species, move} = allySwitch;
    allySwitch = null;
    emit(s => ({type: 'MoveUsed', side: s(player), species, move, ...(failed ? {failed: true} : {})}));
  };
  /** `|swap|POKEMON|POSITION|[from] move: Ally Switch`: the two positions of that side trade places. */
  const swapSlots = (p: Player) => {
    slotMon[p] = [slotMon[p][1], slotMon[p][0]];
    megaPending[p] = [megaPending[p][1], megaPending[p][0]];
    cur.origin[p] = [cur.origin[p][1], cur.origin[p][0]];
  };

  // ---- the line loop ----
  const lines = log.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    ln = idx + 1;
    const raw = lines[idx];
    if (!raw.startsWith('|')) { if (raw.trim()) warn('UnknownLine', `not a protocol line: ${raw.slice(0, 40)}`); continue; }
    const parts = raw.split('|');
    const kind = parts[1] ?? '';
    const rest = parts.slice(2);
    const a: string[] = [];
    const tags: Record<string, string> = {};
    for (const p of rest) {
      const t = /^\[(\w+)\]\s?(.*)$/.exec(p);
      if (t) tags[t[1]] = t[2].trim();
      else a.push(p);
    }

    if (allySwitch && !['-anim', '-hint', '-message', 't:', 'c', 'c:', 'j', 'l', ''].includes(kind)) {
      if (kind === 'swap') flushAllySwitch(false);
      else if (kind === '-fail') flushAllySwitch(true);
      else { warn('AllySwitchUnresolved', `no swap or fail line after Ally Switch`); flushAllySwitch(true); }
    }

    if (kind === '-fail') {
      const id = parseIdent(a[0]);
      if (lastMove && id && keyOf(id) === lastMove.key && (STALL_MOVES.has(moveId(lastMove.move)) || GUARD_MOVES.has(moveId(lastMove.move)))) {
        for (const ev of lastMove.events) if (ev.type === 'MoveUsed') ev.failed = true;
      }
      lastMove = null;
      continue;
    }
    // a held move is only open to the line right after it (the minor lines in between do not close it)
    if (!['-anim', '-hint', '-message', 't:', 'c', 'c:', 'j', 'l', ''].includes(kind)) lastMove = null;

    // The turn ends here; faint refills come after `upkeep` and before the next `turn` line.
    if (kind === 'upkeep') {
      if (cur.n >= 1 && !cur.afterUpkeep) emit(() => ({type: 'TurnEnded'}));
      cur.afterUpkeep = true;
      continue;
    }
    if (IGNORED.has(kind) || kind.startsWith('t:')) continue;

    switch (kind) {
      case 'player': {
        // `player|p1|Name|avatar|rating`, SIM-PROTOCOL.md:42
        if (a[0] === 'p1' || a[0] === 'p2') players[a[0]] = a[1] ?? '';
        break;
      }
      case 'tier': format = a[0] ?? ''; break;
      case 'poke': {
        // `poke|p1|Species, L50, M|item`, SIM-PROTOCOL.md:88
        if (a[0] === 'p1' || a[0] === 'p2') preview[a[0]].push(canon('species', (a[1] ?? '').split(',')[0].trim()));
        break;
      }
      case 'showteam': {
        // The packed team uses `|` itself as a field separator, so the argument is the rest of the line.
        if (a[0] === 'p1' || a[0] === 'p2') packed[a[0]] = rest.slice(1).join('|');
        break;
      }
      case 'switch': case 'drag': {
        // `switch|POKEMON|DETAILS|HP STATUS`, battle-actions.ts:189-191; DETAILS `Species, L50, M`, pokemon.ts:558-575
        ensureInit();
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const species = canon('species', (a[1] ?? '').split(',')[0].trim());
        const slot = id.slot ?? 0;
        const replaces = slotMon[id.player][slot] ? infos.get(slotMon[id.player][slot]!)?.species : undefined;
        const key = keyOf(id);
        const fresh = newInfo(species);
        infos.set(key, fresh);
        slotMon[id.player][slot] = key;
        lastActor = key;
        const isChoice = kind === 'switch' && cur.n >= 1 && !cur.anyMove && !cur.afterUpkeep && !tags.from;
        if (isChoice) {
          const to = teamIndex(id.player, species);
          if (to === undefined) warn('UnknownTeamMember', `${species} is not in ${id.player}'s team`);
          cur.choice[id.player][cur.origin[id.player][slot]] = {kind: 'switch', ...(to === undefined ? {} : {to})};
        }
        cur.actions[id.player].push({slot: cur.origin[id.player][slot], species, kind: 'switch', to: species, choice: isChoice});
        if (cur.n === 0) leads[id.player][slot] = species;
        emit(s => ({type: 'SwitchedIn', side: s(id.player), species, slot, ...(replaces ? {replaces} : {})}));
        const hp = parseHp(a[2]);
        if (hp && !hp.fainted) {
          if (hp.pct < 100) emit(s => ({type: 'HpChanged', side: s(id.player), species, hpPct: hp.pct}));
          if (hp.status && STATUSES.has(hp.status)) { fresh.status = hp.status; setStatus(id, hp.status); }
        } else if (!hp) warn('BadHp', `cannot read HP "${a[2] ?? ''}"`);
        break;
      }
      case 'move': {
        // `move|POKEMON|MOVE|TARGET|tags`, battle-actions.ts:525; `[spread]` 684; `[still]` 662
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const i = info(id);
        const move = canon('move', a[1] ?? '');
        const tid = parseIdent(a[2]);
        const slot = id.slot ?? 0;
        const key = keyOf(id);
        lastActor = key;
        cur.anyMove = true;
        const spread = tags.spread !== undefined;
        const tinfo = tid && !spread && keyOf(tid) !== key ? info(tid) : undefined;
        const held = moveId(move) === 'allyswitch';
        const evs = held ? [] : emit(s => ({
          type: 'MoveUsed', side: s(id.player), species: i.species, move, ...(tinfo ? {target: tinfo.species} : {}),
          ...(tinfo && tid!.player === id.player ? {targetAlly: true} : {}),
          ...(tags.from === 'move: Round' ? {outOfOrder: true} : {}),
        }));
        if (held) allySwitch = {player: id.player, species: i.species, move};
        lastMove = {events: evs, key, move};
        lastMoveOf.set(key, move);
        // A locked move (second turn of a two-turn move, Outrage) is the only move the mon could pick, so it is the slot's choice.
        const choice = !tags.from || tags.from === 'lockedmove';
        const mega = megaPending[id.player][slot];
        cur.actions[id.player].push({slot: cur.origin[id.player][slot], species: i.species, kind: 'move', move, ...(tinfo ? {target: tinfo.species} : {}), choice, ...(mega && choice ? {mega: true} : {})});
        if (choice && cur.n >= 1) {
          let target = targetRef(id, move, tid);
          if (spread && target?.kind === 'foe') target = {kind: 'spreadFoes'};
          cur.choice[id.player][cur.origin[id.player][slot]] = {kind: 'move', move, ...(target ? {target} : {}), mega};
        }
        if (choice) megaPending[id.player][slot] = false;
        break;
      }
      case 'cant': {
        // `cant|POKEMON|REASON|MOVE`, SIM-PROTOCOL.md:298: no event, the slot's action is not observed
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        cur.actions[id.player].push({slot: cur.origin[id.player][id.slot ?? 0], species: info(id).species, kind: 'cant', reason: a[1], choice: false});
        break;
      }
      case '-prepare': {
        // `-prepare|ATTACKER|MOVE|DEFENDER`, SIM-PROTOCOL.md:594: a two-turn move is charging
        const id = parseIdent(a[0]);
        if (!id) break;
        const i = info(id);
        const move = canon('move', a[1] ?? '');
        // A move that fires at once (rain, sun, Power Herb) logs its own `-anim` before the next action. Then nothing is charging, and a charge
        // that `MoveUsed` set, not knowing why the move fired, is cleared.
        let fired = false;
        for (let j = idx + 1; j < lines.length && !fired; j++) {
          const p = lines[j].split('|');
          if (['', 'move', 'switch', 'drag', 'cant', 'upkeep', 'turn'].includes(p[1] ?? '')) break;
          fired = p[1] === '-anim' && p[2] === a[0];
        }
        emit(s => ({type: 'VolatileChanged', side: s(id.player), species: i.species, volatile: 'twoturn', value: fired ? false : move}));
        break;
      }
      case '-crit': {
        // `-crit|POKEMON`: the next move damage on this Pokémon is a critical hit
        const id = parseIdent(a[0]);
        if (id) crits.add(keyOf(id));
        break;
      }
      case '-damage': case '-heal': case '-sethp': {
        // `-damage|POKEMON|HP STATUS`, SIM-PROTOCOL.md:341; `-heal` 349; `-sethp` 353
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const hp = parseHp(a[1]);
        if (!hp) { warn('BadHp', `cannot read HP "${a[1] ?? ''}"`); break; }
        const i = info(id);
        if (hp.fainted) i.fainted = true;
        const from = tags.from;
        if (from === 'move: Revival Blessing') {
          Object.assign(i, newInfo(i.species), {fainted: false});
          emit(s => ({type: 'Revived', side: s(id.player), species: i.species, hpPct: hp.pct}));
          break;
        }
        const crit = kind === '-damage' && !from && crits.delete(keyOf(id));
        emit(s => ({type: 'HpChanged', side: s(id.player), species: i.species, hpPct: hp.pct, ...(from ? {from} : {}), ...(crit ? {crit} : {})}));
        // A `-damage` effect's `[of]` is the holder of the item or ability (Rough Skin, Rocky Helmet), and so is Hospitality's heal of a partner.
        // Any other heal's `[of]` is the attacker (drain), so its owner is the healed mon.
        const of = kind === '-damage' || from === 'ability: Hospitality' ? parseIdent(tags.of) : undefined;
        reveal(of ?? id, from);
        break;
      }
      case 'faint': {
        // `faint|POKEMON`, battle.ts:2616
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const i = info(id);
        const slot = id.slot ?? 0;
        i.fainted = true;
        if (slotMon[id.player][slot] === keyOf(id)) slotMon[id.player][slot] = null;
        emit(s => ({type: 'Fainted', side: s(id.player), species: i.species}));
        break;
      }
      case '-status': {
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        if (!STATUSES.has(a[1] ?? '')) { warn('UnknownStatus', `status "${a[1] ?? ''}"`); break; }
        setStatus(id, a[1]);
        break;
      }
      case '-curestatus': {
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        setStatus(id, null);
        break;
      }
      case '-cureteam': {
        // `-cureteam|POKEMON`, SIM-PROTOCOL.md:365: every mon of that side loses its status
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        warn('CureTeam', `cured the whole side of ${id.player}`);
        for (const [key, i] of infos) {
          if (!key.startsWith(`${id.player}:`) || !i.status) continue;
          const sp = i.species;
          i.status = null;
          emit(s => ({type: 'StatusChanged', side: s(id.player), species: sp, status: null}));
        }
        break;
      }
      case '-boost': case '-unboost': {
        // `-boost|POKEMON|STAT|AMOUNT`, SIM-PROTOCOL.md:370 / 377
        const id = parseIdent(a[0]);
        const st = stat(a[1]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        if (st) boost(id, st, (kind === '-boost' ? 1 : -1) * (Number(a[2]) || 0));
        break;
      }
      case '-setboost': {
        const id = parseIdent(a[0]);
        const st = stat(a[1]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        if (st) setBoost(id, st, Number(a[2]) || 0);
        break;
      }
      case '-clearboost': case '-clearpositiveboost': case '-clearnegativeboost': {
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        for (const st of STATS) {
          const v = info(id).boosts[st];
          if (kind === '-clearboost' || (kind === '-clearpositiveboost' && v > 0) || (kind === '-clearnegativeboost' && v < 0)) setBoost(id, st, 0);
        }
        break;
      }
      case '-clearallboost': {
        for (const key of slotMon.p1.concat(slotMon.p2)) {
          if (!key) continue;
          const [player, nick] = [key.slice(0, 2) as Player, key.slice(3)];
          for (const st of STATS) setBoost({player, nick}, st, 0);
        }
        break;
      }
      case '-invertboost': {
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        for (const st of STATS) setBoost(id, st, -info(id).boosts[st]);
        break;
      }
      case '-copyboost': {
        // `-copyboost|SOURCE|TARGET`, SIM-PROTOCOL.md:415
        const src = parseIdent(a[0]);
        const dst = parseIdent(a[1]);
        if (!src || !dst) { warn('BadIdent', `cannot read ${a[0]} / ${a[1]}`); break; }
        for (const st of STATS) setBoost(dst, st, info(src).boosts[st]);
        break;
      }
      case '-swapboost': {
        // `-swapboost|SOURCE|TARGET|STATS`, SIM-PROTOCOL.md:386
        const src = parseIdent(a[0]);
        const dst = parseIdent(a[1]);
        if (!src || !dst) { warn('BadIdent', `cannot read ${a[0]} / ${a[1]}`); break; }
        const list = (a[2] ?? '').split(',').map(x => x.trim()).filter(Boolean);
        for (const raw2 of list.length ? list : STATS as readonly string[]) {
          const st = stat(raw2);
          if (!st) continue;
          const [x, y] = [info(src).boosts[st], info(dst).boosts[st]];
          setBoost(src, st, y);
          setBoost(dst, st, x);
        }
        break;
      }
      case '-weather': {
        // `-weather|WEATHER`, SIM-PROTOCOL.md:420; `none` ends it, `[upkeep]` is the per-turn line
        if (tags.upkeep !== undefined) break;
        const id = toId(a[0] ?? '');
        if (id === 'none') { emit(() => ({type: 'FieldChanged', kind: 'weather', value: 'none'})); break; }
        const name = WEATHER[id];
        if (!name) { warn('UnmodeledWeather', `weather "${a[0] ?? ''}"`); break; }
        const by = setterOf(tags.of);
        emit(s => ({type: 'FieldChanged', kind: 'weather', value: name, ...(by ? {by: {side: s(by.player), species: by.species}} : {})}));
        break;
      }
      case '-fieldstart': case '-fieldend': {
        // `-fieldstart|CONDITION`, SIM-PROTOCOL.md:427 / 433
        const on = kind === '-fieldstart';
        const eid = toId((a[0] ?? '').replace(/^move: /, ''));
        if (TERRAIN[eid]) {
          const value = on ? TERRAIN[eid] : 'none';
          const by = on ? setterOf(tags.of) : undefined;
          emit(s => ({type: 'FieldChanged', kind: 'terrain', value, ...(by ? {by: {side: s(by.player), species: by.species}} : {})}));
          break;
        }
        const fk = ROOMS[eid];
        if (!fk) { warn('UnmodeledField', `field effect "${a[0] ?? ''}"`); break; }
        emit(() => ({type: 'FieldChanged', kind: fk, value: on}));
        break;
      }
      case '-sidestart': case '-sideend': {
        // `-sidestart|SIDE|CONDITION`, SIM-PROTOCOL.md:442 / 448. Each Spikes application is one line.
        const on = kind === '-sidestart';
        const sid = parseIdent(a[0]);
        const eid = toId((a[1] ?? '').replace(/^move: /, ''));
        const fk = SIDE[eid];
        if (!sid || !fk) { warn('UnmodeledSide', `side effect "${a[1] ?? ''}"`); break; }
        const cap = MAX_LAYERS[fk];
        if (cap) {
          const l = layers[sid.player] as Record<string, number>;
          l[fk] = on ? Math.min(cap, (l[fk] ?? 0) + 1) : 0;
          setFieldSide(sid.player, fk, l[fk]);
        } else setFieldSide(sid.player, fk, on);
        break;
      }
      case '-start': case '-end': {
        // `-start|POKEMON|EFFECT`, SIM-PROTOCOL.md:456 / 462
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        handleVolatile(id, a[1] ?? '', a[2], kind === '-start');
        break;
      }
      case '-item': {
        // `-item|POKEMON|ITEM|tags`, SIM-PROTOCOL.md:483
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const i = info(id);
        const item = canon('item', a[1] ?? '');
        const swapped = /^move: (Trick|Switcheroo)$/.test(tags.from ?? '');
        emit(s => ({type: 'ItemRevealed', side: s(id.player), species: i.species, item, ...(swapped ? {swapped: true} : {})}));
        break;
      }
      case '-enditem': {
        // `-enditem|POKEMON|ITEM|tags`, SIM-PROTOCOL.md:494: eaten, knocked off, popped or used up
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const i = info(id);
        const item = canon('item', a[1] ?? '');
        emit(s => ({type: 'ItemRevealed', side: s(id.player), species: i.species, item, consumed: true}));
        break;
      }
      case '-ability': {
        // `-ability|POKEMON|ABILITY|tags`, SIM-PROTOCOL.md:512. A line with `[from]` is a change of ability (sim/pokemon.ts setAbility): the
        // holder's ability is borrowed from then on. With `[from] ability:` (Trace, Receiver) the holder had the `[from]` ability and the
        // `[of]` mon has ABILITY. A `[from] move:` line (Role Play, Doodle, Entrainment) reveals nothing.
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const of = parseIdent(tags.of);
        if (tags.from) {
          if (tags.from.startsWith('ability: ')) {
            reveal(id, tags.from);
            if (of) reveal(of, `ability: ${a[1] ?? ''}`);
          }
          info(id).borrowed = true;
          break;
        }
        reveal(id, `ability: ${a[1] ?? ''}`);
        break;
      }
      case '-immune': {
        // `-immune|POKEMON|[from] ability: X`: the immune mon owns the ability
        const id = parseIdent(a[0]);
        if (id && tags.from?.startsWith('ability: ')) reveal(id, tags.from);
        break;
      }
      case '-activate': {
        const id = parseIdent(a[0]);
        if (id && a[1]?.startsWith('ability: ')) reveal(id, a[1]);
        // Skill Swap (and Wandering Spirit, which swaps the same way): both abilities change hands. `[of]` is the other Pokémon.
        if (id && /^(move: )?Skill Swap$/.test(a[1] ?? '')) {
          info(id).borrowed = true;
          const of = parseIdent(tags.of);
          if (of) info(of).borrowed = true;
        }
        // `-activate|HOLDER|ability: Mummy|ATTACKER`: the attacker's ability becomes the holder's.
        const taker = /^ability: (Mummy|Lingering Aroma)$/.test(a[1] ?? '') ? parseIdent(a[2]) : undefined;
        if (taker) info(taker).borrowed = true;
        break;
      }
      case '-block': {
        // `-block|POKEMON|EFFECT|[of] HOLDER` (data/abilities.ts flowerveil): the holder is `[of]`
        const id = parseIdent(tags.of) ?? parseIdent(a[0]);
        if (id && a[1]?.startsWith('ability: ')) reveal(id, a[1]);
        break;
      }
      case 'swap': {
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        swapSlots(id.player);
        break;
      }
      case '-mega': {
        // `-mega|POKEMON|SPECIES|MEGASTONE`, SIM-PROTOCOL.md:538. The new forme comes with the `detailschange` line.
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        megaPending[id.player][id.slot ?? 0] = true;
        lastActor = keyOf(id);
        break;
      }
      case 'detailschange': case '-formechange': {
        // `detailschange|POKEMON|DETAILS|HP STATUS`, SIM-PROTOCOL.md:274; `-formechange|POKEMON|SPECIES|HP STATUS`
        const id = parseIdent(a[0]);
        if (!id) { warn('BadIdent', `cannot read ${a[0]}`); break; }
        const i = info(id);
        const forme = canon('species', (a[1] ?? '').split(',')[0].trim());
        const from = i.species;
        i.species = forme;
        // A lasting forme change (Mega Evolution) gives the forme's own ability.
        if (kind === 'detailschange') i.borrowed = false;
        lastActor = keyOf(id);
        emit(s => ({type: 'FormeChanged', side: s(id.player), species: from, forme}));
        break;
      }
      case 'replace': case '-transform': {
        // SIM-PROTOCOL.md:284 (Illusion) and 533 (Transform): the engine cannot model them
        cur.unreliable = true;
        const copier = kind === '-transform' ? parseIdent(a[0]) : undefined;
        if (copier) info(copier).borrowed = true;
        warn('Unmodeled', `${kind} makes turn ${cur.n} unreliable`);
        break;
      }
      case 'turn': {
        // `turn|NUMBER`, battle.ts:1819. A turn that had no `upkeep` line gets its TurnEnded here.
        ensureInit();
        const n = Number(a[0]);
        if (cur.n >= 1 && !cur.afterUpkeep) emit(() => ({type: 'TurnEnded'}));
        closeTurn();
        startTurn(Number.isFinite(n) ? n : cur.n + 1);
        break;
      }
      case 'win': case 'tie': {
        // `win|USER` battle.ts:1561 / `tie` 1565
        ensureInit();
        if (kind === 'win') {
          const w = a[0] ?? '';
          winner = w === players.p1 ? 'p1' : w === players.p2 ? 'p2' : null;
          if (!winner) warn('UnknownWinner', `winner "${w}" is not a player`);
        }
        break;
      }
      default:
        warn('UnknownLine', `unhandled line type "${kind}"`);
    }
  }
  ensureInit();
  if (allySwitch) { warn('AllySwitchUnresolved', 'the log ends after Ally Switch'); flushAllySwitch(true); }
  closeTurn();
  return {id: opts.id ?? '', format, players, winner, sheets, preview, leads, turns, warnings};
}

/** Warning counts by code, for a report. */
export function warningCounts(w: readonly ReplayWarning[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of w) out[x.code] = (out[x.code] ?? 0) + 1;
  return out;
}
