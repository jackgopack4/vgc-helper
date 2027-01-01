/**
 * The words of `what if`: my two actions in plain form, for example "Whimsicott Tailwind, Kingambit Sucker Punch Garchomp".
 * Pure; it never throws.
 */
import {toId} from '../format';
import {findMon} from '../state/reducer';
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

const names = (st: BattleState, i: number): string[] => [st.sides.me.team[i].species, st.sides.me.team[i].form ?? st.sides.me.team[i].species];

function activeSlot(st: BattleState, text: string): Slot | undefined {
  const t = text.replace(/^(?:my|me)\s+/, '');
  const actives = st.sides.me.actives;
  const pool = actives.flatMap(i => (i === null ? [] : names(st, i)));
  const r = resolveName('species', t, pool);
  if (!r.ok) return undefined;
  const idx = findMon(st, 'me', r.name);
  const slot = actives.indexOf(idx);
  return slot === 0 || slot === 1 ? slot : undefined;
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
  if (t === 'all') return {kind: 'spreadAll'};
  const mine = /^(?:my|me)\s+/.test(t);
  const bare = t.replace(/^(?:my|me|opp|opposing|their|foe|enemy)\s+/, '');
  if (!mine) {
    const actives = st.sides.opp.actives;
    const pool = actives.flatMap(i => (i === null ? [] : [st.sides.opp.team[i].species, st.sides.opp.team[i].form ?? st.sides.opp.team[i].species]));
    const r = resolveName('species', bare, pool);
    const slot = r.ok ? actives.indexOf(findMon(st, 'opp', r.name)) : -1;
    if (slot === 0 || slot === 1) return {kind: 'foe', slot};
  }
  const partner = activeSlot(st, bare);
  if (partner !== undefined) return partner === user ? {kind: 'self'} : {kind: 'ally'};
  return `"${t}" is not a Pokémon on the field`;
}

interface One {slot?: Slot; obs: ObservedMine}

function benchIndex(st: BattleState, text: string): number | string {
  const t = text.replace(/^(?:my|me)\s+/, '').trim();
  const r = resolveName('species', t, st.sides.me.team.flatMap((_, i) => names(st, i)));
  const idx = r.ok ? findMon(st, 'me', r.name) : -1;
  return idx < 0 ? `"${t}" is not on your team` : idx;
}

function oneAction(st: BattleState, text: string): One | string {
  const sw = /^switch\s+(?:in\s+)?(.+?)\s+(?:in\s+)?for\s+(.+)$/.exec(text) ?? /^switch\s+(?:to\s+|in\s+)?(.+?)()$/.exec(text);
  const own = /^(.+?)\s+(?:switch(?:es)?)\s+(?:to\s+|for\s+)?(.+)$/.exec(text);
  if (sw || own) {
    const to = benchIndex(st, sw ? sw[1] : own![2]);
    if (typeof to === 'string') return to;
    const out = sw ? sw[2] : own![1];
    if (!out) return {obs: {kind: 'switch', to}};
    const slot = activeSlot(st, out);
    return slot === undefined ? `"${out}" is not your Pokémon on the field` : {slot, obs: {kind: 'switch', to}};
  }
  // Also the printed form, "Gengar: Sludge Bomb (Mega) → Pelipper".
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
      const move = setMove(mon.set?.moves ?? [], rest.slice(0, j).join(' '));
      if (!move) continue;
      const targetText = rest.slice(j).join(' ').replace(/^(?:on|at|->|→)\s+/, '');
      let target: TargetRef | undefined;
      if (targetText) {
        const t = targetOf(st, slot, targetText);
        if (typeof t === 'string') return t;
        target = t;
      }
      return {slot, obs: {kind: 'move', move, ...(target ? {target} : {}), ...(mega ? {mega: true} : {})}};
    }
    unknown = `${mon.species} has no move "${rest.join(' ')}" (it has ${mon.set?.moves.join(', ')})`;
  }
  return unknown ?? `could not read "${text}": name one of your Pokémon on the field first`;
}

export function parsePlay(state: BattleState, text: string): PlayResult {
  const parts = text.toLowerCase().split(/\s*(?:,|\+|\||\band\b)\s*/).map(p => p.trim()).filter(Boolean);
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
