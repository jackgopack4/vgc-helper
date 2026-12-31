import {E, compose, gap} from './build';
import {MOVE_IDS} from './universe';
import {MOVE_RULES, accuracyEntries, derive} from './tables';
import {DRAIN, RECOIL, SELF_STAGE, USER_HP_COST} from '../../../src/turn/residual';
import {DIRE_CLAW, SECONDARY} from '../../../src/turn/secondary';
import {HEAL_SHARE, SCREEN_MOVES, SELF_BOOSTS, WEATHER_HEAL} from '../../../src/turn/selffx';
import type {Entry} from './types';


/** One entry per move with a secondary effect on the target (M7b A11): flinch, status or stat drop, from `SECONDARY`. */
const secondaryEntries = (): Record<string, Entry> => {
  const out: Record<string, Entry> = {};
  const legal = new Set<string>(MOVE_IDS);
  for (const [id, rows] of Object.entries(SECONDARY)) {
    if (!legal.has(id)) continue;
    const flinch = rows.some(r => r.flinch), status = rows.some(r => r.status), drops = rows.some(r => r.boosts), conf = rows.some(r => r.confusion);
    const parts = [flinch ? 'flinch' : '', status ? 'status' : '', conf ? 'confusion' : '', drops ? 'stat drop' : ''].filter(Boolean).join(' and ');
    const only = drops && !flinch && !status && !conf;
    const accOnly = only && rows.every(r => !r.boosts || Object.keys(r.boosts).every(k => k === 'accuracy'));
    // An accuracy drop is valued as a share of an Attack and a Special Attack drop (M7c C6, ValueWeights.accDropEquiv).
    if (accOnly) {
      out[id] = E('handled', 'damage in the calc; the accuracy drop secondary is valued as accDropEquiv (0.75) of the same Attack and Special Attack drop, through the drop table (Clear Body, Keen Eye, Illuminate answered); Shield Dust and Serene Grace answered', {where: 'turn/secondary#accuracyStages', test: 'cov:accuracy-drop'});
      continue;
    }
    // M8 S6a (correction 21): an only-drop row is `partial` for the limit it really has. An Attack or Special Attack drop is modelled.
    const lowers = (...keys: ('def' | 'spd' | 'spe')[]): boolean => only && rows.some(r => keys.some(k => (r.boosts?.[k] ?? 0) < 0));
    const limit = lowers('spe') ? 'lim:speed-drop-order' : lowers('def', 'spd') ? 'lim:secondary-def-drop' : undefined;
    const note = limit === 'lim:speed-drop-order'
      ? `damage in the calc; the Speed drop on the target is valued, but a Speed drop does not reorder this turn; Serene Grace and Shield Dust answered`
      : `secondary ${parts} on the target: chance x P(lands) x P(it has not moved)${drops ? '; Attack and Special Attack drops weaken its later hits; other drops are valued as stage points and do not change the later hits of the turn (a Defense or Special Defense drop does not raise them); evasion drops are ignored' : ''}; Serene Grace and Shield Dust answered`;
    out[id] = E(limit ? 'partial' : 'handled', note,
      {where: 'turn/secondary#SECONDARY', test: conf ? 'cov:confusion' : flinch ? 'cov:iron-head' : status ? 'cov:flamethrower' : 'cov:snarl', ...(limit ? {limit} : {})});
  }
  return out;
};

/** Hand-reviewed moves (M7b A2): the category checklist from the plan, plus the table moves that need a limit stated. */
/** The user decision that puts the hazard entries in the plan even below the gate. */
const HAZ = '2026-12-30 user: hazards are important (Sash break)';
export const MOVE_HAND: Record<string, Entry> = {
  ...secondaryEntries(),
  // Table moves modelled only in part
  endure: E('partial', 'counted in the Protect chain; the 1 HP survival is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  spikyshield: E('handled', 'blocks like Protect; a contact attacker it blocks loses 1/8 of its max HP (Magic Guard stops it, Protect-breaking moves go through)', {where: 'turn/selffx#SPIKY_SHIELD_SHARE', test: 'cov:spiky-shield'}),
  banefulbunker: E('partial', 'blocks like Protect; the contact poison is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  kingsshield: E('partial', 'blocks like Protect; the Attack drop on contact is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  fly: E('handled', 'two turns: nothing on the charge turn, the user is out of reach from then until it strikes (Gust, Twister, Sky Uppercut, Thunder, Hurricane, Smack Down and No Guard go through), and the next turn is locked to the move', {where: 'turn/resolve#resolvePair', test: 'cov:semi-invulnerable'}),
  dig: E('handled', 'two turns, as Fly: out of reach from the charge turn until it strikes; Earthquake, Magnitude and No Guard go through', {where: 'turn/resolve#resolvePair', test: 'cov:semi-invulnerable'}),
  dive: E('handled', 'two turns, as Fly: out of reach from the charge turn until it strikes; Surf, Whirlpool and No Guard go through', {where: 'turn/resolve#resolvePair', test: 'cov:semi-invulnerable'}),
  bounce: E('handled', 'two turns, as Fly: out of reach from the charge turn until it strikes; Gust, Twister, Sky Uppercut, Thunder, Hurricane, Smack Down and No Guard go through', {where: 'turn/resolve#resolvePair', test: 'cov:semi-invulnerable'}),
  phantomforce: E('handled', 'two turns, as Fly with no move that goes through except under No Guard; the strike breaks Protect', {where: 'turn/resolve#resolvePair', test: 'cov:semi-invulnerable'}),
  helpinghand: E('handled', 'raises the partner\'s damage', {where: 'turn/table#DamageTable', test: 'cov:helping-hand'}),
  fakeout: E('handled', 'flinch by order, Quick Guard, Armor Tail flinch block, Psychic Terrain; first-turn only', {where: 'turn/resolve#resolvePair', test: 'cov:fake-out'}),
  suckerpunch: E('handled', 'fails against Protect, a status move, or a mon that moved first', {where: 'turn/resolve#resolvePair', test: 'cov:sucker-punch'}),
  protect: E('handled', 'Protect chain 1, 1/3, 1/9, reset on any other action', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  lifedew: E('handled', 'heals the user and the partner by 1/4 of their max HP at the end of the turn, capped at full', {where: 'turn/selffx#LIFE_DEW', test: 'cov:life-dew'}),
  strengthsap: E('handled', 'heals the user by the target\'s Attack stat (stage applied, none at -6) and drops that Attack by 1 through the drop table; the lower Attack weakens the target\'s later hits', {where: 'turn/selffx#sapHealPct', test: 'cov:strength-sap'}),
  trick: E('handled', 'swaps items: the target loses its item, the user loses its own, and a Choice lock moves to the target (ValueWeights.choiceLock); fails on Sticky Hold and on a Mega Stone. A Choice Scarf, Band or Specs that moves adds a stage to the new holder and removes it from the old one (cov:trick); the order of this turn is not re-sorted', {where: 'turn/selffx#TRICK_MOVES', test: 'cov:trick'}),
  switcheroo: E('handled', 'swaps items as Trick does', {where: 'turn/selffx#TRICK_MOVES', test: 'cov:trick'}),
  // Honest limits (M7c C2): each names the C-step that closes it.
  encore: E('partial', 'valued as a flat status; a slower target whose last move differs from its chosen move loses the chosen action (Mental Herb and moves that fail Encore excepted), and later turns are locked by the tracked state; the repeated move\'s own effect is added with the weight P(Encore lands first): an attack hits the foe slot it last aimed at (tracked as lastTarget) if still there, else 50/50 over the foe slots; a setup, recovery or other self move goes through the self-move path, and Protect after Protect uses the 1/3 chain. A repeated field, side or ally move has no effect. The extra run ignores the order against other actors, and a repeated Protect does not block this turn\'s later hits', {where: 'turn/resolve#resolvePair', test: 'cov:encore-lock', limit: 'lim:encore-effect'}),
  hurricane: E('handled', 'accuracy by weather is applied; the 30% confusion secondary is valued (ValueWeights.confusion; Own Tempo, Misty Terrain, Lum Berry, Shield Dust and Serene Grace answered)', {where: 'turn/secondary#SECONDARY', test: 'cov:confusion'}),
  expandingforce: E('handled', 'damage in the calc (1.5x on Psychic Terrain); a grounded user on that terrain hits both foes, so the spread cut and Wide Guard apply', {where: 'turn/movedata#targetClass', test: 'cov:expanding-force'}),
  ancientpower: E('partial', 'damage in the calc; the 10% all-stat boost secondary is ignored on purpose (below the 30% line)', {where: 'turn/secondary#SECONDARY', test: 'cov:ancient-power', limit: 'lim:ancient-power-boost'}),
  // Status Speed drops (M8 S6a): the same order limit as the Speed-drop secondaries.
  scaryface: E('partial', 'drops the target\'s Speed by 2 through the drop table, valued as stage points; a Speed drop does not reorder this turn', {where: 'turn/movedata#TARGET_DROP', test: 'cov:target-drop', limit: 'lim:speed-drop-order'}),
  cottonspore: E('partial', 'drops both foes\' Speed by 2 through the drop table (Grass types are immune), valued as stage points; a Speed drop does not reorder this turn', {where: 'turn/movedata#TARGET_DROP', test: 'cov:target-drop', limit: 'lim:speed-drop-order'}),
  // Pivots, forced switches (A9)
  uturn: E('partial', 'user leaves after a landed hit; later hits go to the replacement (mine: the chosen bench mon; theirs: an unknown mon, so no bench item, ability or Sash is read for the hit on it, and entry hazards use the mean over the unseen mons). Order of two mons of one side is a 50/50 split', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot', limit: 'lim:unknown-replacement'}),
  voltswitch: E('partial', 'user leaves after a landed hit and later hits go to the replacement, as for U-turn (a foe\'s replacement is an unknown mon)', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot', limit: 'lim:unknown-replacement'}),
  flipturn: E('partial', 'user leaves after a landed hit and later hits go to the replacement, as for U-turn (a foe\'s replacement is an unknown mon)', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot', limit: 'lim:unknown-replacement'}),
  partingshot: E('partial', 'target drops -1 Attack and Special Attack (Defiant, Competitive, Clear Body, Contrary, Mirror Armor answered), later attackers of that side are weaker, then the user leaves (only if a drop lands: Clear Body and White Smoke stop it, Mirror Armor still switches); blocked by Protect and Good as Gold; a foe\'s replacement is an unknown mon', {where: 'turn/secondary#dropResponse', test: 'cov:parting-shot', limit: 'lim:unknown-replacement'}),
  chillyreception: E('partial', 'pivot only: the Snow it sets is not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  shedtail: E('partial', 'pivot only: the HP cost and the substitute are not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  batonpass: E('partial', 'pivot only: stat changes are not passed', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  roar: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or each of my bench mons in turn with its own HP, item and status, averaged; Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  whirlwind: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or each of my bench mons in turn with its own HP, item and status, averaged; Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  dragontail: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or each of my bench mons in turn with its own HP, item and status, averaged; Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  circlethrow: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or each of my bench mons in turn with its own HP, item and status, averaged; Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  // Self-KO, sacrifice, counters
  explosion: E('handled', 'the user faints (KO term for me or for the opponent); fails against Damp; both foes and the partner take the spread hit', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  selfdestruct: E('handled', 'as Explosion: the user faints and Damp stops it', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  mistyexplosion: E('handled', 'as Explosion: the user faints and Damp stops it; the terrain boost is in the calc', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  memento: E('handled', 'the user faints and the target drops Attack and Special Attack by 2', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  finalgambit: E('partial', 'the user faints and deals its HP% to the target; both max HPs are taken as equal', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  healingwish: E('partial', 'the user faints and the bench mean missing HP is added at end of turn; it fails with no bench', {where: 'turn/resolve#resolvePair', test: 'cov:sacrifice'}),
  counter: E('partial', 'returns twice the physical damage taken from a foe hit that lands first; both max HPs are taken as equal', {where: 'turn/resolve#resolvePair', test: 'cov:counter'}),
  mirrorcoat: E('partial', 'returns twice the special damage taken from a foe hit that lands first; both max HPs are taken as equal', {where: 'turn/resolve#resolvePair', test: 'cov:counter'}),
  metalburst: E('partial', 'returns 1.5 times the damage of a hit that lands first; it fails if the user moves first; both max HPs are taken as equal', {where: 'turn/resolve#resolvePair', test: 'cov:counter'}),
  destinybond: E('partial', 'targets the user; takes the attacker down with the user; not modelled', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class'}),
  // Restrictions, ability changers
  disable: E('partial', 'tracked state removes the disabled move from my actions and the opponent policy; Disable cast earlier this turn is not applied', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  torment: E('handled', 'the target cannot use the move it used last; the volatile is tracked and filters my actions and the opponent policy', {where: 'turn/actions#legalActions', test: 'cov:torment'}),
  imprison: E('handled', 'a foe that has not moved and chose a move the user has loses the action this turn; the volatile filters later turns', {where: 'turn/resolve#resolvePair', test: 'cov:imprison'}),
  gastroacid: E('partial', 'the target ability is removed for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  worryseed: E('partial', 'the target gets Insomnia for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  simplebeam: E('partial', 'the target gets Simple for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  entrainment: E('partial', 'the target gets the user ability for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  doodle: E('partial', 'the user gets the target ability for later reads this turn; the partner copy is left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  roleplay: E('partial', 'the user gets the target ability for later reads this turn; the calc damage and the long-term value are left out', {where: 'turn/resolve#resolvePair', test: 'cov:ability-change'}),
  // Moves with a named effect at depth 1
  direclaw: E('handled', '30% poison, paralysis or sleep, one third each; Serene Grace and Shield Dust answered', {where: 'turn/secondary#DIRE_CLAW', test: 'cov:dire-claw'}),
  knockoff: E('partial', 'the Leftovers heal is removed (the flat item-loss value, value.itemLoss, is 0 since the M8 fit); the calc applies the 1.5x power; a later hit this turn is calculated without the item (Assault Vest, Eviolite, resist berries, Air Balloon) by a first-order mix, and a Sitrus Berry heal is dropped; not removable: Sticky Hold, a Substitute, Mega Stones. A Rocky Helmet or other contact and on-hit item effect still applies to a later hit; Focus Sash is not re-read, because a Knock Off hit has already broken full HP', {where: 'turn/resolve#resolvePair', test: 'cov:knock-off', limit: 'lim:knock-off-later-hit'}),
  throatchop: E('handled', 'a sound move of a slower target fails this turn, and sound moves are removed from the target\'s next two turns (my actions and the opponent policy)', {where: 'turn/resolve#resolvePair', test: 'cov:throat-chop'}),
  feint: E('handled', 'goes through Protect, Wide Guard and Quick Guard', {where: 'turn/secondary#BREAKS_PROTECT', test: 'cov:feint'}),
  brickbreak: E('partial', 'removes the target side\'s screens for its own hit; later hits that turn still see them', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break', limit: 'lim:screen-breaker-later'}),
  psychicfangs: E('partial', 'removes the target side\'s screens for its own hit; later hits still see them, as for Brick Break', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break', limit: 'lim:screen-breaker-later'}),
  ragingbull: E('partial', 'removes the target side\'s screens for its own hit; later hits still see them, as for Brick Break', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break', limit: 'lim:screen-breaker-later'}),
  taunt: E('partial', 'valued as a status (5); a slower status move of the target also fails; Encore: see its own entry', {where: 'turn/resolve#resolvePair', test: 'cov:taunt'}),
  yawn: E('partial', 'valued as a delayed sleep (18), the same flat value whatever the target\'s HP; Chesto and Lum Berry answers apply; the sleep two turns later is not played out', {where: 'turn/movedata#STATUS_VALUE', test: 'cov:yawn', limit: 'lim:yawn-flat'}),
  allyswitch: E('handled', 'a hit aimed at the user moves to the partner with chance of success x 1/3 per use in a row; spread moves are unaffected', {where: 'turn/resolve#resolvePair', test: 'cov:ally-switch'}),
  perishsong: E('handled', 'every mon on the field without Soundproof is worth ValueWeights.perish if it cannot leave in three turns (no bench, or trapped by Shadow Tag) and perishSwitchCost if it can; only Shadow Tag and an empty bench count as trapped (Arena Trap and Magnet Pull are not read)', {where: 'turn/selffx#PERISH_SONG', test: 'cov:perish-song'}),
  wish: E('handled', 'heals half of the user\'s max HP next turn, valued at ValueWeights.delayed', {where: 'turn/selffx#WISH_SHARE', test: 'cov:wish'}),
  substitute: E('partial', 'costs 25% of max HP; the substitute absorbs damage and blocks status and secondary effects (resolve.ts, C7); contact effects of the holder still apply and a stat drop is not stopped by it', {where: 'turn/resolve#resolvePair', test: 'cov:substitute'}),
  haze: E('partial', 'targets the field; the stage reset is not modelled', {where: 'turn/movedata#FIELD_MOVES', test: 'cov:target-class'}),
  // Variable-power moves the calc computes from weight or speed (the probe checks damage > 0)
  lowkick: E('calc', 'power from the target\'s weight'),
  heavyslam: E('calc', 'power from the weight ratio'),
  grassknot: E('calc', 'power from the target\'s weight'),
  gyroball: E('calc', 'power from the Speed ratio'),
  // Fixed and one-hit-KO damage: the calc returns 0
  fissure: E('gap', 'one-hit KO; the calc returns 0', {milestone: 'M8+'}),
  horndrill: E('gap', 'one-hit KO; the calc returns 0', {milestone: 'M8+'}),
  guillotine: E('gap', 'one-hit KO; the calc returns 0', {milestone: 'M8+'}),
  sheercold: E('gap', 'one-hit KO; the calc returns 0', {milestone: 'M8+'}),
  superfang: E('gap', 'halves the target\'s HP; the calc returns 0', {milestone: 'M8+'}),
  grassyglide: E('handled', '+1 priority on Grassy Terrain (calc/speed.movePriority); damage in the calc', {where: 'calc/speed#movePriority', test: 'cov:grassy-glide'}),
  lastrespects: E('calc', 'power 50 + 50 x fainted allies, fed through alliesFainted (calc/build.ts)'),
  // Entry hazards (M7c C8): state, entry effect in the resolver and the future-cost term (turn/hazards).
  stealthrock: E('handled', 'sets Stealth Rock on the foe side; entry damage by Rock effectiveness, Sash breaks and the future cost are valued; Magic Bounce sends it back', {where: 'turn/hazards#HAZARD_SETTERS', test: 'cov:stealth-rock', agreed: HAZ}),
  spikes: E('handled', 'adds a Spikes layer (to 3); grounded entries take 1/8, 1/6 or 1/4; Magic Bounce sends it back', {where: 'turn/hazards#HAZARD_SETTERS', test: 'cov:spikes', agreed: HAZ}),
  toxicspikes: E('handled', 'adds a Toxic Spikes layer (to 2); grounded entries are poisoned or badly poisoned, Poison and Steel are immune; a grounded Poison type that enters removes them and the saved cost is credited', {where: 'turn/hazards#HAZARD_SETTERS', test: 'cov:toxic-spikes', agreed: HAZ}),
  stickyweb: E('handled', 'sets Sticky Web; grounded entries lose 1 Speed through the drop table (Defiant, Contrary, Clear Body)', {where: 'turn/hazards#HAZARD_SETTERS', test: 'cov:sticky-web', agreed: HAZ}),
  ceaselessedge: E('handled', 'damage in the calc; adds a Spikes layer on a hit unless Sheer Force', {where: 'turn/hazards#HAZARD_ON_HIT', test: 'cov:ceaseless-edge', agreed: HAZ}),
  stoneaxe: E('handled', 'damage in the calc; sets Stealth Rock on a hit unless Sheer Force', {where: 'turn/hazards#HAZARD_ON_HIT', test: 'cov:ceaseless-edge', agreed: HAZ}),
  rapidspin: E('handled', 'damage in the calc; on a hit clears the user\'s side hazards and gives +1 Speed', {where: 'turn/hazards#SPIN_CLEARS', test: 'cov:rapid-spin', agreed: HAZ}),
  defog: E('handled', 'clears the hazards of both sides and the target side\'s screens (valued at ValueWeights.screen) and the terrain, which changes the later hits of the turn; the evasion drop is not valued', {where: 'turn/hazards#SWEEP_BOTH', test: 'cov:defog', agreed: HAZ}),
  courtchange: E('handled', 'swaps hazards, screens and Tailwind between the sides; the Tailwind gain scales with its turns left', {where: 'turn/resolve#resolvePair', test: 'cov:court-change', agreed: HAZ}),
  tidyup: E('handled', 'clears the hazards of both sides (cov:tidy-up) and gives the user +1 Attack and Speed', {where: 'turn/hazards#SWEEP_BOTH', test: 'cov:tidy-up', agreed: HAZ}),
  coaching: E('handled', 'the partner gets +1 Attack and Defense when it stays in (Contrary flips it)', {where: 'turn/selffx#COACHING', test: 'cov:coaching'}),
  pollenpuff: E('handled', 'damage to a foe in the calc; aimed at the partner it heals half of the partner\'s max HP instead of hurting it', {where: 'turn/selffx#HEAL_SHARE', test: 'cov:pollen-puff'}),
  healpulse: E('handled', 'heals the target by half of its max HP, the partner or a foe', {where: 'turn/selffx#HEAL_SHARE', test: 'cov:pollen-puff'}),
};
/** Effects on the user (M7b A5): every move in the residual tables, tagged to the test that checks its group. */
const SELF_EFFECTS: Record<string, Entry> = {};
for (const id of Object.keys(RECOIL)) SELF_EFFECTS[id] = E('handled', 'recoil as a share of the damage dealt', {where: 'turn/residual#RECOIL', test: 'cov:recoil'});
for (const id of Object.keys(USER_HP_COST)) SELF_EFFECTS[id] = E('handled', 'costs the user a share of its max HP', {where: 'turn/residual#USER_HP_COST', test: 'cov:recoil'});
for (const id of Object.keys(DRAIN)) SELF_EFFECTS[id] = E('handled', 'heals the user by a share of the damage dealt', {where: 'turn/residual#DRAIN', test: 'cov:drain'});
for (const id of Object.keys(SELF_STAGE)) SELF_EFFECTS[id] = E('handled', 'the user\'s stat drops are valued with the stage weights', {where: 'turn/residual#SELF_STAGE', test: 'cov:self-stage'});

// Setup, recovery and screens (M7c C5): one entry per move in the tables, tagged to the family test.
const LEGAL = new Set<string>(MOVE_IDS);
const NOTE: Record<string, string> = {
  charge: 'the +1 Special Defense is valued; the Electric boost on the next move is not',
};
for (const id of Object.keys(SELF_BOOSTS)) {
  if (!LEGAL.has(id) || id === 'tidyup') continue;
  SELF_EFFECTS[id] = E(NOTE[id] ? 'partial' : 'handled', NOTE[id] ?? 'stat stages for the user x P(it acts), valued with the stage weights; Contrary flips them', {where: 'turn/selffx#SELF_BOOSTS', test: 'cov:setup'});
}
for (const id of Object.keys(HEAL_SHARE)) {
  if (LEGAL.has(id)) SELF_EFFECTS[id] = E(NOTE[id] ? 'partial' : 'handled', NOTE[id] ?? (id === 'roost' ? 'heals half of max HP at the end of the turn, capped at full; a hit that lands after Roost works sees the user without Flying (pure Flying is Normal; Air Balloon and Levitate still give Ground immunity); a Roost at full HP fails and keeps Flying (cov:roost)' : 'heals half of the user\'s max HP at the end of the turn, capped at full'), {where: 'turn/selffx#HEAL_SHARE', test: 'cov:recover'});
}
for (const id of WEATHER_HEAL) {
  if (LEGAL.has(id)) SELF_EFFECTS[id] = E('handled', 'heals 2/3 of max HP in sun, 1/4 in rain, sand or snow, else 1/2', {where: 'turn/selffx#weatherHeal', test: 'cov:recover'});
}
for (const id of Object.keys(SCREEN_MOVES)) {
  if (LEGAL.has(id)) SELF_EFFECTS[id] = E('handled', 'hits on the side after the setter take 2732/4096 (mixed by P(setter first)); later turns valued at ValueWeights.screen; fails when up, Aurora Veil outside snow', {where: 'turn/selffx#SCREEN_MOVES', test: 'cov:screen'});
}

// HP-cost setup, Rest and Growth (M7c C11).
SELF_EFFECTS.growth = E('handled', '+1 Attack and Special Attack, +2 in sun (a sun move that goes off first counts at its chance); Contrary flips them', {where: 'turn/selffx#SELF_BOOSTS', test: 'cov:growth'});
SELF_EFFECTS.bellydrum = E('handled', 'pays half of the max HP and raises Attack to +6; fails at half HP or less and at +6 (Contrary sends it to -6)', {where: 'turn/selffx#hpCostSetup', test: 'cov:belly-drum'});
SELF_EFFECTS.clangoroussoul = E('handled', 'pays 33% of the max HP and raises every stat by 1; fails at 33% or less', {where: 'turn/selffx#hpCostSetup', test: 'cov:clangorous-soul'});
SELF_EFFECTS.rest = E('partial', 'heals to full at the end of the turn and counts the sleep as one cure.slp; fails at full HP, asleep, under Insomnia or Vital Spirit and on Electric or Misty Terrain; the two sleeping turns are not played out', {where: 'turn/selffx#REST_BLOCKERS', test: 'cov:rest'});

export const MOVES = compose('move', MOVE_IDS, {...accuracyEntries(), ...derive(MOVE_RULES)}, {...MOVE_HAND, ...SELF_EFFECTS});
