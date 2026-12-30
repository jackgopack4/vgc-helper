import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import * as T from '../../../src/turn/movedata';
import * as actions from '../../../src/turn/actions';
import * as order from '../../../src/turn/order';
import * as resolve from '../../../src/turn/resolve';
import * as table from '../../../src/turn/table';
import * as build from '../../../src/calc/build';
import * as speed from '../../../src/calc/speed';
import * as select from '../../../src/state/select';
import * as reducer from '../../../src/state/reducer';
import * as status from '../../../src/turn/status';
import * as residual from '../../../src/turn/residual';
import * as itemfx from '../../../src/turn/itemfx';
import * as hazards from '../../../src/turn/hazards';
import * as selffx from '../../../src/turn/selffx';
import * as pivot from '../../../src/turn/pivot';
import * as abilityfx from '../../../src/turn/abilityfx';
import * as secondary from '../../../src/turn/secondary';
import * as accuracyGen from '../../../src/turn/accuracy.gen';
import {ABILITY_HAND, ABILITIES} from './abilities';
import {CONDITIONS, CONDITION_HAND} from './conditions';
import {ITEMS, ITEM_HAND} from './items';
import {MOVES, MOVE_HAND} from './moves';
import {SPECIES, SPECIES_HAND} from './species';
import {allRows, gateFailure} from './index';
import {buildReport} from './report';
import {ABILITY_IDS, CONDITION_IDS, ITEM_IDS, LEGAL_SPECIES, MOVE_IDS} from './universe';
import {GAP_GATE, toId, type Entry} from './types';
import {suggest} from './classify';
import {speciesCarry, TOTAL_USAGE, weightOf, weights} from './weights';
import usageJson from '../../../data/usage-regmc.json';
import AUTO_IDS from './auto-ids.json';

const MODULES: Record<string, Record<string, unknown>> = {
  'turn/movedata': T, 'turn/accuracy.gen': accuracyGen, 'turn/status': status, 'turn/residual': residual, 'turn/itemfx': itemfx, 'state/reducer': reducer, 'turn/actions': actions, 'turn/order': order, 'turn/resolve': resolve, 'turn/table': table, 'turn/pivot': pivot, 'turn/abilityfx': abilityfx, 'turn/secondary': secondary, 'turn/hazards': hazards, 'turn/selffx': selffx,
  'calc/build': build, 'calc/speed': speed, 'state/select': select,
};

const testText = (() => {
  const root = join(__dirname, '..', '..');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.test.ts')) files.push(p);
    }
  };
  walk(root);
  return files.map(f => readFileSync(f, 'utf8'));
})();
const hasTag = (tag: string) => testText.some(t => new RegExp(`\\bit\\((['"\`])[^'"\`\\n]*${tag.replace(/[-:]/g, '\\$&')}(?![\\w-])`).test(t));

const keysOf = (r: Record<string, unknown>) => Object.keys(r).sort();

describe('coverage registry: completeness (M7b A2)', () => {
  it('has exactly one entry per legal ability, gen 0 item, gen 0 move and condition', () => {
    expect(keysOf(ABILITIES)).toEqual([...ABILITY_IDS].sort());
    expect(keysOf(ITEMS)).toEqual([...ITEM_IDS].sort());
    expect(keysOf(MOVES)).toEqual([...MOVE_IDS].sort());
    expect(keysOf(CONDITIONS)).toEqual([...CONDITION_IDS].sort());
  });

  it('every hand entry names something in the universe', () => {
    const stray = (hand: Record<string, Entry>, ids: string[]) => Object.keys(hand).filter(k => !ids.includes(k));
    expect({abilities: stray(ABILITY_HAND, ABILITY_IDS), items: stray(ITEM_HAND, ITEM_IDS), moves: stray(MOVE_HAND, MOVE_IDS), conditions: stray(CONDITION_HAND, CONDITION_IDS)})
      .toEqual({abilities: [], items: [], moves: [], conditions: []});
  });

  it('no gen 0 absentee (MISSING_IN_GEN0) has an entry', () => {
    expect(T.MISSING_IN_GEN0.moves.filter(m => m in MOVES)).toEqual([]);
    expect(T.MISSING_IN_GEN0.items.filter(m => m in ITEMS)).toEqual([]);
    expect(T.MISSING_IN_GEN0.abilities.filter(m => m in ABILITIES)).toEqual([]);
  });

  it('every species entry names a legal species', () => {
    expect(Object.keys(SPECIES).filter(s => !LEGAL_SPECIES.includes(s))).toEqual([]);
    expect(Object.keys(SPECIES_HAND).filter(s => !LEGAL_SPECIES.includes(s))).toEqual([]);
  });

  it('every legal Mega species has an entry', () => {
    expect(LEGAL_SPECIES.filter(s => /-Mega/.test(s) && !(s in SPECIES))).toEqual([]);
  });
});

describe('coverage registry: every movedata table name has an entry (M7b A2)', () => {
  const MOVE_TABLES = ['TARGET_DROP', 'STALL_MOVES', 'GUARD_MOVES', 'SELF_MOVES', 'SIDE_MOVES', 'FIELD_MOVES', 'ALLY_ONLY', 'ALLY_OPTIONAL', 'REDIRECT', 'GUARDS', 'SPEED_CONTROL', 'CHARGE_MOVES', 'SEMI_INVULNERABLE', 'WEATHER_ACCURACY', 'STATUS_VALUE', 'FIELD_MOVE_EFFECT', 'IGNORE_REDIRECT_MOVES', 'POWDER_MOVES'];
  const ABILITY_TABLES = ['HOSPITALITY', 'SHADOW_TAG', 'INTIMIDATE', 'INTIMIDATE_RESPONSE', 'FIELD_SETTERS', 'MEGA_SOL', 'FLINCH_IMMUNE', 'PRIORITY_BLOCKERS', 'REDIRECT_IMMUNE', 'POWDER_IMMUNE', 'BYPASS_PROTECT', 'PRANKSTER', 'GOOD_AS_GOLD', 'NO_GUARD', 'DRAW_ABILITY'];
  const names = (v: unknown): string[] => {
    if (v instanceof Set) return [...v] as string[];
    const rec = v as Record<string, unknown>;
    // DRAW_ABILITY maps a type to a set of abilities.
    if (Object.values(rec).every(x => x instanceof Set)) return Object.values(rec).flatMap(s => [...(s as Set<string>)]);
    return Object.keys(rec);
  };

  it('every exported table is classified here, so a new table cannot slip in', () => {
    const exported = Object.entries(T).filter(([, v]) => v instanceof Set || (typeof v === 'object' && v !== null)).map(([k]) => k).filter(k => k !== 'MISSING_IN_GEN0');
    expect(exported.sort()).toEqual([...MOVE_TABLES, ...ABILITY_TABLES].sort());
  });

  it('ACCURACY_PCT (generated): every move in gen 0 has an entry', () => {
    const missing = Object.keys(accuracyGen.ACCURACY_PCT).filter(id => MOVE_IDS.includes(id) && !MOVES[toId(id)]);
    expect(missing).toEqual([]);
  });

  for (const name of MOVE_TABLES) {
    it(`${name}: every move has an entry that is handled or partial`, () => {
      const missing: string[] = [];
      const weak: string[] = [];
      for (const n of names((T as Record<string, unknown>)[name])) {
        const id = toId(n);
        if (T.MISSING_IN_GEN0.moves.includes(id)) continue;
        const e = MOVES[id];
        if (!e) missing.push(id);
        else if (e.cover !== 'handled' && e.cover !== 'partial') weak.push(`${id}:${e.cover}`);
      }
      expect({missing, weak}).toEqual({missing: [], weak: []});
    });
  }
  for (const name of ABILITY_TABLES) {
    it(`${name}: every ability has a handled or partial entry`, () => {
      const bad: string[] = [];
      for (const n of names((T as Record<string, unknown>)[name])) {
        const id = toId(n);
        if (T.MISSING_IN_GEN0.abilities.includes(id)) continue;
        const e = ABILITIES[id];
        if (!e || (e.cover !== 'handled' && e.cover !== 'partial')) bad.push(`${id}:${e?.cover}`);
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('coverage registry: weights are carry rates (M7c C2)', () => {
  const species = (usageJson as unknown as {species: Record<string, {usage: number}>}).species;
  it('Sneasler Close Combat is carried by 0.996 of Sneasler, not a quarter of it', () => {
    expect(speciesCarry('move', 'Sneasler', 'closecombat')).toBeCloseTo(0.996, 3);
    expect(weightOf('move', 'closecombat')).toBeGreaterThanOrEqual(species.Sneasler.usage * 0.996 / TOTAL_USAGE - 1e-12);
  });
  it('the move weights sum to just under 4 (four slots) and the ability weights to 1', () => {
    const sum = [...weights('move').values()].reduce((a, b) => a + b, 0);
    // Four slots, minus the share the usage file leaves out (it keeps the top 8 moves) and the cap at 1 per species.
    expect(sum).toBeGreaterThan(3.6);
    expect(sum).toBeLessThan(4);
    expect([...weights('ability').values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
  });
});

describe('coverage registry: honesty (M7b A2)', () => {
  const rows = allRows();

  it('every handled entry has a `where` that exists and a `test` tag that appears in a test title', () => {
    const bad: string[] = [];
    for (const r of rows) {
      if (r.entry.cover !== 'handled' || r.kind === 'species' && !r.entry.test) continue;
      const {where, test} = r.entry;
      if (!where || !test) { bad.push(`${r.kind}:${r.id} lacks where or test`); continue; }
      const [mod, exp] = where.split('#');
      if (!MODULES[mod]) bad.push(`${r.kind}:${r.id} unknown module ${mod}`);
      else if (!(exp in MODULES[mod])) bad.push(`${r.kind}:${r.id} no export ${where}`);
      if (!hasTag(test)) bad.push(`${r.kind}:${r.id} no test titled ${test}`);
    }
    expect(bad).toEqual([]);
  });

  it('every partial at or above the gate names a real `where` and a `test` tag, and its note states the limit (M7c C2)', () => {
    const bad: string[] = [];
    for (const r of rows) {
      if (r.entry.cover !== 'partial' || r.weight < GAP_GATE || r.kind === 'species' || r.kind === 'condition') continue;
      const {where, test, note} = r.entry;
      if (!where || !test) bad.push(`${r.kind}:${r.id} lacks where or test`);
      if (note.length < 20) bad.push(`${r.kind}:${r.id} note too short to state a limit`);
    }
    expect(bad).toEqual([]);
  });

  it('every partial at or above the gate names a `limit` tag, and a test titled with it asserts the limit still holds (M7c C12a)', () => {
    const bad: string[] = [];
    for (const r of rows) {
      if (r.entry.cover !== 'partial' || r.weight < GAP_GATE || r.kind === 'species' || r.kind === 'condition') continue;
      const {limit} = r.entry;
      if (!limit) bad.push(`${r.kind}:${r.id} has no limit tag`);
      else if (!/^lim:[a-z0-9-]+$/.test(limit)) bad.push(`${r.kind}:${r.id} limit ${limit} is not a lim:<id> tag`);
      else if (!hasTag(limit)) bad.push(`${r.kind}:${r.id} no test titled ${limit}`);
    }
    expect(bad).toEqual([]);
  });

  it('a `limit` tag appears only on a partial or deferred entry, and names a real test (M7c C12a)', () => {
    const bad: string[] = [];
    for (const r of rows) {
      if (!r.entry.limit) continue;
      if (r.entry.cover !== 'partial' && r.entry.cover !== 'deferred') bad.push(`${r.kind}:${r.id} is ${r.entry.cover} but has a limit`);
      if (!hasTag(r.entry.limit)) bad.push(`${r.kind}:${r.id} no test titled ${r.entry.limit}`);
    }
    expect(bad).toEqual([]);
  });

  it('partial entries that name a `where` or `test` name real ones', () => {
    const bad: string[] = [];
    for (const r of rows) {
      const {where, test} = r.entry;
      if (r.entry.cover !== 'partial') continue;
      if (where) {
        const [mod, exp] = where.split('#');
        if (!MODULES[mod] || !(exp in MODULES[mod])) bad.push(`${r.kind}:${r.id} ${where}`);
      }
      if (test && !hasTag(test)) bad.push(`${r.kind}:${r.id} ${test}`);
    }
    expect(bad).toEqual([]);
  });

  it('deferred entries carry a milestone, a reason and the user decision (`agreed`)', () => {
    expect(rows.filter(r => r.entry.cover === 'deferred' && (!r.entry.milestone || !r.entry.reason || !r.entry.agreed)).map(r => r.id)).toEqual([]);
  });

  it('every gap names the step that closes it (`milestone`)', () => {
    expect(rows.filter(r => r.entry.cover === 'gap' && !r.entry.milestone).map(r => `${r.kind}:${r.id}`)).toEqual([]);
  });

  it('auto entries are the ones listed in auto-ids.json: a new calc name needs a hand entry or a line in that file (M7c C2)', () => {
    const auto: Record<string, string[]> = {};
    for (const r of rows) if (r.entry.auto) (auto[r.kind] ??= []).push(r.id);
    const allowed = AUTO_IDS as Record<string, string[]>;
    const extra = Object.entries(auto).flatMap(([k, ids]) => ids.filter(id => !(allowed[k] ?? []).includes(id)).map(id => `${k}:${id}`));
    expect(extra).toEqual([]);
    for (const [k, ids] of Object.entries(allowed)) expect(ids, k).toEqual([...ids].sort());
  });

  it('every hand entry that differs from the classifier has a note', () => {
    const diffs: string[] = [];
    const check = (kind: 'ability' | 'item' | 'move', hand: Record<string, Entry>) => {
      for (const [id, e] of Object.entries(hand)) {
        if (suggest(kind, id).cover === e.cover) continue;
        diffs.push(`${kind}:${id}`);
        expect(e.note.length, `${kind}:${id} differs from the classifier and needs a real note`).toBeGreaterThanOrEqual(20);
      }
    };
    check('ability', ABILITY_HAND);
    check('item', ITEM_HAND);
    check('move', MOVE_HAND);
    console.log(`[coverage] ${diffs.length} hand entries differ from the classifier's suggestion`);
  });
});

describe('coverage registry: gate and report (M7b A2, M7c C2)', () => {
  const failing = () => allRows().filter(r => gateFailure(r));

  // The honest gate (M7c C2): a gap, a deferred without `agreed`, or a partial that values nothing, at or above GAP_GATE.
  // On from C6: the last gated entry closed there (the plan had C9), and a test that is expected to fail cannot pass an empty list.
  it('no gated entry is a gap, a deferred without agreed, or a partial that values nothing', () => {
    expect(failing().map(r => `${r.kind}:${r.id} ${r.weight.toFixed(4)} ${gateFailure(r)}`)).toEqual([]);
  });

  it('logs the top gap and partial entries by weight', () => {
    const rows = allRows().filter(r => r.entry.cover === 'gap' || r.entry.cover === 'partial').sort((a, b) => b.weight - a.weight).slice(0, 30);
    console.log('[coverage] top 30 gap/partial\n' + rows.map(r => `  ${r.weight.toFixed(4)} ${r.entry.cover} ${r.kind}:${r.id} ${r.entry.milestone ?? ''} ${r.entry.note}`).join('\n'));
    const rs = allRows();
    console.log(`[coverage] ${rs.filter(r => r.entry.auto).length} of ${rs.length} entries are auto (classifier only); gate failures: ${failing().length}`);
  });

  it('builds a deterministic report', () => {
    expect(buildReport()).toBe(buildReport());
  });
});
