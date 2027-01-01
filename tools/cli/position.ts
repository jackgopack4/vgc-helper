/**
 * Apply a `set` edit to a state. Pure. An edit is not evidence: it goes outside `observe`, keeps the opponent inference and the level
 * posterior as they are, and drops the turn that is pending.
 */
import {findMon, knownAbility, type BattleState, type Edit, type MonState, type SideId} from '../../packages/vgc-core/src';
import {FIELD_SETTERS} from '../../packages/vgc-core/src/turn/movedata';

export type EditResult = {ok: true; state: BattleState; notes: string[]} | {ok: false; error: string};

const MAX_BROUGHT = 4;
const SIDES: readonly SideId[] = ['me', 'opp'];
const noBoosts = (): MonState['boosts'] => ({atk: 0, def: 0, spa: 0, spd: 0, spe: 0});
/** What leaving the field clears. The sleep and freeze counters stay with the status. */
const benched = (m: MonState): MonState => {
  const {sleepTurns, freezeTurns} = m.volatiles ?? {};
  const kept = {...(sleepTurns === undefined ? {} : {sleepTurns}), ...(freezeTurns === undefined ? {} : {freezeTurns})};
  return {
    ...m, active: false, slot: undefined, boosts: noBoosts(), protectStreak: 0, allySwitchStreak: undefined, usedProtectThisTurn: false,
    protectFailed: undefined, turnsActive: 0, enteredMidTurn: undefined, lastMove: undefined, lastTarget: undefined,
    volatiles: Object.keys(kept).length ? kept : undefined,
  };
};
const justIn = (m: MonState): MonState => ({...m, turnsActive: 0, enteredMidTurn: undefined, lastMove: undefined, lastTarget: undefined});

export function applyEdit(state: BattleState, edit: Edit): EditResult {
  const no = (error: string): EditResult => ({ok: false, error});
  const done = (next: BattleState, notes: string[] = []): EditResult => {
    const levels = next.levels ? {posterior: next.levels.posterior, history: next.levels.history} : undefined;
    return {ok: true, state: {...next, ...(levels ? {levels} : {}), prev: state}, notes};
  };
  const field = (patch: Partial<BattleState['field']>): BattleState => ({...state, field: {...state.field, ...patch}});
  const timer = (turns: number) => (turns > 0 ? {turnsLeft: turns} : undefined);

  switch (edit.what) {
    case 'turn': return done({...state, turn: edit.turn});
    case 'room': return done(field({[edit.room]: timer(edit.turns)}));
    case 'weather': return done(field({weather: edit.name && edit.turns > 0 ? {name: edit.name, turnsLeft: edit.turns} : undefined}));
    case 'terrain': return done(field({terrain: edit.name && edit.turns > 0 ? {name: edit.name, turnsLeft: edit.turns} : undefined}));
    case 'side': {
      const side = {...state.field.sides[edit.side]};
      if (edit.turns > 0) side[edit.condition] = {turnsLeft: edit.turns}; else delete side[edit.condition];
      return done(field({sides: {...state.field.sides, [edit.side]: side}}));
    }
    case 'field': return setField(state, edit, done);
  }

  const idx = findMon(state, edit.side, edit.species);
  if (idx < 0) return no(`${edit.species} is not on that team`);
  const s = state.sides[edit.side];
  const mon = s.team[idx];
  if (mon.fainted && edit.what !== 'hp') return no(`${mon.species} has fainted: give it HP first`);
  let next: MonState;
  let actives = s.actives;
  switch (edit.what) {
    case 'hp': {
      if (!(edit.hpPct >= 0 && edit.hpPct <= 100)) return no('HP is a percentage from 0 to 100');
      if (edit.hpPct === 0) {
        next = {...benched(mon), fainted: true, hpPct: 0, status: null, volatiles: undefined};
        actives = actives.map(a => (a === idx ? null : a)) as [number | null, number | null];
      } else next = {...mon, hpPct: edit.hpPct, fainted: false};
      break;
    }
    case 'boost':
      if (!mon.active) return no(`${mon.species} is not on the field: only a Pokémon there has stat changes`);
      next = {...mon, boosts: {...mon.boosts, [edit.stat]: edit.stage}};
      break;
    case 'status': {
      const v = {...mon.volatiles};
      delete v.sleepTurns; delete v.freezeTurns; delete v.toxicTurns;
      if (edit.status === 'slp') v.sleepTurns = 0;
      if (edit.status === 'frz') v.freezeTurns = 0;
      if (edit.status === 'tox') v.toxicTurns = 0;
      next = {...mon, status: edit.status, volatiles: Object.keys(v).length ? v : undefined};
      break;
    }
    case 'item':
      next = edit.item === null
        ? {...mon, held: edit.side === 'me' ? null : mon.held, revealed: {...mon.revealed, itemConsumed: true}}
        : {...mon, held: edit.side === 'me' ? edit.item : mon.held, revealed: {...mon.revealed, item: edit.item, itemConsumed: false}};
      break;
    case 'presence':
      if (!mon.active) return no(`${mon.species} is not on the field`);
      next = edit.fresh ? justIn(mon) : {...mon, turnsActive: Math.max(1, mon.turnsActive), enteredMidTurn: undefined};
      break;
  }
  const brought = mon.brought || edit.what === 'hp';
  if (brought && !mon.brought && s.team.filter(m => m.brought).length >= MAX_BROUGHT) return no(`${MAX_BROUGHT} are already brought: ${mon.species} would be a fifth`);
  const team = s.team.map((m, i) => (i === idx ? {...next, brought} : m));
  return done({...state, sides: {...state.sides, [edit.side]: {team, actives}}});
}

function setField(state: BattleState, edit: Extract<Edit, {what: 'field'}>, done: (next: BattleState, notes?: string[]) => EditResult): EditResult {
  let sides = state.sides;
  const notes: string[] = [];
  const placed: MonState[] = [];
  for (const side of SIDES) {
    const s = sides[side];
    const ids = edit[side].map(n => findMon(state, side, n));
    if (ids.some(i => i < 0)) return {ok: false, error: `${edit[side].join(', ')}: not all on that team`};
    const down = ids.find(i => s.team[i].fainted);
    if (down !== undefined) return {ok: false, error: `${s.team[down].species} has fainted and cannot be on the field`};
    const brought = s.team.filter((m, i) => m.brought || ids.includes(i)).length;
    if (brought > MAX_BROUGHT) return {ok: false, error: `that would bring ${brought} for ${side === 'me' ? 'you' : 'the opponent'}: at most ${MAX_BROUGHT}`};
    const actives: [number | null, number | null] = [ids[0] ?? null, ids[1] ?? null];
    const team = s.team.map((m, i) => {
      const slot = actives.indexOf(i) as -1 | 0 | 1;
      if (slot < 0) return m.active ? benched(m) : m;
      // One that stays on the field keeps its state; a new one counts as just in.
      const base = m.active ? m : justIn(m);
      const on = {...base, brought: true, active: true, slot: slot as 0 | 1};
      if (!m.active) placed.push(on);
      return on;
    });
    sides = {...sides, [side]: {team, actives}};
  }
  const next = {...state, sides, lastAction: undefined};
  for (const m of placed) {
    const side: SideId = sides.me.team.includes(m) ? 'me' : 'opp';
    const ability = knownAbility(side, m);
    const setter = ability ? FIELD_SETTERS[ability] : undefined;
    if (setter) notes.push(`reminder: ${m.species} has ${ability}: if it is up, say "set ${setter.weather ? `weather ${setter.weather.toLowerCase()}` : `terrain ${setter.terrain!.toLowerCase()}`} <turns>"`);
    if (ability === 'Intimidate') notes.push(`reminder: ${m.species} has Intimidate: if it worked, set the foes' attack, "set <mon> atk -1" (Defiant: +1; Competitive: -1 and spa +2)`);
  }
  if (placed.length) notes.push('newly placed Pokémon count as just in: say "set <mon> settled" for one that has been out');
  return done(next, notes);
}
