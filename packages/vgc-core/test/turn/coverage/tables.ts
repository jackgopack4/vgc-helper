import {ACCURACY_PCT} from '../../../src/turn/accuracy.gen';
import * as T from '../../../src/turn/movedata';
import {autoMilestone} from './build';
import {suggest} from './classify';
import type {Cover, Entry} from './types';
import {toId} from './types';

/**
 * Entries that follow from the hand tables in `src/turn/movedata.ts`. A move or ability named in a table is modelled
 * by the code that reads that table; `test` is a `cov:` tag on a behaviour test. The hand maps override these.
 */
interface Rule {
  table: string;
  names: string[];
  cover: Cover;
  note: string;
  test: string | ((id: string) => string);
  /** The C-step that closes the limit stated in `note`. */
  milestone?: string;
  /** The `lim:<id>` tag of the test that asserts the limit in `note` (M7c C12a). */
  limit?: string;
}

const names = (s: ReadonlySet<string> | Record<string, unknown>): string[] => (s instanceof Set ? [...s] : Object.keys(s));
const rule = (table: string, src: ReadonlySet<string> | Record<string, unknown>, cover: Cover, note: string, test: Rule['test'], milestone?: string, limit?: string): Rule => ({table, names: names(src), cover, note, test, milestone, limit});

/** First rule wins for an id, so the specific tables come first. */
export const MOVE_RULES: Rule[] = [
  rule('SPEED_CONTROL', T.SPEED_CONTROL, 'handled', 'speed-control term in the value (Tailwind, Trick Room, speed drops, paralysis)', 'cov:speed-control'),
  rule('GUARDS', T.GUARDS, 'handled', 'blocks spread or priority moves', id => (id === 'wideguard' ? 'cov:wide-guard' : 'cov:quick-guard')),
  rule('STALL_MOVES', T.STALL_MOVES, 'handled', 'Protect chain 1, 1/3, 1/9', 'cov:protect'),
  rule('REDIRECT', T.REDIRECT, 'handled', 'draws single-target moves aimed at the partner', 'cov:redirect'),
  rule('IGNORE_REDIRECT_MOVES', T.IGNORE_REDIRECT_MOVES, 'handled', 'ignores redirection', 'cov:redirect'),
  rule('CHARGE_MOVES', T.CHARGE_MOVES, 'handled', 'deals nothing on the charge turn (sun and rain skip it); the strike comes next turn and is valued at `delayed`; a sun or rain move earlier in the same turn does not skip the charge', 'cov:charge'),
  rule('TARGET_DROP', T.TARGET_DROP, 'handled', 'drops the target by two stages in one stat, through its ability (Clear Body, Contrary, Defiant); Magic Bounce sends the drop back; the drop is valued as stage points', 'cov:target-drop'),
  rule('SEMI_INVULNERABLE', T.SEMI_INVULNERABLE, 'handled', 'the user cannot be hit from its charge turn until it strikes, except by the listed moves and through No Guard', 'cov:semi-invulnerable'),
  rule('STATUS_VALUE', T.STATUS_VALUE, 'partial', 'valued as a status in HP points (value.cure, value.leechSeed for Leech Seed) for later turns; Poison and Steel resist Toxic and Grass resists Leech Seed; a Sleep, Thunder Wave or Will-O-Wisp (and a secondary par, slp or brn) that lands before a slower target acts also cuts that target\'s damage this turn: sleep adds to forcedP, paralysis loses 1/8 of the moves, burn halves a Physical hit (not Facade). The mid-turn Speed drop from paralysis does not reorder the rest of the turn, Guts is not boosted, Safeguard is not read and Yawn is excluded', 'cov:status-value', undefined, 'lim:status-this-turn'),
  rule('FIELD_MOVE_EFFECT', T.FIELD_MOVE_EFFECT, 'partial', 'the weather or terrain it sets (Defog: the terrain it clears) reaches the later hits of the turn, weather accuracy and the end-of-turn residuals; fails when the same field is up; no value for the later turns of the field', 'cov:field-move'),
  rule('ALLY_ONLY', T.ALLY_ONLY, 'partial', 'targets the partner; the effect is not valued', 'cov:target-class', 'C5'),
  rule('ALLY_OPTIONAL', T.ALLY_OPTIONAL, 'partial', 'may target the partner; the effect is not valued', 'cov:target-class', 'C5'),
  rule('SIDE_MOVES', T.SIDE_MOVES, 'partial', 'targets the side; the effect is not valued', 'cov:target-class', 'C5'),
  rule('FIELD_MOVES', T.FIELD_MOVES, 'partial', 'targets the field; the effect is not valued', 'cov:target-class', 'C5'),
  rule('SELF_MOVES', T.SELF_MOVES, 'partial', 'targets the user; the effect is not valued', 'cov:target-class', 'C5'),
  rule('POWDER_MOVES', T.POWDER_MOVES, 'handled', 'fails against Grass types and Overcoat', 'cov:powder-immunity'),
];
/** Used only to check that every generated-accuracy move has an entry (its cover stays the classifier's, see `accuracyNote`). */
export const ACCURACY_IDS = names(ACCURACY_PCT);
export const accuracyNote = ' [accuracy from accuracy.gen]';

export const ABILITY_RULES: Rule[] = [
  rule('INTIMIDATE', T.INTIMIDATE, 'handled', 'switch-in and Mega Attack drop, mixed over the victim ability', 'cov:intimidate'),
  rule('INTIMIDATE_RESPONSE', T.INTIMIDATE_RESPONSE, 'handled', 'response to an Intimidate drop (INTIMIDATE_RESPONSE); Clear Body, White Smoke, Mirror Armor, Hyper Cutter, Contrary, Defiant and Competitive also answer Parting Shot, Charm and the secondary drops (secondary.ts dropResponse); Inner Focus, Scrappy and Oblivious answer Intimidate only', 'cov:intimidate-response'),
  rule('FIELD_SETTERS', T.FIELD_SETTERS, 'handled', 'weather or terrain on switch-in and Mega Evolution, both sides', 'cov:field-setter'),
  rule('PRANKSTER', T.PRANKSTER, 'handled', '+1 priority on status moves; fails against Dark-type foes', 'cov:prankster'),
  rule('GOOD_AS_GOLD', T.GOOD_AS_GOLD, 'handled', 'status moves aimed at the holder fail', 'cov:good-as-gold'),
  rule('NO_GUARD', T.NO_GUARD, 'handled', 'accuracy is 1 for moves of or at the holder', 'cov:no-guard'),
  rule('MEGA_SOL', T.MEGA_SOL, 'handled', 'the holder attacks as if sunny', 'cov:mega-sol'),
  rule('SHADOW_TAG', T.SHADOW_TAG, 'handled', 'removes switches (Ghost, Shed Shell and Shadow Tag exempt)', 'cov:shadow-tag'),
  rule('HOSPITALITY', T.HOSPITALITY, 'handled', 'ally heal of up to 25% on switch-in', 'cov:hospitality'),
  rule('FLINCH_IMMUNE', T.FLINCH_IMMUNE, 'handled', 'not flinched by Fake Out', 'cov:flinch-immune'),
  rule('PRIORITY_BLOCKERS', T.PRIORITY_BLOCKERS, 'handled', 'stops a priority move aimed at either mon of the side, with its flinch and damage; Mold Breaker skips it', 'cov:priority-blockers'),
  rule('REDIRECT_IMMUNE', T.REDIRECT_IMMUNE, 'handled', 'ignores redirection', 'cov:stalwart'),
  rule('POWDER_IMMUNE', T.POWDER_IMMUNE, 'handled', 'Rage Powder does not redirect the holder', 'cov:powder-immune'),
  rule('BYPASS_PROTECT', T.BYPASS_PROTECT, 'handled', 'contact moves go through protection at 1/4 damage', id => (id === 'unseenfist' ? 'cov:unseen-fist' : 'cov:piercing-drill')),
  rule('DRAW_ABILITY', Object.fromEntries(Object.values(T.DRAW_ABILITY).flatMap(s => [...s].map(n => [n, 1]))), 'handled', 'draws single-target moves of its type from either side', 'cov:draw-ability'),
];

const WHERE: Record<string, string> = {};
for (const r of [...MOVE_RULES, ...ABILITY_RULES]) WHERE[r.table] = `turn/movedata#${r.table}`;

export function derive(rules: Rule[]): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const r of rules) {
    for (const n of r.names) {
      const id = toId(n);
      if (out[id]) continue;
      out[id] = {cover: r.cover, note: r.note, where: WHERE[r.table], test: typeof r.test === 'string' ? r.test : r.test(id), ...(r.milestone ? {milestone: r.milestone} : {}), ...(r.limit ? {limit: r.limit} : {})};
    }
  }
  return out;
}

/** A move in the generated accuracy table keeps its classifier cover; the note says the accuracy is modelled. */
export function accuracyEntries(): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  for (const id of ACCURACY_IDS) {
    const s = suggest('move', toId(id));
    out[toId(id)] = {cover: s.cover, note: s.note + accuracyNote, where: 'turn/accuracy.gen#ACCURACY_PCT', test: 'cov:accuracy', auto: true, ...(s.cover === 'gap' ? {milestone: autoMilestone('move', s.note)} : {})};
  }
  return out;
}
