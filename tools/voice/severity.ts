/**
 * How much a silent error in a phrase matters: the turn of the saved replay that the phrase came from is played once as it was
 * and once with the misheard name or number, and the engine advises on both.
 */
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {advise, applyAll, initBattle, type BattleEvent, type BattleState, type Recommendation, type SearchResult, type SideId} from '../../packages/vgc-core/src';
import {parseReplay, type ParsedReplay} from '../replay/parse';
import {OPTS, startEvents} from '../cli/replay-common';
import type {Prompt} from '../../lens/Assets/Scripts/Test/reading-list';
import {toId} from './match';

export interface Wrong {kind: 'actor' | 'move' | 'target' | 'number' | 'item' | 'ability'; truth: string; heard: string; heardTheir?: boolean}
export type Severity =
  | {ran: false; why: string}
  | {ran: true; changed: boolean; truthChoice: string; heardChoice: string; /** Value lost by following the misheard advice, measured on the true turn. */ cost?: number};

const plain = (s: string): string => toId(s.replace(/-Mega(-[XYZ])?$/, ''));
/** Moves that set a field state by themselves. A misheard one takes the state with it, or brings a false one. */
const FIELD_MOVES: Record<string, string> = {tailwind: 'tailwind', trickroom: 'trickroom', reflect: 'reflect', lightscreen: 'lightscreen', auroraveil: 'auroraveil'};

/** The events of the turn with one misheard slot, or undefined when the turn has no event for the phrase. */
export function mishear(events: readonly BattleEvent[], prompt: Prompt, wrong: Wrong, mine: readonly string[]): BattleEvent[] | undefined {
  const slot = (kind: string) => prompt.slots.find(s => s.kind === kind);
  const sideOf = (name: string, their?: boolean): SideId => (!their && mine.some(m => plain(m) === plain(name)) ? 'me' : 'opp');
  const actor = slot('actor');
  if (!actor) return undefined;
  const side = sideOf(actor.value, actor.their);
  const move = slot('move')?.value;
  const target = slot('target');
  const out: BattleEvent[] = events.map(e => ({...e}));
  const is = (e: BattleEvent, species: string, s: SideId) => 'species' in e && typeof e.species === 'string' && plain(e.species) === plain(species) && 'side' in e && e.side === s;
  const word = slot('word')?.value;
  const type = move ? 'MoveUsed' : word === 'down' ? 'Fainted' : word === 'in for' ? 'SwitchedIn'
    : word === 'item' ? 'ItemRevealed' : word === 'ability' ? 'AbilityRevealed' : slot('number') ? 'HpChanged' : undefined;
  if (!type) return undefined;
  const matches = out.flatMap((e, i) => (e.type === type && is(e, actor.value, side) && (!move || (e.type === 'MoveUsed' && toId(e.move) === toId(move))) ? [i] : []));
  // A lone number is the HP left at the end of the turn.
  const at = type === 'HpChanged' ? matches[matches.length - 1] : matches[0];
  if (at === undefined) return undefined;
  /** The HP change that the phrase's number stands for. */
  const hpAt = (): number | undefined => {
    if (!move) return at;
    if (!target) return undefined;
    const i = out.findIndex((e, j) => j > at && e.type === 'HpChanged' && is(e, target.value, sideOf(target.value, target.their)));
    return i < 0 ? undefined : i;
  };
  const e = out[at] as BattleEvent & Record<string, unknown>;
  if (wrong.kind === 'actor') {
    e.species = wrong.heard;
    e.side = sideOf(wrong.heard, wrong.heardTheir);
  } else if (wrong.kind === 'move' && e.type === 'MoveUsed') {
    e.move = wrong.heard;
    const was = FIELD_MOVES[toId(wrong.truth)], now = FIELD_MOVES[toId(wrong.heard)];
    if (was) {
      const i = out.findIndex((x, j) => j > at && x.type === 'FieldChanged' && x.kind === was);
      if (i >= 0) out.splice(i, 1);
    }
    if (now) out.splice(at + 1, 0, {type: 'FieldChanged', kind: now as 'tailwind', value: true, side: e.side, source: 'voice', confidence: 1});
  } else if (wrong.kind === 'target' && type === 'SwitchedIn') {
    e.replaces = wrong.heard;
  } else if (wrong.kind === 'target') {
    const hp = hpAt();
    if (e.type === 'MoveUsed') e.target = wrong.heard;
    if (hp !== undefined) Object.assign(out[hp], {species: wrong.heard, side: sideOf(wrong.heard, wrong.heardTheir)});
  } else if (wrong.kind === 'number') {
    const hp = hpAt();
    if (hp === undefined) return undefined;
    Object.assign(out[hp], {hpPct: Math.max(0, Math.min(100, Number(wrong.heard)))});
  } else if (wrong.kind === 'item') {
    e.item = wrong.heard;
  } else if (wrong.kind === 'ability') {
    e.ability = wrong.heard;
  }
  return out;
}

const describe = (r: Recommendation | undefined): string =>
  r ? r.parts.map(p => `${p.species} ${p.label}${p.target ? ` on ${p.target}` : ''}`).join(' + ') : '(none)';

const replays = new Map<string, ParsedReplay | undefined>();
const truths = new Map<string, {state: BattleState; result: SearchResult}>();

function loadReplay(dir: string, id: string): ParsedReplay | undefined {
  const key = join(dir, id);
  if (!replays.has(key)) {
    const file = existsSync(dir) ? readdirSync(dir).sort().find(f => f.endsWith(`-${id}.log`)) : undefined;
    replays.set(key, file ? parseReplay(readFileSync(join(dir, file), 'utf8'), {id}) : undefined);
  }
  return replays.get(key);
}

export function severity(prompt: Prompt, wrong: Wrong, replayDir: string): Severity {
  const m = /^ph-(\d+)-t(\d+)-/.exec(prompt.id);
  if (!m) return {ran: false, why: 'not a phrase from a replay'};
  const r = loadReplay(replayDir, m[1]);
  const turn = r?.turns.find(t => t.n === Number(m[2]));
  if (!r?.sheets || !turn) return {ran: false, why: 'replay not found'};
  const sets = r.sheets.p1.sets;
  const before = [...startEvents(r, 'p1'), ...r.turns.filter(t => t.n > 0 && t.n < turn.n).flatMap(t => t.events.p1View)];
  const run = (turnEvents: readonly BattleEvent[]) => {
    const folded = applyAll(initBattle({me: sets}), [...before, ...turnEvents]);
    return folded.error ? {error: folded.error.message} : {state: folded.state, result: advise(folded.state, OPTS)};
  };
  const changed = mishear(turn.events.p1View, prompt, wrong, sets.map(s => s.species));
  if (!changed) return {ran: false, why: 'the turn has no event for this phrase'};
  const key = `${replayDir}/${m[1]}/${m[2]}`;
  let truth = truths.get(key);
  if (!truth) {
    const t = run(turn.events.p1View);
    if (!t.state) return {ran: false, why: `the true turn does not apply: ${t.error}`};
    truths.set(key, (truth = t));
  }
  const heard = run(changed);
  if (!heard.state) return {ran: false, why: `the engine rejects the misheard turn, so the user would see it: ${heard.error}`};
  const best = truth.result.top[0], other = heard.result.top[0];
  const same = best?.key === other?.key && describe(best) === describe(other);
  const value = truth.result.ranked.find(x => x.key === other?.key)?.ev;
  return {
    ran: true, changed: !same, truthChoice: describe(best), heardChoice: describe(other),
    ...(same ? {cost: 0} : value !== undefined && best ? {cost: best.ev - value} : {}),
  };
}
