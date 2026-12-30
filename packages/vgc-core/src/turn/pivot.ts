import type {StageDelta} from './types';

const set = (...ids: string[]): ReadonlySet<string> => new Set(ids);

/**
 * Moves whose user switches out after they work (M7b A9). Source: `selfSwitch` in `sim-mechanics.json`. Teleport and Revival
 * Blessing carry the flag but are not pivots here: Teleport is slower than any other move in this format, Revival Blessing
 * revives a fainted mon.
 */
export const SELF_SWITCH = set('uturn', 'voltswitch', 'flipturn', 'partingshot', 'chillyreception', 'shedtail', 'batonpass');
/** Moves that force the target out for a random bench mon (`forceSwitch`). */
export const FORCE_SWITCH = set('roar', 'whirlwind', 'dragontail', 'circlethrow');

/** Parting Shot lowers both of the target's attacking stats. */
export const PARTING_SHOT_DROP: StageDelta = {atk: -1, spa: -1};

/** Items that move a mon out when something happens to it (holder hit: Eject Button; holder hit: the attacker leaves, Red Card). */
export const EJECT_ITEM = 'Eject Button';
export const RED_CARD_ITEM = 'Red Card';

/** Abilities that stop a forced switch (Roar, Whirlwind, Dragon Tail, Circle Throw). */
export const FORCE_IMMUNE = set('Suction Cups', 'Guard Dog');

/**
 * Net stage change from one Parting Shot for a holder of the ability (default: -1 Attack, -1 Special Attack).
 * Unlike Intimidate, Defiant and Competitive react to it and Guard Dog does not.
 */
export const PARTING_RESPONSE: Readonly<Record<string, {atk: number; spa: number}>> = {
  'Clear Body': {atk: 0, spa: 0}, 'White Smoke': {atk: 0, spa: 0}, 'Mirror Armor': {atk: 0, spa: 0}, 'Hyper Cutter': {atk: 0, spa: -1},
  Contrary: {atk: 1, spa: 1}, Defiant: {atk: 1, spa: -1}, Competitive: {atk: -1, spa: 1},
};
