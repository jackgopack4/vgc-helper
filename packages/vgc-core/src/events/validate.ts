import type {BattleEvent} from './index';

export type ValidationResult = {ok: true; event: BattleEvent} | {ok: false; errors: string[]};

const SOURCES = ['cli', 'voice', 'vision', 'tap', 'replay'];
const SIDES = ['me', 'opp'];
const STATUSES = ['brn', 'par', 'psn', 'tox', 'slp', 'frz'];
const STATS = ['atk', 'def', 'spa', 'spd', 'spe'];
const VOLATILES = ['taunt', 'encore', 'disable', 'confusion', 'substitute', 'perish', 'leechseed', 'yawn', 'throatchop', 'imprison', 'torment', 'twoturn'];
const FIELD_KINDS = ['weather', 'terrain', 'trickroom', 'tailwind', 'reflect', 'lightscreen', 'auroraveil', 'gravity', 'magicroom', 'wonderroom', 'stealthrock', 'spikes', 'toxicspikes', 'stickyweb'];
const SIDED_FIELD_KINDS = ['tailwind', 'reflect', 'lightscreen', 'auroraveil', 'stealthrock', 'spikes', 'toxicspikes', 'stickyweb'];
/** Hazards that stack: the most layers each takes. */
const LAYERS: Record<string, number> = {spikes: 3, toxicspikes: 2};

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Runtime check for untrusted event objects (voice/vision output). Never throws. */
export function validateEvent(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null) return {ok: false, errors: ['event must be an object']};
  const e = input as Record<string, unknown>;
  if (!SOURCES.includes(e.source as string)) errors.push(`source must be one of ${SOURCES.join('|')}`);
  if (!isNum(e.confidence) || e.confidence < 0 || e.confidence > 1) errors.push('confidence must be a number in 0..1');
  const side = () => { if (!SIDES.includes(e.side as string)) errors.push('side must be me|opp'); };
  const species = () => { if (!isStr(e.species)) errors.push('species must be a non-empty string'); };

  switch (e.type) {
    case 'OpponentTeamSeen':
      if (!isStrArr(e.species) || e.species.length < 1 || e.species.length > 6) errors.push('species must be 1-6 names');
      break;
    case 'OpponentSheetSeen':
      if (!Array.isArray(e.sheets) || e.sheets.length < 1 || e.sheets.length > 6) { errors.push('sheets must be 1-6 entries'); break; }
      e.sheets.forEach((s: any, i: number) => {
        if (typeof s !== 'object' || s === null) { errors.push(`sheets[${i}] must be an object`); return; }
        if (!isStr(s.species)) errors.push(`sheets[${i}].species required`);
        if (!isStrArr(s.moves) || s.moves.length > 4) errors.push(`sheets[${i}].moves must be 0-4 names`);
        for (const k of ['ability', 'item', 'nature']) if (s[k] !== undefined && !isStr(s[k])) errors.push(`sheets[${i}].${k} must be a string`);
        for (const k of ['evs', 'ivs', 'statPoints']) if (k in s) errors.push(`sheets[${i}].${k} is not allowed: open sheets carry no stat points`);
      });
      break;
    case 'BroughtRevealed':
      side();
      if (!isStrArr(e.species) || e.species.length < 1 || e.species.length > 4) errors.push('species must be 1-4 names');
      break;
    case 'SwitchedIn':
      side(); species();
      if (e.slot !== undefined && e.slot !== 0 && e.slot !== 1) errors.push('slot must be 0 or 1');
      if (e.replaces !== undefined && !isStr(e.replaces)) errors.push('replaces must be a string');
      break;
    case 'MoveUsed':
      side(); species();
      if (!isStr(e.move)) errors.push('move must be a non-empty string');
      if (e.target !== undefined && !isStr(e.target)) errors.push('target must be a string');
      if (e.targetAlly !== undefined && typeof e.targetAlly !== 'boolean') errors.push('targetAlly must be a boolean');
      if (e.failed !== undefined && typeof e.failed !== 'boolean') errors.push('failed must be a boolean');
      break;
    case 'HpChanged':
      side(); species();
      if (!isNum(e.hpPct) || e.hpPct < 0 || e.hpPct > 100) errors.push('hpPct must be 0..100');
      if (e.hp !== undefined && (!isNum(e.hp) || e.hp < 0)) errors.push('hp must be a number >= 0');
      if (e.from !== undefined && !isStr(e.from)) errors.push('from must be a non-empty string');
      if (e.crit !== undefined && typeof e.crit !== 'boolean') errors.push('crit must be a boolean');
      break;
    case 'StatusChanged':
      side(); species();
      if (e.status !== null && !STATUSES.includes(e.status as string)) errors.push(`status must be null or ${STATUSES.join('|')}`);
      break;
    case 'StatChanged':
      side(); species();
      if (!STATS.includes(e.stat as string)) errors.push(`stat must be ${STATS.join('|')}`);
      if (!isNum(e.delta) || !Number.isInteger(e.delta) || e.delta < -6 || e.delta > 6 || e.delta === 0) errors.push('delta must be a non-zero integer in -6..6');
      break;
    case 'VolatileChanged':
      side(); species();
      if (!VOLATILES.includes(e.volatile as string)) { errors.push(`volatile must be ${VOLATILES.join('|')}`); break; }
      if (e.value === false) break;
      if (['encore', 'disable', 'twoturn'].includes(e.volatile as string)) {
        if (!isStr(e.value)) errors.push(`${String(e.volatile)} value must be a move name, or false to end it`);
      } else if (['confusion', 'leechseed', 'imprison', 'torment'].includes(e.volatile as string)) {
        if (e.value !== true) errors.push(`${String(e.volatile)} value must be true or false`);
      } else if (e.value !== true && !(isNum(e.value) && Number.isInteger(e.value) && e.value >= 0 && e.value <= 100)) {
        errors.push(`${String(e.volatile)} value must be true, false or an integer 0..100`);
      }
      break;
    case 'ItemRevealed':
      side(); species();
      if (!isStr(e.item)) errors.push('item must be a non-empty string');
      break;
    case 'AbilityRevealed':
      side(); species();
      if (!isStr(e.ability)) errors.push('ability must be a non-empty string');
      break;
    case 'FieldChanged':
      if (!FIELD_KINDS.includes(e.kind as string)) { errors.push(`kind must be ${FIELD_KINDS.join('|')}`); break; }
      if (e.kind === 'weather' || e.kind === 'terrain') {
        if (typeof e.value !== 'string') errors.push(`${e.kind} value must be a string (use "none" to clear)`);
      } else if (LAYERS[e.kind as string]) {
        const max = LAYERS[e.kind as string];
        if (!Number.isInteger(e.value) || (e.value as number) < 0 || (e.value as number) > max) errors.push(`${e.kind} value must be a layer count 0 to ${max}`);
      } else if (typeof e.value !== 'boolean') errors.push(`${e.kind} value must be boolean`);
      if (SIDED_FIELD_KINDS.includes(e.kind as string) && !SIDES.includes(e.side as string)) errors.push(`${e.kind} requires side me|opp`);
      if (e.by !== undefined && !(typeof e.by === 'object' && e.by !== null && SIDES.includes((e.by as Record<string, unknown>).side as string) && isStr((e.by as Record<string, unknown>).species))) errors.push('by must be {side, species}');
      break;
    case 'FormeChanged':
      side(); species();
      if (!isStr(e.forme)) errors.push('forme must be a non-empty string');
      break;
    case 'Fainted':
      side(); species();
      break;
    case 'Revived':
      side(); species();
      if (!isNum(e.hpPct) || e.hpPct <= 0 || e.hpPct > 100) errors.push('hpPct must be above 0, at most 100');
      if (e.hp !== undefined && (!isNum(e.hp) || e.hp <= 0)) errors.push('hp must be a number above 0');
      break;
    case 'TurnEnded':
      break;
    default:
      errors.push(`unknown event type: ${String(e.type)}`);
  }
  return errors.length ? {ok: false, errors} : {ok: true, event: input as BattleEvent};
}
