import {ABILITY_RULES, derive} from './tables';
import {E, compose, gap} from './build';
import {ABILITY_IDS} from './universe';
import type {Entry} from './types';

/**
 * Hand-reviewed abilities (M7b A2). The Showdown hooks are in `data/sim-mechanics.json`. Where this map is silent,
 * `tables.ts` derives the entry from `movedata.ts`, and then the classifier suggests one (`auto: true`).
 * Plan steps in a gap note say where it closes: A4 volatiles and P(acts), A5 stages and end of turn, A7 items,
 * A8 speed, A9 pivots, A10 abilities, A11 moves, A12 field.
 */
export const ABILITY_HAND: Record<string, Entry> = {
  // Priority and speed (calc/speed.ts)
  galewings: E('handled', '+1 priority for Flying moves at full HP, both sides', {where: 'calc/speed#movePriority', test: 'cov:gale-wings'}),
  swiftswim: E('handled', 'doubles Speed in rain; the weather is the one at the start of the turn plus switch-in setters', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  chlorophyll: E('handled', 'doubles Speed in sun; same weather rule as Swift Swim', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  sandrush: E('handled', 'doubles Speed in sand; same weather rule as Swift Swim', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  slushrush: E('handled', 'doubles Speed in snow; same weather rule as Swift Swim', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  surgesurfer: E('handled', 'doubles Speed on Electric Terrain', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  quickfeet: E('handled', '1.5x Speed with a status, and no paralysis drop', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  unburden: E('handled', 'Speed doubles once the item is used: a seed eaten before the moves changes this turn\'s order, other items count as Speed stages next turn', {where: 'turn/itemfx#UNBURDEN', test: 'cov:unburden-order'}),
  // Abilities that change who is hit or whether a move works
  sturdy: E('partial', 'survives a single hit at full HP (sashP); multi-hit moves break it and Mold Breaker is not read (A10); it still works after the item is used', {where: 'turn/resolve#resolvePair', test: 'cov:sash'}),
  commander: E('partial', 'Tatsugiri cannot act or be hit; the +2 on Dondozo is not projected for a switch-in this turn (A10)', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  levitate: E('calc', 'grounded checks read it (order.grounded) and the calc applies the immunity'),
  magicbounce: gap('A10', 'reflectable status moves are not reflected'),
  friendguard: gap('A10', 'the calc flag is never set from state'),
  moldbreaker: gap('A10', 'does not ignore breakable abilities (Good as Gold, Lightning Rod, Armor Tail, Sturdy)'),
  trace: gap('A10', 'ability copy not modelled'),
  mummy: gap('A10', 'ability change on contact not modelled'),
  wanderingspirit: gap('A10', 'ability swap on contact not modelled'),
  soundproof: gap('A10', 'sound moves are not stopped'),
  // Stage changes and end-of-turn effects
  speedboost: E('handled', '+1 Speed at the end of each turn after the holder came in, valued as a Speed stage', {where: 'turn/itemfx#SPEED_BOOST', test: 'cov:speed-boost'}),
  stamina: E('handled', '+1 Defense on each damaging hit it survives', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:stamina'}),
  weakarmor: E('handled', '-1 Defense and +2 Speed on a physical hit it survives', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:weak-armor'}),
  rattled: E('handled', '+1 Speed when hit by Bug, Dark or Ghost, or Intimidated', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:rattled'}),
  moxie: gap('A10', '+1 Attack after a KO is not modelled'),
  roughskin: gap('A10', '1/8 damage to a contact attacker is not modelled'),
  flamebody: gap('A10', '30% burn on contact is not modelled'),
  static: gap('A10', '30% paralysis on contact is not modelled'),
  poisonpoint: gap('A10', '30% poison on contact is not modelled'),
  effectspore: gap('A10', 'status on contact is not modelled'),
  poisontouch: gap('A10', '30% poison on the holder\'s contact moves is not modelled'),
  regenerator: E('handled', '1/3 of max HP healed when the mon switches out', {where: 'turn/residual#REGENERATOR', test: 'cov:regenerator'}),
  naturalcure: E('handled', 'the status is cured on switch-out; valued with the cure weights', {where: 'turn/residual#NATURAL_CURE', test: 'cov:natural-cure'}),
  rockhead: E('handled', 'no recoil damage', {where: 'turn/residual#RECOIL_IMMUNE', test: 'cov:recoil'}),
  magicguard: E('handled', 'no recoil, Life Orb, weather or status chip', {where: 'turn/residual#MAGIC_GUARD', test: 'cov:magic-guard'}),
  poisonheal: E('handled', 'heals 1/8 each turn when poisoned instead of taking chip', {where: 'turn/residual#POISON_HEAL', test: 'cov:poison-heal'}),
  contrary: E('handled', 'flips the sign of the user\'s own stage drops', {where: 'turn/residual#CONTRARY', test: 'cov:self-stage'}),
  // Damage abilities the calc applies (A3 probes each one with weight > 0)
  thickfat: E('calc', 'halves Fire and Ice damage'),
  adaptability: E('calc', 'STAB 2x'),
  flashfire: E('calc', 'Fire immunity and boost; the "activated" flag is not tracked'),
  sandforce: E('calc', 'damage boost in sand'),
  unaware: E('calc', 'ignores the other side\'s stage changes'),
  waterbubble: E('calc', 'halves Fire damage taken, doubles Water damage dealt'),
  cloudnine: E('calc', 'weather has no effect while it is on the field'),
  // Probe failures (A3): the calc result does not depend on them in any probed scenario
  skilllink: E('partial', 'the calc takes a hit count (DamageOptions.hits); the resolver never passes one for Skill Link (multi-hit, A7)'),
  merciless: E('inert', 'guaranteed critical hits on a poisoned target; critical hits are not modelled'),
  sniper: E('inert', '1.5x critical-hit damage; critical hits are not modelled'),
  stench: E('inert', '10% flinch on the holder\'s hits; flinch from damaging moves is not modelled'),
  longreach: gap('A10', 'the holder\'s moves skip contact effects; contact punishers are not modelled'),
  stakeout: gap('A10', 'doubles damage against a mon that switched in this turn; not modelled'),
  plus: gap('A10', '1.5x Special Attack beside a Plus or Minus ally; the ally ability is not passed to the calc'),
  minus: gap('A10', '1.5x Special Attack beside a Plus or Minus ally; the ally ability is not passed to the calc'),
  // Judgment calls
  unnerve: E('inert', 'stops the opposing side from eating berries; berries are not modelled yet (A7 revisits)'),
  shellarmor: E('inert', 'no critical hits; critical hits are not modelled'),
  battlearmor: E('inert', 'no critical hits; critical hits are not modelled'),
  superluck: E('inert', 'critical-hit rate; critical hits are not modelled'),
  illusion: gap('A10', 'disguise not modelled'),
  imposter: gap('A10', 'transform not modelled'),
  compoundeyes: gap('A10', '1.3x accuracy: the resolver reads only the ACCURACY table'),
  thermalexchange: gap('A11', 'burn immunity and +1 Attack when hit by Fire are not modelled'),
  toxicdebris: gap('A11', 'sets Toxic Spikes when hit by a physical move; hazards are not modelled'),
  spicyspray: gap('A10', 'burns the attacker on contact when hit is not modelled'),
  stancechange: E('partial', 'Aegislash forme is read from the dex entry as given; the Shield to Blade switch is not modelled', {where: 'state/select#toFieldState'}),
};
export const ABILITIES = compose('ability', ABILITY_IDS, derive(ABILITY_RULES), ABILITY_HAND);
