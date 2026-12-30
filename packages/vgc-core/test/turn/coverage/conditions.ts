import {E, compose, gap} from './build';
import {CONDITION_IDS} from './universe';
import type {Entry} from './types';

const FIELD = {where: 'state/select#toFieldState', test: 'cov:field-setter'};

/**
 * Statuses, volatiles, weather, terrain, field and side conditions. Champions values are in `sim-mechanics.json`
 * (`conditions`): full paralysis 1/8, sleep 1 to 2 turns (sample [2,3,3]), freeze thaw 1/4 with a forced thaw on the
 * 3rd turn, confusion self-hit 33/100, burn 1/16, poison 1/8, toxic stage/16, sand 1/16, no snow chip.
 */
export const CONDITION_HAND: Record<string, Entry> = {
  brn: E('partial', 'the calc halves physical damage; chip damage and Guts or Flare Boost are not modelled (A5)'),
  par: E('partial', 'Speed is halved (effectiveSpeed); the 1/8 full-paralysis chance is not in P(acts) (A4)', {where: 'calc/speed#effectiveSpeed', test: 'cov:speed-abilities'}),
  psn: gap('A5', 'chip damage 1/8 is not modelled'),
  tox: gap('A5', 'chip damage stage/16 is not modelled'),
  slp: gap('A4', 'a sleeping opponent is still scored as attacking'),
  frz: gap('A4', 'a frozen opponent is still scored as attacking'),
  taunt: gap('A4', 'no volatile state; Taunt is valued as status only'),
  encore: gap('A4', 'no volatile state; Encore is valued as status only'),
  confusion: gap('A4', 'no volatile state; the 33% self-hit is not modelled'),
  substitute: gap('A11', 'no volatile state'),
  perish: gap('A4', 'no volatile state'),
  leechseed: gap('A5', 'no volatile state'),
  sleepTurns: gap('A4', 'no sleep counter in the state'),
  disable: gap('A4', 'no volatile state'),
  yawn: gap('A11', 'no volatile state'),
  torment: gap('A11', 'no volatile state'),
  imprison: gap('A11', 'no volatile state'),
  flinch: E('partial', 'Fake Out flinch only; other flinch moves are not modelled', {where: 'turn/resolve#resolvePair', test: 'cov:fake-out'}),
  commanding: E('handled', 'a commanding Tatsugiri cannot act or be hit', {where: 'turn/actions#isCommanding', test: 'cov:commander'}),
  Sun: E('handled', 'the calc applies the damage change; setters and Mega Sol are in the resolver', FIELD),
  Rain: E('handled', 'the calc applies the damage change; setters are in the resolver', FIELD),
  Sand: E('partial', 'the calc applies damage and the Rock Special Defense boost; the 1/16 chip is not modelled (A5)', FIELD),
  Snow: E('handled', 'the calc applies the Ice Defense boost; Champions has no snow chip', FIELD),
  Electric: E('partial', 'the calc applies the damage boost; the sleep block is not modelled (A4)', FIELD),
  Grassy: E('partial', 'the calc applies the damage boost; the 1/16 heal is not modelled (A5)', FIELD),
  Psychic: E('handled', 'damage boost, and priority moves against grounded foes fail', FIELD),
  Misty: E('partial', 'the calc halves Dragon damage; the status block is not modelled (A4)', FIELD),
  trickRoom: E('handled', 'reverses the order', {where: 'turn/order#orderCtx', test: 'cov:trick-room'}),
  gravity: gap('A12', 'FieldState has no gravity flag'),
  magicRoom: gap('A12', 'FieldState has no Magic Room flag'),
  wonderRoom: gap('A12', 'FieldState has no Wonder Room flag'),
  tailwind: E('handled', 'doubles Speed for its side; turnsLeft is stored', {where: 'calc/speed#effectiveSpeed', test: 'cov:tailwind-speed'}),
  reflect: E('partial', 'passed to the calc when up; setting it is valued at 0 (A11)', {where: 'state/select#toFieldState'}),
  lightScreen: E('partial', 'passed to the calc when up; setting it is valued at 0 (A11)', {where: 'state/select#toFieldState'}),
  auroraVeil: E('partial', 'passed to the calc when up; setting it is valued at 0 (A11)', {where: 'state/select#toFieldState'}),
  safeguard: gap('A11', 'status protection is not modelled'),
  wideGuard: E('handled', 'blocks spread moves', {where: 'turn/movedata#GUARDS', test: 'cov:wide-guard'}),
  quickGuard: E('handled', 'blocks priority moves', {where: 'turn/movedata#GUARDS', test: 'cov:quick-guard'}),
};
export const CONDITIONS = compose('move', CONDITION_IDS, {}, CONDITION_HAND);
