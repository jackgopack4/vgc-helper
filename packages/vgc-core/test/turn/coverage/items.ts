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
  focussash: E('handled', 'survives one hit at full HP; a multi-hit move breaks it on the first hit; chip taken earlier this turn (recoil, Rocky Helmet, Rough Skin) breaks it; Sturdy follows the same rule', {where: 'turn/resolve#resolvePair', test: 'cov:sash'}),
  lifeorb: E('handled', 'the calc applies the 1.3x boost; 10% recoil when the move lands, none with Magic Guard', {where: 'turn/residual#RESIDUAL', test: 'cov:life-orb'}),
  choicescarf: E('handled', '1.5x Speed, and the move lock', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-items'}),
  choiceband: E('handled', 'the calc applies 1.5x; the move lock is in legalActions', {where: 'turn/actions#legalActions', test: 'cov:choice-lock'}),
  choicespecs: E('handled', 'the calc applies 1.5x; the move lock is in legalActions', {where: 'turn/actions#legalActions', test: 'cov:choice-lock'}),
  assaultvest: E('handled', 'the calc applies 1.5x Special Defense; status moves are removed in legalActions', {where: 'turn/actions#legalActions', test: 'cov:assault-vest'}),
  airballoon: E('handled', 'grounding reads it (order.isGrounded): the holder skips Spikes, Toxic Spikes and Sticky Web, and Gravity grounds it; the pop on the first hit is not modelled (it only matters next turn)', {where: 'turn/order#isGrounded', test: 'cov:grounding', agreed: '2026-12-30 user: hazards are important (Sash break)'}),
  ironball: E('handled', 'halves the holder\'s Speed in the effective-speed order', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-items'}),
  sitrusberry: E('handled', 'heals 25% when the hits take the holder to 50% or less, and the heal lands between the two strongest hits of the turn (resolve.ts, C7); a third hit does not see it; a Knock Off before the second hit removes it (C12c)', {where: 'turn/itemfx#ITEM_FX', test: 'cov:sitrus'}),
  leftovers: E('handled', 'heals 1/16 of max HP at the end of each turn', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  whiteherb: E('handled', 'cancels the first stat drop: the holder\'s own, or one Intimidate', {where: 'turn/resolve#resolvePair', test: 'cov:white-herb'}),
  mentalherb: E('handled', 'the value of Taunt and Encore on the holder is cancelled', {where: 'turn/resolve#resolvePair', test: 'cov:mental-herb'}),
  rockyhelmet: E('handled', '1/6 of the attacker\'s max HP on a contact move', {where: 'turn/itemfx#ITEM_FX', test: 'cov:rocky-helmet'}),
  psychicseed: E('handled', '+1 Special Defense on Psychic Terrain when it starts or the holder enters; Unburden Speed follows (cov:unburden-order)', {where: 'turn/itemfx#TERRAIN_SEEDS', test: 'cov:terrain-seed'}),
  grassyseed: E('handled', '+1 Defense on Grassy Terrain when it starts or the holder enters; Unburden Speed follows (cov:unburden-order)', {where: 'turn/itemfx#TERRAIN_SEEDS', test: 'cov:terrain-seed'}),
  electricseed: E('handled', '+1 Defense on Electric Terrain when it starts or the holder enters; Unburden Speed follows (cov:unburden-order)', {where: 'turn/itemfx#TERRAIN_SEEDS', test: 'cov:terrain-seed'}),
  mistyseed: E('handled', '+1 Special Defense on Misty Terrain when it starts or the holder enters; Unburden Speed follows (cov:unburden-order)', {where: 'turn/itemfx#TERRAIN_SEEDS', test: 'cov:terrain-seed'}),
  weaknesspolicy: E('handled', '+2 Attack and Special Attack when hit super effectively and not KO\'d', {where: 'turn/itemfx#WEAKNESS_POLICY', test: 'cov:weakness-policy'}),
  lumberry: E('handled', 'a burn, paralysis or sleep from a move is cured at once, so its value is lost', {where: 'turn/resolve#resolvePair', test: 'cov:lum-berry'}),
  chestoberry: E('handled', 'sleep from a move is cured at once, so its value is lost', {where: 'turn/resolve#resolvePair', test: 'cov:lum-berry'}),
  shellbell: E('handled', 'heals 1/8 of the damage dealt', {where: 'turn/itemfx#ITEM_FX', test: 'cov:shell-bell'}),
  ejectbutton: E('partial', 'a surviving hit sends the holder out; only the strongest hit counts; the replacement is unknown (opponent) or the bench mon with the most HP left after hazards (mine, a stand-in for a look-ahead)', {where: 'turn/pivot#EJECT_ITEM', test: 'cov:eject-button'}),
  redcard: E('partial', 'a surviving hit sends the attacker out after its move; the replacement is unknown (opponent) or each of my bench mons in turn with its own HP, item and status, averaged', {where: 'turn/pivot#RED_CARD_ITEM', test: 'cov:red-card'}),
  lightclay: E('handled', 'screens set by a side whose mon holds it last 8 turns (known or revealed item)', {where: 'state/reducer#apply', test: 'cov:light-clay'}),
  heatrock: E('handled', 'sun set by its holder lasts 8 turns', {where: 'state/reducer#apply', test: 'cov:rocks'}),
  damprock: E('handled', 'rain set by its holder lasts 8 turns', {where: 'state/reducer#apply', test: 'cov:damp-rock'}),
  smoothrock: E('handled', 'sand set by its holder lasts 8 turns', {where: 'state/reducer#apply', test: 'cov:rocks'}),
  icyrock: E('handled', 'snow set by its holder lasts 8 turns', {where: 'state/reducer#apply', test: 'cov:rocks'}),
  terrainextender: E('handled', 'terrain set by its holder lasts 8 turns', {where: 'state/reducer#apply', test: 'cov:terrain-extender'}),
  widelens: E('handled', '4505/4096 accuracy on moves below 100%', {where: 'turn/abilityfx#WIDE_LENS_ACC', test: 'cov:wide-lens'}),
  expertbelt: E('calc', '1.2x on super-effective hits'),
};
export const ITEMS = compose('item', ITEM_IDS, derived(), ITEM_HAND);
