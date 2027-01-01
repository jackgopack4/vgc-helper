/** Saved battles and teams: private files in `tools/cli/battles` and `tools/cli/teams`, which git ignores. */
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {validateEvent, type BattleEvent, type Edit, type Level, type PokemonSet, type TurnProfile} from '../../packages/vgc-core/src';
import type {ReplayRef} from './replay';
import type {Comment} from './report';

export const FILE_VERSION = 1;
/** The options that change results. */
export interface SavedOptions {profile: TurnProfile; level?: Level | 'worst'; view?: 'actual' | 'worst'; hpRounding?: 'floor' | 'unknown'}
/** A change that a line makes: an event to fold, or a `set` edit of the board. */
export type Op = BattleEvent | {type: 'Edit'; edit: Edit};
/** One typed line and what it did. */
export interface Entry {
  text: string;
  events: Op[];
  /** A turn of the replay that was reached. Its events are read from the log on load, and are not saved. */
  replayTurn?: number;
}
export interface BattleFile {
  version: number; options: SavedOptions; team: PokemonSet[] | null; entries: Entry[];
  /** A replay battle: the team is the replay's, and is not saved. */
  replay?: ReplayRef;
  /** Flags and notes. They are not entries, so "undo" keeps them. */
  comments?: Comment[];
}

export const validName = (name: string): boolean => /^[A-Za-z0-9-]{1,64}$/.test(name);
export const NAME_HELP = 'a name is letters, digits and "-" only';

const battlePath = (dir: string, name: string): string => join(dir, 'battles', `${name}.json`);
const teamPath = (dir: string, name: string): string => join(dir, 'teams', `${name}.txt`);

function writeAtomic(path: string, dir: string, text: string): void {
  mkdirSync(dir, {recursive: true});
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

export const hasBattle = (dir: string, name: string): boolean => existsSync(battlePath(dir, name));

export function saveBattle(dir: string, name: string, file: BattleFile): void {
  writeAtomic(battlePath(dir, name), join(dir, 'battles'), `${JSON.stringify(file)}\n`);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const EDITS = new Set(['turn', 'side', 'room', 'weather', 'terrain', 'hp', 'boost', 'status', 'item', 'presence', 'field']);
const isEdit = (e: unknown): boolean => isObject(e) && EDITS.has(e.what as string)
  && (e.what !== 'field' || (Array.isArray(e.me) && Array.isArray(e.opp)));

/** The battle, `undefined` when there is none, or why the file cannot be used. A file that cannot be used is never written over. */
export function loadBattle(dir: string, name: string): {file?: BattleFile; error?: string} {
  const path = battlePath(dir, name);
  if (!existsSync(path)) return {};
  const bad = (why: string) => ({error: `battle "${name}" cannot be used: ${why}. The file is left as it is`});
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return bad('the file is damaged');
  }
  if (!isObject(data) || typeof data.version !== 'number') return bad('the file is damaged');
  if (data.version > FILE_VERSION) return bad(`it was saved by a newer version (${data.version})`);
  const {options, team, entries} = data as Record<string, unknown>;
  if (data.version !== FILE_VERSION || !isObject(options) || !(team === null || Array.isArray(team)) || !Array.isArray(entries)) return bad('the file is damaged');
  const good = (e: unknown): boolean => isObject(e) && typeof e.text === 'string' && Array.isArray(e.events) && e.events.every(x => (isObject(x) && x.type === 'Edit' ? isEdit(x.edit) : validateEvent(x).ok));
  if (!entries.every(good)) return bad('an entry is damaged');
  const replay = (data as Record<string, unknown>).replay;
  if (replay !== undefined && !(isObject(replay) && typeof replay.ref === 'string' && (replay.side === 'p1' || replay.side === 'p2')
    && (replay.sheets === undefined || replay.sheets === 'open' || replay.sheets === 'closed'))) return bad('the file is damaged');
  const comments = (data as Record<string, unknown>).comments;
  const goodComment = (c: unknown): boolean => isObject(c) && (c.kind === 'flag' || c.kind === 'note') && typeof c.text === 'string' && typeof c.turn === 'number'
    && [c.board, c.top].every(l => l === undefined || (Array.isArray(l) && l.every(x => typeof x === 'string')));
  if (comments !== undefined && !(Array.isArray(comments) && comments.every(goodComment))) return bad('a flag or note is damaged');
  return {file: data as unknown as BattleFile};
}

export interface BattleListing {name: string; turn?: number; entries?: number; changed: Date; error?: string}
export function listBattles(dir: string): BattleListing[] {
  const folder = join(dir, 'battles');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(f => f.endsWith('.json')).sort().map(f => {
    const name = f.slice(0, -'.json'.length);
    const changed = statSync(join(folder, f)).mtime;
    const {file, error} = loadBattle(dir, name);
    if (!file) return {name, changed, error: error ?? 'cannot be read'};
    const ends = file.entries.reduce((n, e) => n + e.events.filter(x => x.type === 'TurnEnded').length, 0);
    return {name, changed, turn: ends + 1, entries: file.entries.length};
  });
}

/** A set in the paste form that `parsePaste` reads back. */
function formatSet(s: PokemonSet): string {
  const head = `${s.nickname ? `${s.nickname} (${s.species})` : s.species}${s.gender ? ` (${s.gender})` : ''}${s.item ? ` @ ${s.item}` : ''}`;
  const names = {hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe'} as const;
  const points = (Object.keys(names) as (keyof typeof names)[]).filter(k => s.statPoints[k]).map(k => `${s.statPoints[k]} ${names[k]}`);
  return [
    head,
    ...(s.ability ? [`Ability: ${s.ability}`] : []),
    ...(s.teraType ? [`Tera Type: ${s.teraType}`] : []),
    ...(points.length ? [`EVs: ${points.join(' / ')}`] : []),
    `${s.nature} Nature`,
    ...s.moves.map(m => `- ${m}`),
  ].join('\n');
}
export const formatTeam = (sets: readonly PokemonSet[]): string => `${sets.map(formatSet).join('\n\n')}\n`;

export function readTeam(dir: string, name: string): string | undefined {
  const path = teamPath(dir, name);
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}
/** False when another team is saved under the name: it is not written over. */
export function writeTeam(dir: string, name: string, sets: readonly PokemonSet[]): boolean {
  const text = formatTeam(sets);
  const old = readTeam(dir, name);
  if (old !== undefined && old !== text) return false;
  writeAtomic(teamPath(dir, name), join(dir, 'teams'), text);
  return true;
}
