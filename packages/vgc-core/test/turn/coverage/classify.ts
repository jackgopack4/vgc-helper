import {Generations} from '@smogon/calc';
import simRaw from '../../../data/sim-mechanics.json';
import type {Cover, Kind} from './types';

interface MoveMech {
  selfSwitch?: string; forceSwitch?: true; heal?: unknown; drain?: unknown; recoil?: unknown; selfBoosts?: unknown;
  sideCondition?: string; weather?: string; terrain?: string; pseudoWeather?: string; hooks?: string[];
  secondary?: {chance?: number; volatileStatus?: string}[];
}
interface ItemMech {hooks: string[]; megaStone?: true}
interface AbilityMech {hooks: string[]}
const sim = simRaw as unknown as {moves: Record<string, MoveMech>; items: Record<string, ItemMech>; abilities: Record<string, AbilityMech>};
const gen = Generations.get(0 as any);

/** Hooks that only change damage, which @smogon/calc applies. */
export const DAMAGE_HOOKS = new Set([
  'onBasePower', 'onModifyAtk', 'onModifySpA', 'onModifyDef', 'onModifySpD', 'onModifyDamage',
  'onSourceModifyDamage', 'onSourceBasePower', 'onAnyBasePower', 'onAllyBasePower', 'onFoeBasePower',
  'onEffectiveness', 'onModifyType', 'onModifyMove', 'onModifySTAB', 'onModifyCritRatio', 'onAnyModifyDamage',
  'onFoeModifyDamage', 'onAllyModifyAtk', 'onAllyModifySpD', 'onFoeModifyDef', 'onModifyWeight',
]);
/** Hooks with no effect on a depth-1 doubles turn (out of battle, or singles only). */
export const INERT_HOOKS = new Set(['onTakeItem', 'onPlate', 'onMemory', 'onDrive', 'onSwitchInPriority', 'onAfterMega', 'onCriticalHit']);

const hookCover = (hooks: string[]): Cover => {
  if (!hooks.length) return 'inert';
  if (hooks.every(h => DAMAGE_HOOKS.has(h) || INERT_HOOKS.has(h))) return hooks.some(h => DAMAGE_HOOKS.has(h)) ? 'calc' : 'inert';
  return 'gap';
};

/** Secondary chance at or below which an on-hit status or stat drop is "ignored" rather than a gap. */
const MINOR_CHANCE = 30;

export function suggest(kind: Kind, id: string): {cover: Cover; note: string} {
  if (kind === 'ability') {
    const a = sim.abilities[id];
    if (!a) return {cover: 'gap', note: 'no Showdown entry'};
    return {cover: hookCover(a.hooks), note: `hooks: ${a.hooks.join(', ') || 'none'}`};
  }
  if (kind === 'item') {
    const i = sim.items[id];
    if (!i) return {cover: 'gap', note: 'no Showdown entry'};
    if (i.megaStone) return {cover: 'handled', note: 'Mega stone'};
    return {cover: hookCover(i.hooks), note: `hooks: ${i.hooks.join(', ') || 'none'}`};
  }
  const m = sim.moves[id];
  if (!m) return {cover: 'gap', note: 'no Showdown entry'};
  const calcMove = gen.moves.get(id as any);
  const bp = calcMove?.basePower ?? 0;
  // The gen 0 data leaves `category` undefined for some status moves, so a damaging move is one that says Physical or Special.
  const damaging = calcMove?.category === 'Physical' || calcMove?.category === 'Special';
  if (m.selfSwitch || m.forceSwitch) return {cover: 'gap', note: `switch effect (${m.selfSwitch ? 'selfSwitch' : 'forceSwitch'})`};
  if (!damaging) return {cover: 'gap', note: 'status move'};
  if (bp === 0) return {cover: 'gap', note: 'variable or fixed damage (base power 0 in the dex)'};
  const effects: string[] = [];
  if (m.heal) effects.push('heal');
  if (m.drain) effects.push('drain');
  if (m.recoil) effects.push('recoil');
  if (m.selfBoosts) effects.push('self stage change');
  if (m.sideCondition || m.weather || m.terrain || m.pseudoWeather) effects.push('field effect');
  const hooks = (m.hooks ?? []).filter(h => !DAMAGE_HOOKS.has(h));
  if (hooks.length) effects.push(`hooks ${hooks.join('/')}`);
  const major = (m.secondary ?? []).filter(s => (s.chance ?? 100) > MINOR_CHANCE || s.volatileStatus === 'flinch');
  if (major.length) effects.push('secondary > 30%');
  if (effects.length) return {cover: 'gap', note: effects.join('; ')};
  if (m.secondary?.length) return {cover: 'partial', note: `secondary at ${m.secondary.map(s => s.chance ?? 100).join('/')}% ignored (below ${MINOR_CHANCE}%)`};
  return {cover: 'calc', note: 'damage only'};
}
