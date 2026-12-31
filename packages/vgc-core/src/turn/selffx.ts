/**
 * Setup, recovery, screens and Coaching (M7c C5). The tables come from `data/sim-mechanics.json` (`boosts` on a move with
 * `target: self`, `heal`, `sideCondition`) and the Showdown base `data/moves.ts` at the pinned ref (the Champions mod only
 * changes PP and legality of these moves, `data/mods/champions/moves.ts`). A test compares each table with the data.
 * Line numbers are for `data/moves.ts` at the ref in `data/legal-mD.json`.
 */
import {makePokemon} from '../calc/build';
import {candidatesOf} from '../infer/query';
import {oppAttacker} from '../infer/calcmon';
import {toMyCalcMon} from '../state/select';
import type {BattleState} from '../state/types';
import type {SideId} from '../types';
import type {StageDelta} from './types';

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

/**
 * Stat stages a self-target status move gives its user. Accuracy and evasion stages are left out (the resolver has no
 * stage for them). Left out on purpose: Autotomize (weight), Clangorous Soul, Fillet Away and Belly Drum (they cost HP),
 * Geomancy (charge turn), Minimize and Double Team (evasion only).
 */
export const SELF_BOOSTS: Readonly<Record<string, StageDelta>> = {
  acidarmor: {def: 2}, agility: {spe: 2}, amnesia: {spd: 2}, bulkup: {atk: 1, def: 1}, calmmind: {spa: 1, spd: 1},
  charge: {spd: 1}, coil: {atk: 1, def: 1}, cosmicpower: {def: 1, spd: 1}, cottonguard: {def: 3}, 
  dragondance: {atk: 1, spe: 1}, 
  growth: {atk: 1, spa: 1}, irondefense: {def: 2}, nastyplot: {spa: 2},
  noretreat: {atk: 1, def: 1, spa: 1, spd: 1, spe: 1}, quiverdance: {spa: 1, spd: 1, spe: 1}, rockpolish: {spe: 2},
  shellsmash: {atk: 2, spa: 2, spe: 2, def: -1, spd: -1}, shelter: {def: 2}, shiftgear: {atk: 1, spe: 2},
  swordsdance: {atk: 2}, tidyup: {atk: 1, spe: 1} /* moves.ts:19657, in `onHit`; not in the data's `boosts` */, 
};
/**
 * Setup moves that cost the user HP (M7c C11). Belly Drum `data/moves.ts:1216`: `onHit` fails at half HP or less or at +6 Attack, then pays half
 * the max HP and boosts Attack by 12 (so to +6). Clangorous Soul :2501: `onTry` fails at 33% or less, `onHit` pays 33% of the max HP, every stat
 * +1 (Champions makes its accuracy `true`, `data/mods/champions/moves.ts:121`).
 */
export const HP_COST_SETUP: Readonly<Record<string, {cost: number; boosts?: StageDelta; toMaxAtk?: boolean}>> = {
  bellydrum: {cost: 0.5, toMaxAtk: true},
  clangoroussoul: {cost: 0.33, boosts: {atk: 1, def: 1, spa: 1, spd: 1, spe: 1}},
};
/** What an HP-cost setup move does now: its HP cost and the stage change before Contrary, or nothing when it fails. `flip` is 1, or -1 under Contrary. */
export function hpCostSetup(id: string, hpPct: number, atkStage: number, flip = 1): {cost: number; boosts: StageDelta} | undefined {
  const s = HP_COST_SETUP[id];
  if (!s || hpPct <= s.cost * 100 || (s.toMaxAtk && flip > 0 && atkStage >= 6)) return undefined;
  if (s.toMaxAtk) return {cost: s.cost, boosts: {atk: flip > 0 ? 6 - atkStage : -6 - atkStage}};
  return {cost: s.cost, boosts: Object.fromEntries(Object.entries(s.boosts ?? {}).map(([k, v]) => [k, v * flip])) as StageDelta};
}
/**
 * Rest (`data/moves.ts:14962`): `onTry` fails when asleep, at full HP, and with Insomnia or Vital Spirit; `onHit` sets sleep with `time = 3`
 * and heals to full. Electric Terrain (grounded) and Misty Terrain (grounded) stop the sleep, so the move fails there too.
 */
export const REST_BLOCKERS: ReadonlySet<string> = new Set(['Insomnia', 'Vital Spirit']);

/** Coaching: the partner gets these (`boosts` with `target: adjacentAlly`, moves.ts:2593). */
export const COACHING: StageDelta = {atk: 1, def: 1};

/** Share of max HP a fixed heal gives (`heal: [1, 2]` in the data). Roost's loss of the Flying type is in `resolve.ts` (`roostMixed`, M7c C12e). */
export const HEAL_SHARE: Readonly<Record<string, number>> = {
  recover: 1 / 2, roost: 1 / 2, slackoff: 1 / 2, milkdrink: 1 / 2, 
};
/** Life Dew heals the user and its partner by this share (moves.ts:10293, `heal: [1, 4]`, `target: allies`). */
export const LIFE_DEW = 1 / 4;
/** Moonlight, Synthesis and Morning Sun: 2/3 in sun, 1/4 in rain, sand or snow, else 1/2 (moves.ts:12252, 12288, 18732). */
export const WEATHER_HEAL = set('moonlight', 'synthesis', 'morningsun');
export function weatherHeal(weather: string | null | undefined): number {
  const w = weather ?? '';
  if (/sun|desolate/i.test(w)) return 0.667;
  if (/rain|primordial|sand|hail|snow/i.test(w)) return 0.25;
  return 0.5;
}
/** Wish heals half of the user's max HP at the end of the next turn (moves.ts:20922, `effectState.hp = source.maxhp / 2`). */
export const WISH_SHARE = 1 / 2;

/** Screen moves and the side flag each sets. Aurora Veil only works in snow (moves.ts:840 `onTry`). Duration 5 turns. */
export const SCREEN_MOVES: Readonly<Record<string, 'reflect' | 'lightScreen' | 'auroraVeil'>> = {
  reflect: 'reflect', lightscreen: 'lightScreen', auroraveil: 'auroraVeil',
};
/** The screens that cut a move of this category, in doubles by 2732/4096 (moves.ts:14869). */
export const SCREENS_VS: Readonly<Record<'Physical' | 'Special', readonly ('reflect' | 'lightScreen' | 'auroraVeil')[]>> = {
  Physical: ['reflect', 'auroraVeil'], Special: ['lightScreen', 'auroraVeil'],
};
export const isSnow = (weather: string | null | undefined): boolean => /snow|hail/i.test(weather ?? '');

/** Stat drops a status move puts on its target, besides the ones in `secondary.ts` (Strength Sap: moves.ts:18193). */
export const STATUS_DROPS: Readonly<Record<string, StageDelta>> = {partingshot: {atk: -1, spa: -1}, strengthsap: {atk: -1}, memento: {atk: -2, spa: -2}};

const stageMult = (stat: number, b: number): number => Math.floor(b >= 0 ? stat * (2 + b) / 2 : stat * 2 / (2 - b));
/** The mon's mean raw Attack and max HP over its inferred sets (my mon: its set). */
function atkAndHp(state: BattleState, side: SideId, idx: number): {atk: number; hp: number} {
  const m = state.sides[side].team[idx];
  if (side === 'me') {
    const p = makePokemon(toMyCalcMon(m));
    return {atk: p.rawStats.atk, hp: p.maxHP()};
  }
  const cands = candidatesOf(state, idx);
  const tot = cands.reduce((t, c) => t + c.w, 0);
  if (!cands.length || tot <= 0) return {atk: 0, hp: 0};
  let atk = 0, hp = 0;
  for (const c of cands) {
    const p = makePokemon(oppAttacker(state, idx, c));
    atk += c.w / tot * p.rawStats.atk;
    hp += c.w / tot * p.maxHP();
  }
  return {atk, hp};
}
/**
 * Strength Sap heals the user by the target's Attack stat (its stage applied, items and abilities not: `getStat('atk', false,
 * true)`, moves.ts:18192) and fails at -6 (moves.ts:18191). Returns the heal as a share of the user's max HP, in percent points.
 */
export function sapHealPct(state: BattleState, user: {side: SideId; idx: number}, target: {side: SideId; idx: number}): number {
  const t = state.sides[target.side].team[target.idx];
  const b = t.boosts?.atk ?? 0;
  if (b <= -6) return 0;
  const tAtk = atkAndHp(state, target.side, target.idx).atk;
  const uHp = atkAndHp(state, user.side, user.idx).hp;
  return uHp > 0 ? stageMult(tAtk, b) / uHp * 100 : 0;
}

/** Spiky Shield: a contact attacker that it blocks loses 1/8 of its max HP (`data/moves.ts:17539`, `onTryHit` at 17577: `damage(source.baseMaxhp / 8)` on contact; the Champions mod changes only PP). */
export const SPIKY_SHIELD_SHARE = 1 / 8;
/** Trick and Switcheroo swap items (`data/moves.ts:19872` Trick, `18651` Switcheroo; both fail on Sticky Hold and on a Mega Stone). */
export const TRICK_MOVES: ReadonlySet<string> = new Set(['trick', 'switcheroo']);
/** Perish Song (`data/moves.ts:13238`): every Pokémon without Soundproof gets a three-turn count. */
export const PERISH_SONG = 'perishsong';

/**
 * Moves whose user faints (M7c C7): Explosion :4972, Self-Destruct, Misty Explosion (all `selfdestruct: 'always'`), Memento :11630 and
 * Final Gambit :5307 (`selfdestruct`-like `onHit`), Healing Wish :8354 (`selfdestruct: 'ifHit'`, fails with no bench).
 */
export const SACRIFICE: ReadonlySet<string> = new Set(['explosion', 'selfdestruct', 'mistyexplosion', 'memento', 'finalgambit', 'healingwish']);
/** Counter :2990 (Physical x2), Mirror Coat :11993 (Special x2), Metal Burst :11665 and Comeuppance :2684 (any category x1.5). */
export const COUNTER_MOVES: Readonly<Record<string, {cat: 'Physical' | 'Special' | null; k: number}>> = {
  counter: {cat: 'Physical', k: 2}, mirrorcoat: {cat: 'Special', k: 2}, metalburst: {cat: null, k: 1.5}, comeuppance: {cat: null, k: 1.5},
};

/**
 * Ability changing moves (M7c C7). `set`: the target gets this ability ('' is suppressed). `give: 'user'` copies the user's ability onto the
 * target (Entrainment); `give: 'target'` copies the target's ability onto the user (Role Play). Doodle copies the target's ability onto the user
 * (the partner too in the game; only the user here). Showdown base `data/moves.ts`: Gastro Acid :6432, Worry Seed :21063, Simple Beam :16486,
 * Entrainment :4865, Role Play :15328, Doodle :3819.
 */
export const ABILITY_CHANGERS: Readonly<Record<string, {set?: string; give?: 'user' | 'target'}>> = {
  gastroacid: {set: ''}, worryseed: {set: 'Insomnia'}, simplebeam: {set: 'Simple'}, entrainment: {give: 'user'}, roleplay: {give: 'target'}, doodle: {give: 'target'},
};
