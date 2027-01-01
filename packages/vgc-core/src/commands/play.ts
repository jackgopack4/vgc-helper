/**
 * The words of `what if`: my two actions in plain form, for example "Whimsicott Tailwind, Kingambit Sucker Punch Garchomp".
 * Pure; it never throws.
 */
import {toId} from '../format';
import {findMon} from '../state/reducer';
import type {SideId} from '../types';
import type {BattleState, Slot} from '../state/types';
import type {ObservedMine} from '../turn/actions';
import type {TargetRef} from '../turn/types';
import {editDistance, resolveName} from './names';

export interface Play {
  /** By slot. An absent slot matches any action. */
  real: [ObservedMine | undefined, ObservedMine | undefined];
  /** A single switch that does not say who leaves: it may be either slot. */
  anySlot?: true;
}
export type PlayResult = {ok: true; play: Play} | {ok: false; code: string; message: string};

const no = (message: string, code = 'BadPlay'): PlayResult => ({ok: false, code, message});
const HELP = 'say "what if Whimsicott Tailwind, Kingambit Sucker Punch Garchomp" (or "... Kingambit switch to Sneasler")';

const names = (st: BattleState, side: SideId, i: number): string[] => [st.sides[side].team[i].species, st.sides[side].team[i].form ?? st.sides[side].team[i].species];
/** As the output writes a name: without the Mega suffix, so Floette-Mega prints as "Floette". */
const printed = (name: string): string => name.replace(/-Mega(-[XYZ])?$/, '');

/**
 * The Pokémon among `pool` (team indices of `side`) that `text` names, or -1. A printed name is taken as it stands when only one
 * Pokémon of the pool prints so: "Floette" is no form of Floette-Eternal, and alone it names another species.
 */
function monIn(st: BattleState, side: SideId, pool: readonly number[], text: string): number {
  const id = toId(text);
  const own = pool.filter(i => names(st, side, i).some(n => toId(n) === id || toId(printed(n)) === id));
  if (own.length === 1) return own[0];
  const r = resolveName('species', text, pool.flatMap(i => names(st, side, i)));
  return r.ok ? findMon(st, side, r.name) : -1;
}

const onField = (st: BattleState, side: SideId): number[] => st.sides[side].actives.filter((i): i is number => i !== null);
const slotIn = (st: BattleState, side: SideId, idx: number): Slot | undefined => {
  const slot = st.sides[side].actives.indexOf(idx);
  return slot === 0 || slot === 1 ? slot : undefined;
};

function activeSlot(st: BattleState, text: string): Slot | undefined {
  return slotIn(st, 'me', monIn(st, 'me', onField(st, 'me'), text.replace(/^(?:my|me)\s+/, '')));
}

/** The move of the set that `text` names. */
function setMove(moves: readonly string[], text: string): string | undefined {
  const id = toId(text);
  if (!id) return undefined;
  const exact = moves.find(m => toId(m) === id);
  if (exact) return exact;
  const pre = moves.filter(m => toId(m).startsWith(id));
  if (id.length >= 3 && pre.length === 1) return pre[0];
  const near = moves.filter(m => editDistance(id, toId(m)) <= (id.length > 5 ? 2 : 1));
  return near.length === 1 ? near[0] : undefined;
}

function targetOf(st: BattleState, user: Slot, text: string): TargetRef | string {
  const t = text.trim();
  if (t === 'ally' || t === 'partner') return {kind: 'ally'};
  if (t === 'self') return {kind: 'self'};
  if (t === 'foes' || t === 'both' || t === 'both foes') return {kind: 'spreadFoes'};
  if (t === 'all' || t === 'all adjacent') return {kind: 'spreadAll'};
  const mine = /^(?:my|me)\s+/.test(t);
  const bare = t.replace(/^(?:my|me|opp|opposing|their|foe|enemy)\s+/, '');
  if (!mine) {
    const slot = slotIn(st, 'opp', monIn(st, 'opp', onField(st, 'opp'), bare));
    if (slot !== undefined) return {kind: 'foe', slot};
  }
  const partner = activeSlot(st, bare);
  if (partner !== undefined) return partner === user ? {kind: 'self'} : {kind: 'ally'};
  return `"${t}" is not a Pokémon on the field`;
}

interface One {slot?: Slot; obs: ObservedMine}

function benchIndex(st: BattleState, text: string): number | string {
  const t = text.replace(/^(?:my|me)\s+/, '').trim();
  const idx = monIn(st, 'me', st.sides.me.team.map((_, i) => i), t);
  return idx < 0 ? `"${t}" is not on your team` : idx;
}

const ARROW = /\s*(?:→|->)\s*/;

/**
 * What follows a move: its target, and for a pivot the Pokémon that comes in. The output writes "Volt Switch → Target, then Incoming
 * comes in". After an arrow, a name that is only on my bench is also the one that comes in.
 */
function afterMove(st: BattleState, slot: Slot, text: string): {target?: TargetRef; then?: number} | string {
  const out: {target?: TargetRef; then?: number} = {};
  const [aimed, incoming] = text.split(/\s*then>/);
  if (incoming !== undefined) {
    const bench = benchIndex(st, incoming);
    if (typeof bench === 'string') return bench;
    out.then = bench;
  }
  const parts = aimed.split(ARROW).filter(Boolean);
  for (const [n, part] of parts.entries()) {
    const t = n < parts.length - 1 ? undefined : targetOf(st, slot, part);
    if (t !== undefined && typeof t !== 'string') { out.target = t; continue; }
    const bench = benchIndex(st, part);
    if (typeof bench === 'number' && !onField(st, 'me').includes(bench)) out.then = bench;
    else return typeof t === 'string' ? t : `"${part}" cannot come in`;
  }
  return out;
}

/**
 * One action by a move of the user's own set. With `exact` only the full name of a move counts. A part in the printed form
 * ("Gengar: Sludge Bomb") says whether it Mega Evolves, so without "(Mega)" it does not.
 */
function moveAction(st: BattleState, text: string, exact: boolean): One | string | undefined {
  // Also the printed form, "Gengar: Sludge Bomb (Mega) → Pelipper".
  const asPrinted = text.includes(':');
  let words = text.replace(/:/g, ' ').split(/\s+/).filter(Boolean);
  // "mega" may stand anywhere, except as the first word of a move such as Mega Kick.
  const isMega = (w: string, i: number): boolean => (w === 'mega' || w === '(mega)') && !/^(?:kick|punch|drain|horn)$/.test(words[i + 1] ?? '');
  const mega = words.some(isMega);
  words = words.filter((w, i) => !isMega(w, i));
  words = words.filter((w, i) => !(i > 0 && (w === 'used' || w === 'uses')));
  let unknown: string | undefined;
  for (let i = 1; i < words.length; i++) {
    const slot = activeSlot(st, words.slice(0, i).join(' '));
    if (slot === undefined) continue;
    const mon = st.sides.me.team[st.sides.me.actives[slot]!];
    const rest = words.slice(i);
    for (let j = rest.length; j > 0; j--) {
      const said = rest.slice(0, j).join(' ');
      const move = setMove(mon.set?.moves ?? [], said);
      if (!move || (exact && toId(move) !== toId(said))) continue;
      const after = afterMove(st, slot, rest.slice(j).join(' ').replace(/^(?:on|at|->|→)\s+/, ''));
      if (typeof after === 'string') return after;
      const evolves = mega ? {mega: true} : asPrinted ? {mega: false} : {};
      return {slot, obs: {kind: 'move', move, ...after, ...evolves}};
    }
    unknown = `${mon.species} has no move "${rest.join(' ')}" (it has ${mon.set?.moves.join(', ')})`;
  }
  return exact ? undefined : unknown;
}

function oneAction(st: BattleState, text: string): One | string {
  const sw = /^switch\s+(?:in\s+)?(.+?)\s+(?:in\s+)?for\s+(.+)$/.exec(text) ?? /^switch\s+(?:to\s+|in\s+)?(.+?)()$/.exec(text);
  const own = /^(.+?)\s+(?:switch(?:es)?)\s+(?:to\s+|for\s+)?(.+)$/.exec(text);
  if (sw || own) {
    // A move of the Pokémon's own set wins: "Regieleki Volt Switch opp Rillaboom" is no switch.
    const move = moveAction(st, text, true);
    if (move !== undefined) return move;
    const to = benchIndex(st, sw ? sw[1] : own![2]);
    if (typeof to === 'string') return to;
    const out = sw ? sw[2] : own![1];
    if (!out) return {obs: {kind: 'switch', to}};
    const slot = activeSlot(st, out.replace(/:$/, ''));
    return slot === undefined ? `"${out}" is not your Pokémon on the field` : {slot, obs: {kind: 'switch', to}};
  }
  return moveAction(st, text, false) ?? `could not read "${text}": name one of your Pokémon on the field first`;
}

export function parsePlay(state: BattleState, text: string): PlayResult {
  // A printed recommendation also carries knockout chances, its value, and "Pass" for a slot with nothing to do.
  // "then Heatran comes in" after a pivot holds a comma, so it is read before the line is split.
  const said = text.toLowerCase().replace(/\(ko [^)]*\)/g, '').replace(/\s+ev\s+[+-]?\d+(?:\.\d+)?\s*$/, '')
    .replace(/,?\s+then\s+([^,|+]+?)\s+comes\s+in\b/g, ' then>$1');
  const parts = said.split(/\s*(?:,|\+|\||\band\b)\s*/).map(p => p.trim()).filter(p => p && !/(?:^|:\s*)pass$/.test(p));
  if (!parts.length || parts.length > 2) return no(HELP);
  const done: One[] = [];
  for (const p of parts) {
    const one = oneAction(state, p);
    if (typeof one === 'string') return no(one);
    done.push(one);
  }
  const real: Play['real'] = [undefined, undefined];
  let anySlot = false;
  for (const o of [...done].sort((a, b) => (a.slot === undefined ? 1 : 0) - (b.slot === undefined ? 1 : 0))) {
    const slot = o.slot ?? (real[0] ? 1 : 0);
    if (real[slot]) return no('that names one of your Pokémon twice');
    if (o.slot === undefined && done.length === 1) anySlot = true;
    real[slot] = o.obs;
  }
  return {ok: true, play: {real, ...(anySlot ? {anySlot: true as const} : {})}};
}
