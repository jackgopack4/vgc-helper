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
  sturdy: E('handled', 'survives a single hit at full HP (sashP); multi-hit moves break it, Mold Breaker is skipped, it works after the item is used, and Life Orb, recoil, Rocky Helmet or Rough Skin chip taken earlier this turn breaks it (selfChip)', {where: 'turn/resolve#resolvePair', test: 'cov:sash'}),
  commander: E('partial', 'Tatsugiri cannot act or be hit; a Tatsugiri that switches in beside Dondozo gives it +2 in every stat (commandedNow), but an unknown opponent switch-in is not counted', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  levitate: E('handled', 'grounded checks read it (order.grounded): the calc applies the Ground immunity, Spikes, Toxic Spikes and Sticky Web skip the holder, Gravity grounds it', {where: 'turn/order#isGrounded', test: 'cov:grounding'}),
  fairyaura: E('handled', 'a holder on the field (Mega Floette) raises every Fairy move by 1.33x for both sides; Dark Aura is not legal', {where: 'turn/abilityfx#FAIRY_AURA', test: 'cov:fairy-aura'}),
  magicbounce: E('partial', 'reflectable status moves with a table value (Taunt, Encore, Thunder Wave, Will-O-Wisp, sleep moves) go back to the user, and so do the hazard moves (cov:magic-bounce); Parting Shot, Yawn and the rest of the flagged list are not reflected', {where: 'turn/abilityfx#MAGIC_BOUNCE', test: 'cov:magic-bounce'}),
  friendguard: E('handled', 'the partner takes 0.75x damage; mixed by the ability chance for an opponent', {where: 'turn/abilityfx#FRIEND_GUARD', test: 'cov:friend-guard'}),
  moldbreaker: E('partial', 'skips Good as Gold, Lightning Rod, Storm Drain, Armor Tail, Queenly Majesty, Sturdy, Inner Focus, Shield Dust, Magic Bounce, Friend Guard, Soundproof; the calc handles damage abilities', {where: 'turn/abilityfx#BREAKABLE_READ', test: 'cov:mold-breaker'}),
  trace: E('partial', 'a Trace mon on the field is read with the ability it has revealed; one that enters this turn copies nothing here', {where: 'turn/resolve#resolvePair', test: 'cov:ability-swap'}),
  mummy: E('partial', 'a contact hit gives the attacker Mummy for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-swap'}),
  wanderingspirit: E('partial', 'a contact hit swaps the two abilities for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-swap'}),
  soundproof: E('handled', 'sound moves fail against the holder unless the attacker has Mold Breaker', {where: 'turn/abilityfx#SOUNDPROOF', test: 'cov:soundproof'}),
  // Stage changes and end-of-turn effects
  speedboost: E('handled', '+1 Speed at the end of each turn after the holder came in, valued as a Speed stage', {where: 'turn/itemfx#SPEED_BOOST', test: 'cov:speed-boost'}),
  stamina: E('handled', '+1 Defense on each damaging hit it survives', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:stamina'}),
  weakarmor: E('handled', '-1 Defense and +2 Speed on a physical hit it survives', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:weak-armor'}),
  rattled: E('handled', '+1 Speed when hit by Bug, Dark or Ghost, or Intimidated', {where: 'turn/itemfx#ON_HIT_STAGE', test: 'cov:rattled'}),
  moxie: E('handled', '+1 Attack weighted by the chance of a KO', {where: 'turn/abilityfx#MOXIE', test: 'cov:moxie'}),
  roughskin: E('handled', '1/8 of the attacker\'s max HP on contact; Magic Guard and Long Reach spare it', {where: 'turn/abilityfx#ROUGH_SKIN', test: 'cov:rough-skin'}),
  flamebody: E('handled', '30% burn on a contact attacker, valued with the cure weight', {where: 'turn/abilityfx#CONTACT_STATUS', test: 'cov:flame-body'}),
  static: E('handled', '30% paralysis on a contact attacker', {where: 'turn/abilityfx#CONTACT_STATUS', test: 'cov:static'}),
  poisonpoint: E('handled', '30% poison on a contact attacker', {where: 'turn/abilityfx#CONTACT_STATUS', test: 'cov:poison-point'}),
  effectspore: E('handled', '11% sleep, 10% poison, 9% paralysis on a contact attacker; Grass types are spared', {where: 'turn/abilityfx#CONTACT_STATUS', test: 'cov:effect-spore'}),
  poisontouch: E('handled', '30% poison on the target of a contact move', {where: 'turn/abilityfx#POISON_TOUCH', test: 'cov:poison-touch'}),
  regenerator: E('handled', '1/3 of max HP healed when the mon switches out', {where: 'turn/residual#REGENERATOR', test: 'cov:regenerator'}),
  naturalcure: E('handled', 'the status is cured on switch-out; valued with the cure weights', {where: 'turn/residual#NATURAL_CURE', test: 'cov:natural-cure'}),
  rockhead: E('handled', 'no recoil damage for the holder (RECOIL table skips it)', {where: 'turn/residual#RECOIL_IMMUNE', test: 'cov:recoil'}),
  magicguard: E('handled', 'no recoil, Life Orb, weather, status chip or hazard damage', {where: 'turn/residual#MAGIC_GUARD', test: 'cov:magic-guard'}),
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
  longreach: E('handled', 'the holder\'s moves make no contact: no punisher, helmet or contact status reacts', {where: 'turn/abilityfx#LONG_REACH', test: 'cov:long-reach'}),
  stakeout: E('gap', 'doubles damage against a mon that switched in this turn; not modelled', {milestone: 'M8+'}),
  plus: E('gap', '1.5x Special Attack beside a Plus or Minus ally; the ally ability is not passed to the calc', {milestone: 'M8+'}),
  minus: E('gap', '1.5x Special Attack beside a Plus or Minus ally; the ally ability is not passed to the calc', {milestone: 'M8+'}),
  // Judgment calls
  unnerve: E('inert', 'stops the opposing side from eating berries; berries are not modelled yet (A7 revisits)'),
  shellarmor: E('inert', 'no critical hits; critical hits are not modelled'),
  battlearmor: E('inert', 'no critical hits; critical hits are not modelled'),
  superluck: E('inert', 'critical-hit rate; critical hits are not modelled'),
  illusion: E('gap', 'disguise not modelled', {milestone: 'M8+'}),
  imposter: E('gap', 'transform not modelled', {milestone: 'M8+'}),
  compoundeyes: E('handled', '5325/4096 accuracy on moves below 100%', {where: 'turn/abilityfx#COMPOUND_EYES', test: 'cov:wide-lens'}),
  thermalexchange: E('gap', 'burn immunity and +1 Attack when hit by Fire are not modelled', {milestone: 'M8+'}),
  toxicdebris: E('handled', 'a physical hit on the holder adds a Toxic Spikes layer on the attacker\'s side, weighted by the ability probabilities', {where: 'turn/hazards#TOXIC_DEBRIS', test: 'cov:toxic-debris', agreed: '2026-12-30 user: hazards are important (Sash break)'}),
  spicyspray: E('gap', 'burns the attacker on contact when hit is not modelled', {milestone: 'M8+'}),
  stancechange: E('partial', 'Aegislash forme is read from the dex entry as given; the Shield to Blade switch is not modelled', {where: 'state/select#toFieldState'}),
};
export const ABILITIES = compose('ability', ABILITY_IDS, derive(ABILITY_RULES), ABILITY_HAND);
