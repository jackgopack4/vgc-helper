import {lookupMove} from '../dex';
import {ACCURACY_PCT} from './accuracy.gen';
export {STALL_MOVES, GUARD_MOVES} from '../state/reducer';

/**
 * Hand tables for the turn engine. Gen 0 move data has `target` only on spread moves and no `accuracy`,
 * so target classes and the other move facts come from here. Accuracy comes from the generated `accuracy.gen.ts`. Keys are ids (`toId` form).
 * Showdown-derived; not checked against Champions. Every key must resolve in gen 0 or be listed in
 * MISSING_IN_GEN0 (a test checks both).
 */

/** Names absent from gen 0 (checked 2026-12-29). Rules that need only these are not written. */
export const MISSING_IN_GEN0 = {
  moves: ['spore', 'spotlight', 'silktrap', 'obstruct', 'burningbulwark', 'lovelykiss'] as string[],
  abilities: ['dazzling', 'propellertail'] as string[],
  items: ['covertcloak', 'safetygoggles', 'powerherb'] as string[],
};

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

export const SELF_MOVES = set(
  'protect', 'detect', 'spikyshield', 'banefulbunker', 'kingsshield', 'endure', 'followme', 'ragepowder',
  'swordsdance', 'nastyplot', 'calmmind', 'bulkup', 'dragondance', 'substitute', 'bellydrum', 'quiverdance',
  'shellsmash', 'irondefense', 'agility', 'rockpolish', 'recover', 'roost', 'slackoff', 
  'moonlight', 'synthesis', 'morningsun', 'coil', 'growth', 'cosmicpower', 'amnesia',
  'acidarmor', 'wish', 'rest', 'destinybond', 'focusenergy', 'imprison', 'clangoroussoul',
  'ingrain', 'aquaring', 'charge', 'tidyup', 'allyswitch',
  // M7c C5: self-boost and heal moves (`selffx.ts`); the rest of its tables name moves that are not in gen 0.
  'cottonguard', 'noretreat', 'shelter', 'shiftgear', 'milkdrink', 'lifedew',
);
export const SIDE_MOVES = set('tailwind', 'wideguard', 'quickguard', 'reflect', 'lightscreen', 'auroraveil', 'safeguard');
export const FIELD_MOVES = set(
  'trickroom', 'raindance', 'sunnyday', 'sandstorm', 'snowscape', 'electricterrain', 'grassyterrain', 'mistyterrain',
  'psychicterrain', 'gravity', 'haze', 'magicroom', 'wonderroom',
);
/**
 * What a move does to the weather or terrain when it goes off (M7c C11), by the names the calc field uses; `terrain: null` clears it.
 * Showdown `data/moves.ts` at the pinned ref: Sunny Day :18432 `weather`, Rain Dance :14693, Sandstorm :15712, Snowscape :17186, Electric
 * Terrain :4512, Grassy :7688, Misty :12170, Psychic :14109 `terrain`; Defog :3477 `this.field.clearTerrain()`. A move that sets the field
 * that is already up fails (`sim/field.ts:46` for weather, `:136` for terrain).
 */
export const FIELD_MOVE_EFFECT: Readonly<Record<string, {weather?: string; terrain?: string | null}>> = {
  sunnyday: {weather: 'Sun'}, raindance: {weather: 'Rain'}, sandstorm: {weather: 'Sand'}, snowscape: {weather: 'Snow'},
  electricterrain: {terrain: 'Electric'}, grassyterrain: {terrain: 'Grassy'}, mistyterrain: {terrain: 'Misty'}, psychicterrain: {terrain: 'Psychic'},
  defog: {terrain: null},
};
export const ALLY_ONLY = set('helpinghand', 'aromaticmist', 'coaching');
/** Pollen Puff and Heal Pulse can go to a partner. Beat Up is left out: it only ever hits foes here. */
export const ALLY_OPTIONAL = set('pollenpuff', 'healpulse', 'skillswap', 'decorate', 'instruct');

/** Moves that pull single-target moves aimed at the user's partner. */
export const REDIRECT = set('followme', 'ragepowder');
/** What a guard blocks. */
export const GUARDS: Readonly<Record<string, 'spread' | 'priority'>> = {wideguard: 'spread', quickguard: 'priority'};
/** Moves that bring their speed effect: the kind feeds the value function. */
export type SpeedKind = 'tailwind' | 'trickRoom' | 'speedDrop' | 'paralysis';
export const SPEED_CONTROL: Readonly<Record<string, SpeedKind>> = {
  tailwind: 'tailwind', trickroom: 'trickRoom', icywind: 'speedDrop', electroweb: 'speedDrop',
  thunderwave: 'paralysis', glare: 'paralysis', stunspore: 'paralysis', nuzzle: 'paralysis',
};
/**
 * Semi-invulnerable two-turn moves (M7c C10): from the end of the charge turn until it strikes, the user cannot be hit by a move that is not
 * on its list, whatever the accuracy (`hitStepInvulnerabilityEvent`, `sim/battle-actions.ts:687`). Lists from `data/moves.ts`: Fly 5925, Bounce
 * 1731, Dig 3616, Dive 3785, Phantom Force 13335 (no exception). No Guard on either mon lets every move through (`data/abilities.ts:2970`).
 */
const SKY_HITTERS = ['gust', 'twister', 'skyuppercut', 'thunder', 'hurricane', 'smackdown', 'thousandarrows'] as const;
export const SEMI_INVULNERABLE: Readonly<Record<string, readonly string[]>> = {
  fly: SKY_HITTERS, bounce: SKY_HITTERS, dig: ['earthquake', 'magnitude'], dive: ['surf', 'whirlpool'], phantomforce: [],
};
/** Charge and semi-invulnerable moves deal nothing on the first turn. */
export const CHARGE_MOVES: Readonly<Record<string, 'always' | 'unlessSun' | 'unlessRain'>> = {
  solarbeam: 'unlessSun', solarblade: 'unlessSun', meteorbeam: 'always', electroshot: 'unlessRain',
  skyattack: 'always', 
  fly: 'always', dig: 'always', dive: 'always', bounce: 'always', phantomforce: 'always', 
};

export type StatusKind = 'burn' | 'paralysis' | 'sleep' | 'encore' | 'taunt' | 'poison' | 'leechseed';
/** HP% points of value when the move works on a target with no status. */
export const STATUS_VALUE: Readonly<Record<string, {kind: StatusKind; value: number}>> = {
  willowisp: {kind: 'burn', value: 15},
  thunderwave: {kind: 'paralysis', value: 10}, nuzzle: {kind: 'paralysis', value: 10}, glare: {kind: 'paralysis', value: 10}, stunspore: {kind: 'paralysis', value: 10},
  sleeppowder: {kind: 'sleep', value: 25}, hypnosis: {kind: 'sleep', value: 25}, sing: {kind: 'sleep', value: 25}, 
  spore: {kind: 'sleep', value: 25}, lovelykiss: {kind: 'sleep', value: 25},
  yawn: {kind: 'sleep', value: 18},
  encore: {kind: 'encore', value: 8}, taunt: {kind: 'taunt', value: 5},
  // Toxic and Leech Seed take their weight from `value.cure.tox` and `value.leechSeed`, so `value` here is not read (M7c C10).
  toxic: {kind: 'poison', value: 0}, leechseed: {kind: 'leechseed', value: 0},
};

/**
 * Status moves that drop a stat of the target. Source: `boosts` in Showdown `data/moves.ts`: Charm 2342 (atk -2), Fake Tears 5116
 * (spd -2), Scary Face 15804 (spe -2), Cotton Spore (spe -2, both foes, powder). Toxic (19740, status tox) and Leech Seed (10209, `onTryImmunity` no Grass) sit in `STATUS_VALUE`.
 * Clear Body, Contrary, Defiant and the rest answer through `dropStages`; Magic Bounce sends the drop back (M7c C10).
 */
export const TARGET_DROP: Readonly<Record<string, Readonly<{atk?: number; def?: number; spa?: number; spd?: number; spe?: number}>>> = {
  charm: {atk: -2}, faketears: {spd: -2}, scaryface: {spe: -2}, cottonspore: {spe: -2},
};

/** What an ability sets on entry or on Mega Evolution. Values are the names the calc field uses. */
export const FIELD_SETTERS: Readonly<Record<string, {weather?: string; terrain?: string}>> = {
  Drought: {weather: 'Sun'}, Drizzle: {weather: 'Rain'}, 'Sand Stream': {weather: 'Sand'}, 'Snow Warning': {weather: 'Snow'},
  'Grassy Surge': {terrain: 'Grassy'}, 'Psychic Surge': {terrain: 'Psychic'}, 'Electric Surge': {terrain: 'Electric'},
};
/** Hospitality heals the holder's ally by this share of its max HP when the holder switches in (Showdown abilities.ts). */
export const HOSPITALITY = set('Hospitality');
export const HOSPITALITY_HEAL = 25;
/** Shadow Tag traps adjacent foes unless they are Ghost types, hold Shed Shell or have Shadow Tag themselves. */
export const SHADOW_TAG = set('Shadow Tag');
/** Intimidate lowers the Attack of each adjacent foe when its holder enters (switch-in or Mega Evolution). */
export const INTIMIDATE = set('Intimidate');
/**
 * Net stage change on the victim from one Intimidate (Showdown abilities.ts). An ability that is not listed takes -1
 * Attack. Mirror Armor sends the drop back to the holder, so its owner is untouched.
 */
export const INTIMIDATE_RESPONSE: Readonly<Record<string, {atk: number; spa?: number}>> = {
  'Clear Body': {atk: 0}, 'White Smoke': {atk: 0}, 'Hyper Cutter': {atk: 0}, 'Inner Focus': {atk: 0}, Oblivious: {atk: 0},
  'Own Tempo': {atk: 0}, Scrappy: {atk: 0}, 'Mirror Armor': {atk: 0},
  'Guard Dog': {atk: 1}, Contrary: {atk: 1}, Defiant: {atk: 1}, Competitive: {atk: -1, spa: 2},
};

/** The holder's own moves act as if the sun were up (Showdown Pokemon#effectiveWeather). */
export const MEGA_SOL = set('Mega Sol');

/** Abilities, by name. */
export const FLINCH_IMMUNE = set('Inner Focus', 'Shield Dust');
export const PRIORITY_BLOCKERS = set('Armor Tail', 'Queenly Majesty');
export const REDIRECT_IMMUNE = set('Stalwart');
export const POWDER_IMMUNE = set('Overcoat');
/** Powder moves (the `powder` flag in `sim-mechanics.json`; the calc's move flags have none). Grass types and Overcoat are immune (`sim/battle-actions.ts:735`). Tested against the data. Powder and Spore are not in gen 0 (no legal learner). */
export const POWDER_MOVES = set('cottonspore', 'magicpowder', 'poisonpowder', 'ragepowder', 'sleeppowder', 'stunspore');
/**
 * Contact moves from these abilities go through Protect, Wide Guard and Quick Guard, at 1/4 damage. In Champions
 * Unseen Fist works like Piercing Drill. Source: smogon/pokemon-showdown at the ref in data/legal-mD.json:
 * data/mods/champions/abilities.ts (unseenfist), data/abilities.ts (piercingdrill), sim/battle.ts
 * (checkMoveBypassesProtect), sim/battle-actions.ts (bypassProtect: damage x 0.25).
 */
export const BYPASS_PROTECT = set('Unseen Fist', 'Piercing Drill');
export const PIERCE_DAMAGE = 0.25;
/** Prankster status moves fail against Dark-type foes. */
export const PRANKSTER = set('Prankster');
/** Status moves aimed at the holder fail. */
export const GOOD_AS_GOLD = set('Good as Gold');
/** Moves of the holder, and moves aimed at it, never miss. */
export const NO_GUARD = set('No Guard');
/** Single-target moves of this type are drawn to the holder (Showdown abilities.ts onAnyRedirectTarget). */
export const DRAW_ABILITY: Readonly<Record<string, ReadonlySet<string>>> = {Electric: set('Lightning Rod'), Water: set('Storm Drain')};
/** Moves that ignore a redirector. */
export const IGNORE_REDIRECT_MOVES = set('snipeshot');

export type TargetClass = 'foe' | 'spreadFoes' | 'spreadAll' | 'self' | 'side' | 'field' | 'ally' | 'allyOptional';

/**
 * The class of a move's target. An unknown move is a single-foe move. `psychic`: the user is grounded on Psychic Terrain, where
 * Expanding Force hits both foes (`data/moves.ts:4949` `onModifyMove`; the calc applies the 1.5x power).
 */
export function targetClass(move: string, psychic = false): TargetClass {
  const m = lookupMove(move) as {id?: string; target?: string} | undefined;
  if (psychic && m?.id === 'expandingforce') return 'spreadFoes';
  if (m?.target === 'allAdjacentFoes') return 'spreadFoes';
  if (m?.target === 'allAdjacent') return 'spreadAll';
  const id = m?.id ?? move.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (SELF_MOVES.has(id)) return 'self';
  if (SIDE_MOVES.has(id)) return 'side';
  if (FIELD_MOVES.has(id)) return 'field';
  if (ALLY_ONLY.has(id)) return 'ally';
  if (ALLY_OPTIONAL.has(id)) return 'allyOptional';
  return 'foe';
}

export const moveId = (move: string): string => (lookupMove(move) as {id?: string} | undefined)?.id ?? move.toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * Moves whose accuracy depends on the weather (Showdown `onModifyMove`; the test checks each has that hook in the data).
 * `rain` and `sun` give the accuracy in percent points, `true` meaning the move cannot miss. Utility Umbrella and Air Lock
 * would change the weather the move sees; Utility Umbrella is not in Champions. Bleakwind, Sandsear and Wildbolt Storm have the
 * same rain rule but are not in gen 0.
 */
export const WEATHER_ACCURACY: Readonly<Record<string, {rain?: number | true; sun?: number | true; snow?: number | true}>> = {
  thunder: {rain: true, sun: 50}, hurricane: {rain: true, sun: 50}, blizzard: {snow: true},
};
const weatherKind = (w?: string): 'rain' | 'sun' | 'snow' | undefined =>
  /rain|primordial/i.test(w ?? '') ? 'rain' : /sun|desolate/i.test(w ?? '') ? 'sun' : /snow|hail/i.test(w ?? '') ? 'snow' : undefined;

/**
 * P(the move's own accuracy check passes) as a fraction, from the generated table (`accuracy.gen.ts`, Champions first).
 * `accuracy: true` moves and unlisted moves return 1. Compound Eyes, Wide Lens, No Guard and evasion are applied by the
 * resolver, not here.
 */
export function accuracyOf(move: string, field?: {weather?: string}): number {
  const id = moveId(move);
  const kind = weatherKind(field?.weather);
  const w = kind ? WEATHER_ACCURACY[id]?.[kind] : undefined;
  if (w === true) return 1;
  if (typeof w === 'number') return w / 100;
  return (ACCURACY_PCT[id] ?? 100) / 100;
}
