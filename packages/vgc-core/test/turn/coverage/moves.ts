import {E, compose, gap} from './build';
import {MOVE_IDS} from './universe';
import {MOVE_RULES, accuracyEntries, derive} from './tables';
import {DRAIN, RECOIL, SELF_STAGE, USER_HP_COST} from '../../../src/turn/residual';
import type {Entry} from './types';

/** Hand-reviewed moves (M7b A2): the category checklist from the plan, plus the table moves that need a limit stated. */
export const MOVE_HAND: Record<string, Entry> = {
  // Table moves modelled only in part
  endure: E('partial', 'counted in the Protect chain; the 1 HP survival is not modelled (A11)', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  spikyshield: E('partial', 'blocks like Protect; the contact damage is not modelled (A11)', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  banefulbunker: E('partial', 'blocks like Protect; the contact poison is not modelled (A11)', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  kingsshield: E('partial', 'blocks like Protect; the Attack drop on contact is not modelled (A11)', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  fly: E('partial', 'deals nothing on the charge turn; the user is still hittable on that turn (semi-invulnerable, A11)', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
  dig: E('partial', 'same as Fly', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
  dive: E('partial', 'same as Fly', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
  bounce: E('partial', 'same as Fly', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
  phantomforce: E('partial', 'same as Fly', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
  helpinghand: E('handled', 'raises the partner\'s damage', {where: 'turn/table#DamageTable', test: 'cov:helping-hand'}),
  fakeout: E('handled', 'flinch by order, Quick Guard, Armor Tail flinch block, Psychic Terrain; first-turn only', {where: 'turn/resolve#resolvePair', test: 'cov:fake-out'}),
  suckerpunch: E('handled', 'fails against Protect, a status move, or a mon that moved first', {where: 'turn/resolve#resolvePair', test: 'cov:sucker-punch'}),
  protect: E('handled', 'Protect chain 1, 1/3, 1/9, reset on any other action', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  // Pivots, forced switches (A9)
  uturn: E('partial', 'user leaves after a landed hit; later hits go to the replacement (mine: the chosen bench mon, theirs: unknown). Order of two mons of one side is a 50/50 split', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  voltswitch: E('partial', 'same as U-turn', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  flipturn: E('partial', 'same as U-turn', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  partingshot: E('partial', 'target drops -1 Attack and Special Attack (Defiant, Competitive, Clear Body, Contrary, Mirror Armor answered), later attackers of that side are weaker, then the user leaves; blocked by Protect and Good as Gold', {where: 'turn/pivot#PARTING_RESPONSE', test: 'cov:parting-shot'}),
  chillyreception: E('partial', 'pivot only: the Snow it sets is not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  shedtail: E('partial', 'pivot only: the HP cost and the substitute are not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  batonpass: E('partial', 'pivot only: stat changes are not passed', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  roar: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  whirlwind: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  dragontail: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  circlethrow: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  // Self-KO, sacrifice, counters
  explosion: gap('A11', 'the user faints; not counted in koMe'),
  selfdestruct: gap('A11', 'the user faints; not counted in koMe'),
  mistyexplosion: gap('A11', 'the user faints; not counted in koMe'),
  memento: gap('A11', 'the user faints and the target drops two stages'),
  finalgambit: gap('A11', 'the user faints and deals its HP as damage'),
  healingwish: gap('A11', 'the user faints and the replacement is healed'),
  counter: gap('A11', 'returns physical damage'),
  mirrorcoat: gap('A11', 'returns special damage'),
  metalburst: gap('A11', 'returns the last hit\'s damage'),
  destinybond: E('partial', 'targets the user; takes the attacker down with the user; not modelled (A11)', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class', milestone: 'A11'}),
  // Restrictions, ability changers
  disable: E('partial', 'tracked state removes the disabled move from my actions and the opponent policy; Disable cast earlier this turn is not applied (A11)', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  torment: gap('A11', 'volatile state does not exist yet'),
  imprison: E('partial', 'targets the user; volatile state does not exist yet (A11)', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class', milestone: 'A11'}),
  throatchop: gap('A11', 'sound moves are not blocked; the 80 power damage is calc'),
  gastroacid: E('deferred', 'ability suppression is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  worryseed: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  simplebeam: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  entrainment: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  doodle: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  roleplay: E('deferred', 'ability copy is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  // Moves with a named effect at depth 1
  knockoff: gap('A11', 'item removal is not modelled; the calc does apply the 1.5x power'),
  brickbreak: gap('A11', 'does not remove screens'),
  psychicfangs: gap('A11', 'does not remove screens'),
  feint: gap('A11', 'does not break Protect (FeintRisk is only a note)'),
  allyswitch: gap('A11', 'does not swap slots'),
  perishsong: gap('A11', 'perish count is not modelled'),
  yawn: gap('A11', 'sleep next turn is not modelled'),
  wish: E('partial', 'targets the user; heal next turn is not modelled (A11)', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class', milestone: 'A11'}),
  substitute: E('partial', 'targets the user; the substitute (blocks status and most damage) is not modelled (A11)', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class', milestone: 'A11'}),
  haze: E('partial', 'targets the field; the stage reset is not modelled (A11)', {where: 'turn/movedata#FIELD_MOVES', test: 'cov:target-class', milestone: 'A11'}),
  // Variable-power moves the calc computes from weight or speed (the probe checks damage > 0)
  lowkick: E('calc', 'power from the target\'s weight'),
  heavyslam: E('calc', 'power from the weight ratio'),
  grassknot: E('calc', 'power from the target\'s weight'),
  gyroball: E('calc', 'power from the Speed ratio'),
  // Fixed and one-hit-KO damage: the calc returns 0
  fissure: gap('A11', 'one-hit KO; the calc returns 0'),
  horndrill: gap('A11', 'one-hit KO; the calc returns 0'),
  guillotine: gap('A11', 'one-hit KO; the calc returns 0'),
  sheercold: gap('A11', 'one-hit KO; the calc returns 0'),
  superfang: gap('A11', 'halves the target\'s HP; the calc returns 0'),
  grassyglide: E('handled', '+1 priority on Grassy Terrain (calc/speed.movePriority); damage in the calc', {where: 'calc/speed#movePriority', test: 'cov:grassy-glide'}),
  lastrespects: E('calc', 'power 50 + 50 x fainted allies, fed through alliesFainted (calc/build.ts)'),
};
/** Effects on the user (M7b A5): every move in the residual tables, tagged to the test that checks its group. */
const SELF_EFFECTS: Record<string, Entry> = {};
for (const id of Object.keys(RECOIL)) SELF_EFFECTS[id] = E('handled', 'recoil as a share of the damage dealt', {where: 'turn/residual#RECOIL', test: 'cov:recoil'});
for (const id of Object.keys(USER_HP_COST)) SELF_EFFECTS[id] = E('handled', 'costs the user a share of its max HP', {where: 'turn/residual#USER_HP_COST', test: 'cov:recoil'});
for (const id of Object.keys(DRAIN)) SELF_EFFECTS[id] = E('handled', 'heals the user by a share of the damage dealt', {where: 'turn/residual#DRAIN', test: 'cov:drain'});
for (const id of Object.keys(SELF_STAGE)) SELF_EFFECTS[id] = E('handled', 'the user\'s stat drops are valued with the stage weights', {where: 'turn/residual#SELF_STAGE', test: 'cov:self-stage'});

export const MOVES = compose('move', MOVE_IDS, {...accuracyEntries(), ...derive(MOVE_RULES)}, {...MOVE_HAND, ...SELF_EFFECTS});
