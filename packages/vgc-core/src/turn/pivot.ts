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

