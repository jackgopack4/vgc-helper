import {E, compose, gap} from './build';
import {CONDITION_IDS} from './universe';
import type {Entry} from './types';

const FIELD = {where: 'state/select#toFieldState', test: 'cov:field-setter'};

/**
 * Statuses, volatiles, weather, terrain, field and side conditions. Champions values are in `sim-mechanics.json`
 * (`conditions`): full paralysis 1/8, sleep 2 to 3 turns (Champions sample [2,3,3], champions/conditions.ts:11-30), freeze thaw 1/4 with a forced thaw on the
 * 3rd turn, confusion self-hit 33/100, burn 1/16, poison 1/8, toxic stage/16, sand 1/16, no snow chip.
 */
export const CONDITION_HAND: Record<string, Entry> = {
  brn: E('partial', 'the calc halves physical damage; 1/16 chip (Heatproof halves) is valued; Guts and Flare Boost are not modelled', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  par: E('handled', 'Speed is halved (effectiveSpeed) and P(acts) loses the Champions 1/8 full-paralysis chance', {where: 'turn/status#statusActs', test: 'cov:par-acts'}),
  psn: E('handled', 'chip 1/8 each turn; Poison Heal heals instead; Magic Guard blocks', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  tox: E('handled', 'chip stage/16, the stage counted by toxicTurns', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  slp: E('handled', 'P(acts) follows the Champions sleep rule (2, 3 or 3 tries); Sleep Talk and Snore work asleep; Early Bird counts double', {where: 'turn/status#statusActs', test: 'cov:sleep-acts'}),
  frz: E('handled', 'P(acts) follows 1/4 thaw per try and a forced thaw on the third; thawing moves always work', {where: 'turn/status#statusActs', test: 'cov:freeze-acts'}),
  taunt: E('partial', 'tracked state removes status moves from my actions and the opponent policy; a Taunt cast this turn makes a slower target\'s status move fail (see the move entry), but it does not change the later turns\' legal set until the event arrives', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  encore: E('partial', 'tracked state locks my actions and the opponent policy to the encored move; Encore cast in this turn replaces a slower target\'s chosen move (see the move entry), but the locked move\'s own effect that turn is not added', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  confusion: E('handled', 'P(acts) loses the 33% self-hit (2 to 5 tries, the ending try does not roll); the self-hit damage and KO are counted on the actor\'s own slot', {where: 'turn/status#confusionHit', test: 'cov:confusion-acts'}),
  substitute: E('partial', 'a standing or new Substitute absorbs damage and blocks status and secondary effects; sound moves and Infiltrator pass; contact effects of the holder still apply', {where: 'turn/resolve#resolvePair', test: 'cov:substitute'}),
  perish: E('handled', 'the count is tracked and ticks each turn; the faint at count 1 is valued at turn end (cov:perish-end); Perish Song is valued by whether each mon can leave (see the move entry)', {where: 'state/reducer#apply', test: 'cov:volatile-state'}),
  leechseed: E('handled', '1/8 chip to the seeded mon, the same amount healed to the seeder\'s slot (the mon that used Leech Seed just before the event; the first live foe slot when unknown)', {where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  sleepTurns: E('handled', 'counter in MonState.volatiles, started by StatusChanged and ticked at TurnEnded while on the field', {where: 'state/reducer#apply', test: 'cov:volatile-state'}),
  disable: E('partial', 'tracked state removes the disabled move from my actions and the opponent policy; Disable cast earlier this turn is not applied', {where: 'turn/actions#legalActions', test: 'cov:taunt-actions'}),
  torment: E('handled', 'tracked state removes the move used last from my actions and the opponent policy', {where: 'turn/actions#legalActions', test: 'cov:torment'}),
  imprison: E('handled', 'tracked state removes every move my imprisoning mon has from the opponent policy, and the moves of a foe\'s imprison revealed from my actions', {where: 'turn/actions#legalActions', test: 'cov:imprison'}),
  flinch: E('partial', 'Fake Out and the secondary flinch moves (SECONDARY): P(flinch) cancels the slower target\'s action this turn; a flinch is not carried into the next turn', {where: 'turn/resolve#resolvePair', test: 'cov:fake-out'}),
  commanding: E('handled', 'a commanding Tatsugiri cannot act or be hit', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Sun: E('handled', 'the calc applies the damage change; setters and Mega Sol are in the resolver', FIELD),
  Rain: E('handled', 'the calc applies the damage change; setters are in the resolver', FIELD),
  Sand: E('handled', 'the calc applies damage and the Rock Special Defense boost; 1/16 chip unless immune by type or ability', {...FIELD, where: 'turn/residual#SAND_IMMUNE_TYPES', test: 'cov:chip'}),
  Snow: E('handled', 'the calc applies the Ice Defense boost; Champions has no snow chip', FIELD),
  Electric: E('handled', 'the calc applies the damage boost; sleep moves are worth 0 on a grounded target', {where: 'turn/resolve#resolvePair', test: 'cov:terrain-status'}),
  Grassy: E('handled', 'the calc applies the damage boost; 1/16 heal for grounded mons', {...FIELD, where: 'turn/residual#RESIDUAL', test: 'cov:chip'}),
  Psychic: E('handled', 'damage boost, and priority moves against grounded foes fail', FIELD),
  Misty: E('handled', 'the calc halves Dragon damage; status moves are worth 0 on a grounded target', {where: 'turn/resolve#resolvePair', test: 'cov:terrain-status'}),
  trickRoom: E('handled', 'reverses the order; ending it is worth less as its turns run out', {where: 'turn/order#orderCtx', test: 'cov:trick-room'}),
  gravity: E('handled', 'the calc grounds everything under it; Flying and Levitate count as grounded for terrain checks; lasts 5 turns', {where: 'turn/order#isGrounded', test: 'cov:gravity'}),
  magicRoom: E('handled', 'the calc, the resolver and the speed in the order (calc/speed.ts:19) turn items off', {where: 'state/select#toFieldState', test: 'cov:magic-room'}),
  wonderRoom: E('handled', 'the calc swaps Defense and Special Defense', {where: 'state/select#toFieldState', test: 'cov:wonder-room'}),
  tailwind: E('handled', 'doubles Speed for its side; turnsLeft is stored', {where: 'calc/speed#effectiveSpeed', test: 'cov:tailwind-speed'}),
  reflect: E('partial', 'passed to the calc when up; setting it is worth a flat ValueWeights.screen for its later turns, whatever the foe\'s attackers are', {where: 'state/select#toFieldState'}),
  lightScreen: E('partial', 'passed to the calc when up; setting it is worth a flat ValueWeights.screen for its later turns, whatever the foe\'s attackers are', {where: 'state/select#toFieldState'}),
  auroraVeil: E('partial', 'passed to the calc when up; setting it is worth a flat ValueWeights.screen for its later turns, whatever the foe\'s attackers are', {where: 'state/select#toFieldState'}),
  safeguard: E('gap', 'status protection is not modelled', {milestone: 'M8+'}),
  wideGuard: E('handled', 'blocks spread moves', {where: 'turn/movedata#GUARDS', test: 'cov:wide-guard'}),
  quickGuard: E('handled', 'blocks priority moves', {where: 'turn/movedata#GUARDS', test: 'cov:quick-guard'}),
};
export const CONDITIONS = compose('move', CONDITION_IDS, {}, CONDITION_HAND);
