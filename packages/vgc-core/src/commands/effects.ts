/**
 * What follows from a typed event. `events` holds only the effects that are certain when the move works; everything that can be
 * blocked, missed or changed by an ability or item is a reminder that names the command to type. Pure; it never throws.
 */
import type {BattleEvent, FieldKind, MoveUsed, SwitchedIn} from '../events';
import {canonicalName, lookupSpecies} from '../dex';
import {toId} from '../format';
import {findMon} from '../state/reducer';
import {heldItem, isMegaForme} from '../state/select';
import type {BattleState, BoostId, MonState} from '../state/types';
import {usageSources} from '../data/usage';
import {FIELD_MOVE_EFFECT, STATUS_VALUE, TARGET_DROP, targetClass} from '../turn/movedata';
import {HP_COST_SETUP, SCREEN_MOVES, SELF_BOOSTS, STATUS_DROPS, isSnow} from '../turn/selffx';
import {HAZARD_ON_HIT, HAZARD_SETTERS, MAX_SPIKES, MAX_TOXIC_SPIKES, SPIN_CLEARS, type HazardKind} from '../turn/hazards';
import {SECONDARY, type Secondary} from '../turn/secondary';
import {SELF_STAGE} from '../turn/residual';
import type {SideId} from '../types';

export interface Implied {
  /** Events to apply after the typed one. */
  events: BattleEvent[];
  /** Things the user must check on screen, each with the command to type. At most one line. */
  reminders: string[];
  /** Why an effect that the move usually has was not added. */
  notes: string[];
}

const base = {source: 'cli' as const, confidence: 1};
const other = (s: SideId): SideId => (s === 'me' ? 'opp' : 'me');
const sideWord = (s: SideId): string => (s === 'me' ? 'me' : 'opp');
/** The name that a command needs, with its side. */
const cmd = (side: SideId, species: string): string => `${side === 'me' ? 'my' : 'opp'} ${species}`;

export const STATUS_WORDS: Readonly<Record<string, string>> = {brn: 'burned', par: 'paralyzed', psn: 'poisoned', tox: 'badly poisoned', slp: 'asleep', frz: 'frozen'};
const KIND_STATUS: Readonly<Record<string, string>> = {burn: 'burned', paralysis: 'paralyzed', sleep: 'asleep', poison: 'badly poisoned'};
/** Status moves that `STATUS_VALUE` does not list. */
const OTHER_STATUS: Readonly<Record<string, string>> = {
  poisonpowder: 'poisoned', poisongas: 'poisoned', confuseray: 'confused', supersonic: 'confused', sweetkiss: 'confused', swagger: 'confused', flatter: 'confused',
};
const HAZARD_NAME: Readonly<Record<HazardKind, {kind: FieldKind; word: string; max: number}>> = {
  stealthRock: {kind: 'stealthrock', word: 'stealth rock', max: 1},
  spikes: {kind: 'spikes', word: 'spikes', max: MAX_SPIKES},
  toxicSpikes: {kind: 'toxicspikes', word: 'toxic spikes', max: MAX_TOXIC_SPIKES},
  stickyWeb: {kind: 'stickyweb', word: 'sticky web', max: 1},
};
const SCREEN_WORD = {reflect: 'reflect', lightScreen: 'light screen', auroraVeil: 'aurora veil'} as const;

/** The ability that is certain now: a Mega forme has one; else my set, or what the opponent showed or listed. */
export function knownAbility(side: SideId, m: MonState): string | undefined {
  const forme = m.form ?? m.species;
  if (isMegaForme(forme)) return (lookupSpecies(forme) as {abilities?: Record<string, string>} | undefined)?.abilities?.['0'];
  const a = m.revealed.ability ?? (side === 'me' ? m.set?.ability : m.sheet?.ability);
  return a ? canonicalName('ability', a) ?? a : undefined;
}
/** An opponent with no known ability may have `ability`, by the usage data. */
function mayHave(side: SideId, m: MonState, ability: string): boolean {
  if (side !== 'opp' || knownAbility(side, m)) return false;
  return usageSources(m.species).some(s => s.entry.abilities.some(([a]) => a === ability || canonicalName('ability', a) === ability));
}

const activeMons = (s: BattleState, side: SideId): MonState[] =>
  s.sides[side].actives.flatMap(i => (i === null ? [] : [s.sides[side].team[i]]));

const dropLine = (side: SideId, mon: MonState, boosts: Readonly<Partial<Record<string, number>>>, flip = 1): string[] =>
  (['atk', 'def', 'spa', 'spd', 'spe'] as const).flatMap(k => (boosts[k] ? [`${cmd(side, mon.species)} ${k} ${boosts[k]! * flip > 0 ? '+' : ''}${boosts[k]! * flip}`] : []));

const say = (lines: string[]): string => `"${lines.join('; ')}"`;

/** Is the side condition up? */
const sideUp = (s: BattleState, side: SideId, key: 'tailwind' | 'reflect' | 'lightScreen' | 'auroraVeil'): boolean => !!s.field.sides[side][key];

function entryReminders(state: BattleState, ev: SwitchedIn): Implied {
  const out: Implied = {events: [], reminders: [], notes: []};
  const idx = findMon(state, ev.side, ev.species);
  if (idx < 0) return out;
  const mon = state.sides[ev.side].team[idx];
  const known = knownAbility(ev.side, mon);
  const sure = known === 'Intimidate';
  if (!sure && !mayHave(ev.side, mon, 'Intimidate')) return out;
  const foes = activeMons(state, other(ev.side));
  const lines = foes.length ? foes.map(f => `${cmd(other(ev.side), f.species)} atk -1`) : [`${sideWord(other(ev.side)) === 'me' ? 'my' : 'opp'} <mon> atk -1`];
  out.reminders.push(`${mon.species} ${sure ? 'has' : 'may have'} Intimidate: if it worked, say ${say(lines)}`);
  return out;
}

/** The reminder for a move. `foes` are the mons it can hit. */
function moveReminder(state: BattleState, ev: MoveUsed, id: string, user: MonState): string | undefined {
  const foe = other(ev.side);
  const targetSide = ev.targetAlly ? ev.side : foe;
  const tIdx = ev.target ? findMon(state, targetSide, ev.target) : -1;
  const named = tIdx >= 0 ? state.sides[targetSide].team[tIdx] : undefined;
  const foes = activeMons(state, foe);
  const spread = targetClass(ev.move) === 'spreadFoes' || targetClass(ev.move) === 'spreadAll';
  const targets: [SideId, MonState][] = named ? [[targetSide, named]] : spread || foes.length === 1 ? foes.map(f => [foe, f]) : [];
  const who = (fallback = 'opp <mon>'): string => (targets.length ? cmd(targets[0][0], targets[0][1].species) : ev.side === 'me' ? fallback : 'my <mon>');
  const lastMove = targets[0]?.[1].lastMove ?? '<move>';
  const each = (f: (side: SideId, m: MonState) => string[]): string[] =>
    (targets.length ? targets.flatMap(([s, m]) => f(s, m)) : f(foe, {species: '<mon>'} as MonState));
  const move = ev.move;

  if (id === 'encore') return `${move}: if it took hold, say "${who()} encored ${lastMove}"`;
  if (id === 'disable') return `${move}: if it took hold, say "${who()} disabled ${lastMove}"`;
  if (id === 'taunt') return `${move}: if it took hold, say "${who()} taunted"`;
  if (id === 'yawn') return `${move}: if it took hold, say "${who()} yawned"`;
  if (id === 'leechseed') return `${move}: if it hit, say "${who()} seeded"`;
  const status = STATUS_VALUE[id] && KIND_STATUS[STATUS_VALUE[id].kind];
  const word = OTHER_STATUS[id] ?? (id === 'toxic' ? 'badly poisoned' : status);
  if (word && !SECONDARY[id]) return `${move}: if it hit, say "${who()} ${word}"`;
  const drops = TARGET_DROP[id] ?? STATUS_DROPS[id];
  if (drops) return `${move}: if it worked, say ${say(each((s, m) => dropLine(s, m, drops)))}`;

  if (id === 'substitute') return `${move}: if it worked, say "${cmd(ev.side, user.species)} substitute" and its new HP`;
  if (id === 'perishsong') return `${move}: say "<mon> perish 3" for each Pokémon it reached`;
  if (id === 'trick' || id === 'switcheroo') return `${move}: if the items swapped, say "<mon> item <name>" for both`;
  const setup = HP_COST_SETUP[id];
  if (setup) {
    const up = setup.toMaxAtk ? [`${cmd(ev.side, user.species)} atk +${6 - user.boosts.atk}`] : dropLine(ev.side, user, setup.boosts ?? {});
    return `${move}: if it worked, say ${say([`${cmd(ev.side, user.species)} hp <n>`, ...up])}`;
  }
  if (id === 'haze' || id === 'clearsmog') {
    const resets = (['me', 'opp'] as const).flatMap(s => activeMons(state, s).flatMap(m =>
      (Object.entries(m.boosts) as [BoostId, number][]).flatMap(([k, v]) => (v ? [`${cmd(s, m.species)} ${k} ${v > 0 ? '' : '+'}${-v}`] : []))));
    return resets.length ? `${move} resets stat changes: say ${say(resets)}` : undefined;
  }
  if (id === 'knockoff' && named) {
    const item = targetSide === 'me' ? heldItem(named) : named.revealed.item ?? named.sheet?.item;
    return named.revealed.itemConsumed ? undefined : `${move}: if it removed the item, say "${cmd(targetSide, named.species)} item ${item ?? '<name>'} used"`;
  }

  // Moves that remove what is on the field.
  const screens = (s: SideId): string[] => (Object.keys(SCREEN_WORD) as (keyof typeof SCREEN_WORD)[]).flatMap(k => (state.field.sides[s][k] ? [`${SCREEN_WORD[k]} ${sideWord(s)} off`] : []));
  const hazards = (s: SideId): string[] => (Object.keys(HAZARD_NAME) as HazardKind[]).flatMap(k => (state.field.sides[s].hazards?.[k] ? [`${HAZARD_NAME[k].word} ${sideWord(s)} off`] : []));
  if (id === 'defog') {
    const off = [...screens(foe), ...hazards('me'), ...hazards('opp'), ...(state.field.terrain ? ['terrain none'] : [])];
    return off.length ? `${move}: if it worked, say ${say(off)}` : undefined;
  }
  if (id === 'tidyup') {
    const off = [...hazards('me'), ...hazards('opp')];
    return off.length ? `${move} clears hazards: say ${say(off)}` : undefined;
  }
  if (id === 'courtchange') {
    const move2 = (s: SideId): string[] => [
      ...screens(s).map(l => l.replace(/ off$/, '')), ...(sideUp(state, s, 'tailwind') ? [`tailwind ${sideWord(s)}`] : []), ...hazards(s).map(l => l.replace(/ off$/, '')),
    ].map(l => l.replace(` ${sideWord(s)}`, ''));
    const lines = (['me', 'opp'] as const).flatMap(s => move2(s).flatMap(w => [`${w} ${sideWord(s)} off`, `${w} ${sideWord(other(s))}`]));
    return lines.length ? `${move} swaps the sides: say ${say(lines)}` : undefined;
  }
  if (SPIN_CLEARS.has(id)) {
    const lines = [...(id === 'rapidspin' ? dropLine(ev.side, user, {spe: 1}) : []), ...hazards(ev.side)];
    if (id === 'mortalspin') lines.push(...each((s, m) => [`${cmd(s, m.species)} poisoned`]));
    return `${move}: if it hit, say ${say(lines)}`;
  }

  // Damaging moves: drops on the user, then secondary effects on the target.
  const self = SELF_STAGE[id];
  if (self) {
    const ability = knownAbility(ev.side, user);
    const flip = ability === 'Contrary' ? -1 : ability === 'Simple' ? 2 : 1;
    return `${move}: if it hit, say ${say(dropLine(ev.side, user, self, flip))}`;
  }
  const parts = (SECONDARY[id] ?? []).flatMap((x: Secondary) => {
    const lines = each((s, m) => [
      ...(x.status ? [`${cmd(s, m.species)} ${STATUS_WORDS[x.status] ?? x.status}`] : []),
      ...(x.confusion ? [`${cmd(s, m.species)} confused`] : []),
      ...(x.boosts ? dropLine(s, m, x.boosts) : []),
    ]);
    return lines.length ? [{c: x.c, lines}] : [];
  });
  if (parts.length) {
    const sure = parts.every(p => p.c >= 100);
    return `${move}: ${sure ? 'if it hit' : 'if the extra effect happened'}, say ${say(parts.flatMap(p => p.lines))}`;
  }
  const hazard = HAZARD_ON_HIT.has(id) ? HAZARD_SETTERS[id] : undefined;
  if (hazard) {
    const h = HAZARD_NAME[hazard];
    const layers = hazard === 'spikes' ? ` ${Math.min(h.max, (state.field.sides[foe].hazards?.spikes ?? 0) + 1)}` : '';
    return `${move}: if it hit, say "${h.word} ${sideWord(foe)}${layers}"`;
  }
  return undefined;
}

function moveEffects(state: BattleState, ev: MoveUsed): Implied {
  const out: Implied = {events: [], reminders: [], notes: []};
  const idx = findMon(state, ev.side, ev.species);
  if (ev.failed || idx < 0) return out;
  const user = state.sides[ev.side].team[idx];
  const id = toId(ev.move);
  const foe = other(ev.side);
  const by = {side: ev.side, species: user.species};
  const field = (kind: FieldKind, value: string | boolean | number, side?: SideId): void => {
    out.events.push({...base, type: 'FieldChanged', kind, value, ...(side ? {side} : {}), by});
  };
  const remind = (text: string | undefined): void => { if (text) out.reminders.push(text); };
  const f = state.field;

  if (id === 'tailwind') {
    if (sideUp(state, ev.side, 'tailwind')) out.notes.push(`Tailwind is already up on ${ev.side === 'me' ? 'your' : 'the opponent'} side: ${ev.move} fails`);
    else field('tailwind', true, ev.side);
    return out;
  }
  const screen = SCREEN_MOVES[id];
  if (screen) {
    const kind = id as FieldKind;
    if (sideUp(state, ev.side, screen)) out.notes.push(`${ev.move} is already up: it fails`);
    else if (screen === 'auroraVeil' && !isSnow(f.weather?.name)) out.notes.push('Aurora Veil fails without snow');
    else field(kind, true, ev.side);
    return out;
  }
  // A room that is used while it is up ends it; the reducer reads `true` as that toggle.
  if (id === 'trickroom' || id === 'magicroom' || id === 'wonderroom') { field(id as FieldKind, true); return out; }
  if (id === 'gravity') {
    if (f.gravity) out.notes.push('Gravity is already up: it fails');
    else field('gravity', true);
    return out;
  }
  const fx = FIELD_MOVE_EFFECT[id];
  if (fx && id !== 'defog') {
    if (fx.weather) {
      if (f.weather?.name === fx.weather) out.notes.push(`${fx.weather} is already up: ${ev.move} fails`);
      else if (/heavy rain|harsh sunshine|strong winds/i.test(f.weather?.name ?? '')) out.notes.push(`${ev.move} fails under ${f.weather!.name}`);
      else field('weather', fx.weather.toLowerCase(), ev.side);
    } else if (fx.terrain) {
      if (f.terrain?.name === fx.terrain) out.notes.push(`${fx.terrain} Terrain is already up: ${ev.move} fails`);
      else field('terrain', fx.terrain.toLowerCase(), ev.side);
    }
    return out;
  }
  const hazard = HAZARD_SETTERS[id];
  if (hazard && !HAZARD_ON_HIT.has(id)) {
    const h = HAZARD_NAME[hazard];
    const cur = f.sides[foe].hazards?.[hazard];
    const layers = typeof cur === 'number' ? cur : cur ? 1 : 0;
    const bouncer = activeMons(state, foe).find(m => knownAbility(foe, m) === 'Magic Bounce');
    if (bouncer) remind(`${bouncer.species} has Magic Bounce: if ${ev.move} came back, say "${h.word} ${sideWord(ev.side)}", else "${h.word} ${sideWord(foe)}"`);
    else if (layers >= h.max) out.notes.push(`${ev.move} is already at its limit on that side: it fails`);
    else field(h.kind, h.max > 1 ? layers + 1 : true, foe);
    return out;
  }
  let boosts = SELF_BOOSTS[id];
  if (boosts) {
    const ability = knownAbility(ev.side, user);
    if (id === 'growth' && /sun/i.test(f.weather?.name ?? '')) boosts = {atk: 2, spa: 2};
    if (ability === 'Contrary' || ability === 'Simple') {
      const flip = ability === 'Contrary' ? -1 : 2;
      remind(`${user.species} has ${ability}: if ${ev.move} worked, say ${say(dropLine(ev.side, user, boosts, flip))}`);
    } else {
      for (const [stat, delta] of Object.entries(boosts) as [BoostId, number][]) {
        const limit = delta > 0 ? user.boosts[stat] >= 6 : user.boosts[stat] <= -6;
        if (limit) out.notes.push(`${user.species} ${stat} is already at ${user.boosts[stat]}`);
        else out.events.push({...base, type: 'StatChanged', side: ev.side, species: user.species, stat, delta});
      }
    }
    if (id === 'tidyup') remind(moveReminder(state, ev, id, user));
    return out;
  }
  remind(moveReminder(state, ev, id, user));
  return out;
}

/** The effects of `event` on `state`, the state just before it. */
export function impliedEvents(state: BattleState, event: BattleEvent): Implied {
  if (event.type === 'MoveUsed') return moveEffects(state, event);
  if (event.type === 'SwitchedIn') return entryReminders(state, event);
  return {events: [], reminders: [], notes: []};
}
