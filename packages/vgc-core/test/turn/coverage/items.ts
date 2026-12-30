import simRaw from '../../../data/sim-mechanics.json';
import {E, compose, gap} from './build';
import {ITEM_IDS} from './universe';
import type {Entry} from './types';

const sim = simRaw as unknown as {items: Record<string, {hooks: string[]; megaStone?: true}>};

/** Entries that follow from the Showdown data itself: Mega stones, and resist berries (the calc halves the hit). */
function derived(): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const id of ITEM_IDS) {
    const it = sim.items[id];
    if (!it) continue;
    if (it.megaStone) out[id] = E('handled', 'Mega stone: the Mega forme and its ability, through the Mega twin', {where: 'turn/actions#megaFormeOf', test: 'cov:mega'});
    else if (it.hooks.length && it.hooks.every(h => h === 'onEat' || h === 'onSourceModifyDamage')) {
      out[id] = E('calc', 'resist berry: the calc halves a super-effective hit; the berry is not marked consumed for later hits');
    }
  }
  return out;
}

/** Hand-reviewed items (M7b A2). See abilities.ts for how the layers combine. */
export const ITEM_HAND: Record<string, Entry> = {
  focussash: E('partial', 'survives one hit at full HP; multi-hit moves break it (A7); Mold Breaker does not matter', {where: 'turn/resolve#resolvePair', test: 'cov:sash'}),
  lifeorb: E('handled', 'the calc applies the 1.3x boost; 10% recoil when the move lands, none with Magic Guard', {where: 'turn/residual#RESIDUAL', test: 'cov:life-orb'}),
  choicescarf: E('handled', '1.5x Speed, and the move lock', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-items'}),
  choiceband: E('handled', 'the calc applies 1.5x; the move lock is in legalActions', {where: 'turn/actions#legalActions', test: 'cov:choice-lock'}),
  choicespecs: E('handled', 'the calc applies 1.5x; the move lock is in legalActions', {where: 'turn/actions#legalActions', test: 'cov:choice-lock'}),
  assaultvest: E('handled', 'the calc applies 1.5x Special Defense; status moves are removed in legalActions', {where: 'turn/actions#legalActions', test: 'cov:assault-vest'}),
  ironball: E('handled', 'halves Speed', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-items'}),
  sitrusberry: gap('A7', 'heal at 50% HP is not modelled'),
  leftovers: E('handled', '1/16 heal each turn', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  whiteherb: gap('A7', 'does not remove negative stages'),
  mentalherb: gap('A7', 'does not cure Taunt or Encore'),
  rockyhelmet: gap('A7', '1/6 damage to a contact attacker is not modelled'),
  psychicseed: gap('A7', '+1 Special Defense on Psychic Terrain, and Unburden, are not modelled'),
  grassyseed: gap('A7', '+1 Defense on Grassy Terrain, and Unburden, are not modelled'),
  electricseed: gap('A7', '+1 Defense on Electric Terrain, and Unburden, are not modelled'),
  mistyseed: gap('A7', '+1 Special Defense on Misty Terrain, and Unburden, are not modelled'),
  weaknesspolicy: gap('A7', '+2 Attack and Special Attack when hit super effectively is not modelled'),
  lumberry: gap('A7', 'status cure is not modelled'),
  chestoberry: gap('A7', 'sleep cure is not modelled'),
  shellbell: gap('A7', 'heal after damage is not modelled'),
  ejectbutton: gap('A9', 'does not force a switch when hit'),
  redcard: gap('A9', 'does not force the attacker out'),
  lightclay: gap('A12', 'screens last 5 turns here, not 8'),
  heatrock: gap('A12', 'weather lasts 5 turns here, not 8'),
  damprock: gap('A12', 'weather lasts 5 turns here, not 8'),
  smoothrock: gap('A12', 'weather lasts 5 turns here, not 8'),
  icyrock: gap('A12', 'weather lasts 5 turns here, not 8'),
  terrainextender: gap('A12', 'terrain lasts 5 turns here, not 8'),
  widelens: gap('A10', '1.1x accuracy: the resolver reads only the ACCURACY table'),
  expertbelt: E('calc', '1.2x on super-effective hits'),
};
export const ITEMS = compose('item', ITEM_IDS, derived(), ITEM_HAND);
