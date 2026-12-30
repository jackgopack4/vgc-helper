import {E, compose, gap} from './build';
import {MOVE_IDS} from './universe';
import {MOVE_RULES, accuracyEntries, derive} from './tables';
import {DRAIN, RECOIL, SELF_STAGE, USER_HP_COST} from '../../../src/turn/residual';
import {DIRE_CLAW, SECONDARY} from '../../../src/turn/secondary';
import type {Entry} from './types';


/** One entry per move with a secondary effect on the target (M7b A11): flinch, status or stat drop, from `SECONDARY`. */
const secondaryEntries = (): Record<string, Entry> => {
  const out: Record<string, Entry> = {};
  const legal = new Set<string>(MOVE_IDS);
  for (const [id, rows] of Object.entries(SECONDARY)) {
    if (!legal.has(id)) continue;
    const flinch = rows.some(r => r.flinch), status = rows.some(r => r.status), drops = rows.some(r => r.boosts);
    const parts = [flinch ? 'flinch' : '', status ? 'status' : '', drops ? 'stat drop' : ''].filter(Boolean).join(' and ');
    const only = drops && !flinch && !status;
    out[id] = E(only ? 'partial' : 'handled',
      `secondary ${parts} on the target: chance x P(lands) x P(it has not moved)${drops ? '; Attack and Special Attack drops weaken its later hits, other drops are valued as stage points; accuracy and evasion drops are ignored' : ''}; Serene Grace and Shield Dust answered`,
      {where: 'turn/secondary#SECONDARY', test: flinch ? 'cov:iron-head' : status ? 'cov:flamethrower' : 'cov:snarl'});
  }
  return out;
};

/** Hand-reviewed moves (M7b A2): the category checklist from the plan, plus the table moves that need a limit stated. */
export const MOVE_HAND: Record<string, Entry> = {
  ...secondaryEntries(),
  // Table moves modelled only in part
  endure: E('partial', 'counted in the Protect chain; the 1 HP survival is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  spikyshield: E('partial', 'blocks like Protect; the contact damage is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  banefulbunker: E('partial', 'blocks like Protect; the contact poison is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  kingsshield: E('partial', 'blocks like Protect; the Attack drop on contact is not modelled', {where: 'turn/movedata#STALL_MOVES', test: 'cov:protect'}),
  fly: E('partial', 'deals nothing on the charge turn; the user is still hittable on that turn (semi-invulnerable, not modelled)', {where: 'turn/movedata#CHARGE_MOVES', test: 'cov:charge'}),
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
  partingshot: E('partial', 'target drops -1 Attack and Special Attack (Defiant, Competitive, Clear Body, Contrary, Mirror Armor answered), later attackers of that side are weaker, then the user leaves (only if a drop lands: Clear Body and White Smoke stop it, Mirror Armor still switches); blocked by Protect and Good as Gold', {where: 'turn/secondary#dropResponse', test: 'cov:parting-shot'}),
  chillyreception: E('partial', 'pivot only: the Snow it sets is not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  shedtail: E('partial', 'pivot only: the HP cost and the substitute are not modelled', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  batonpass: E('partial', 'pivot only: stat changes are not passed', {where: 'turn/pivot#SELF_SWITCH', test: 'cov:pivot'}),
  roar: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  whirlwind: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  dragontail: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  circlethrow: E('partial', 'target leaves after the move; the replacement is unknown (opponent) or the first bench mon (mine); Suction Cups and Guard Dog hold', {where: 'turn/pivot#FORCE_SWITCH', test: 'cov:force-switch'}),
  // Self-KO, sacrifice, counters
  explosion: E('deferred', 'the user faints; not counted in koMe', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  selfdestruct: E('deferred', 'the user faints; not counted in koMe', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  mistyexplosion: E('deferred', 'the user faints; not counted in koMe', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  memento: E('deferred', 'the user faints and the target drops two stages', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  finalgambit: E('deferred', 'the user faints and deals its HP as damage', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  healingwish: E('deferred', 'the user faints and the replacement is healed', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  counter: E('deferred', 'returns physical damage', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  mirrorcoat: E('deferred', 'returns special damage', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  metalburst: E('deferred', 'returns the last hit\'s damage', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  destinybond: E('partial', 'targets the user; takes the attacker down with the user; not modelled', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class'}),
  // Restrictions, ability changers
  disable: E('partial', 'tracked state removes the disabled move from my actions and the opponent policy; Disable cast earlier this turn is not applied', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  torment: E('deferred', 'volatile state does not exist yet', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  imprison: E('partial', 'targets the user; volatile state does not exist yet', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class'}),
  gastroacid: E('deferred', 'ability suppression is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  worryseed: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  simplebeam: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  entrainment: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  doodle: E('deferred', 'ability change is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  roleplay: E('deferred', 'ability copy is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  // Moves with a named effect at depth 1
  direclaw: E('handled', '30% poison, paralysis or sleep, one third each; Serene Grace and Shield Dust answered', {where: 'turn/secondary#DIRE_CLAW', test: 'cov:dire-claw'}),
  knockoff: E('partial', 'flat item-loss value and the Leftovers heal removed; the calc applies the 1.5x power; later hits and a held item\'s other effects are not re-evaluated', {where: 'turn/resolve#resolvePair', test: 'cov:knock-off'}),
  throatchop: E('handled', 'a sound move of a slower target fails; 100% chance', {where: 'turn/resolve#resolvePair', test: 'cov:throat-chop'}),
  feint: E('handled', 'goes through Protect, Wide Guard and Quick Guard', {where: 'turn/secondary#BREAKS_PROTECT', test: 'cov:feint'}),
  brickbreak: E('partial', 'removes the target side\'s screens for its own hit; later hits that turn still see them', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break'}),
  psychicfangs: E('partial', 'same as Brick Break', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break'}),
  ragingbull: E('partial', 'same as Brick Break', {where: 'turn/secondary#SCREEN_BREAKERS', test: 'cov:brick-break'}),
  taunt: E('partial', 'valued as a status (5); a slower status move of the target also fails; Encore is not applied in the turn', {where: 'turn/resolve#resolvePair', test: 'cov:taunt'}),
  yawn: E('partial', 'valued as a delayed sleep (18); the sleep itself and Chesto and Lum Berry answers apply, the turn it lands is not modelled', {where: 'turn/movedata#STATUS_VALUE', test: 'cov:yawn'}),
  allyswitch: E('deferred', 'does not swap slots', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  perishsong: E('deferred', 'perish count is not modelled', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  wish: E('partial', 'targets the user; heal next turn is not modelled', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class'}),
  substitute: E('partial', 'targets the user; the substitute (blocks status and most damage) is not modelled', {where: 'turn/movedata#SELF_MOVES', test: 'cov:target-class'}),
  haze: E('partial', 'targets the field; the stage reset is not modelled', {where: 'turn/movedata#FIELD_MOVES', test: 'cov:target-class'}),
  // Variable-power moves the calc computes from weight or speed (the probe checks damage > 0)
  lowkick: E('calc', 'power from the target\'s weight'),
  heavyslam: E('calc', 'power from the weight ratio'),
  grassknot: E('calc', 'power from the target\'s weight'),
  gyroball: E('calc', 'power from the Speed ratio'),
  // Fixed and one-hit-KO damage: the calc returns 0
  fissure: E('deferred', 'one-hit KO; the calc returns 0', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  horndrill: E('deferred', 'one-hit KO; the calc returns 0', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  guillotine: E('deferred', 'one-hit KO; the calc returns 0', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  sheercold: E('deferred', 'one-hit KO; the calc returns 0', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
  superfang: E('deferred', 'halves the target\'s HP; the calc returns 0', {milestone: 'M8+', reason: 'weight below the 0.005 gate'}),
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
