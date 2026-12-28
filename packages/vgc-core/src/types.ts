export type StatId = 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export const STAT_IDS: readonly StatId[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
export type StatPoints = Record<StatId, number>;
export type SideId = 'me' | 'opp';

/** A fully known set (the player's own paste). */
export interface PokemonSet {
  species: string;
  nickname?: string;
  item?: string;
  ability?: string;
  nature: string;
  moves: string[];
  /** Champions stat points (0-32 each). */
  statPoints: StatPoints;
  level: number;
  gender?: string;
  teraType?: string;
}

/** Open team sheet entry. Never carries stat points. */
export interface OpponentSheet {
  species: string;
  ability?: string;
  item?: string;
  moves: string[];
  nature?: string;
}

export interface Warning {
  code: string;
  message: string;
  index?: number;
}
export interface UnknownEntity extends Warning {
  code: 'UnknownEntity';
  kind: 'species' | 'item' | 'ability' | 'move';
  name: string;
}
