import {describe, it, expect} from 'vitest';
import {readdirSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {initBattle, step, ev, mySets, invariantProblems, type BattleState, type MonInference, type Candidate} from './helpers';

const dir = resolve(__dirname, '../../../../fixtures/inference');

type Check =
  | {idx: number; field: string; value: string | number; op: '>' | '<' | '>=' | '<=' | '=='; than: number | string}
  | {idx: number; flag: string}
  | {warning: string};
interface Fixture {
  description: string;
  opp: string[];
  sheets?: Record<string, unknown>[];
  events: Record<string, unknown>[];
  expect: Check[];
}

const fieldOf = (c: Candidate, f: string): string | number | undefined => {
  const m = /^sp([0-5])$/.exec(f);
  return m ? c.sp[Number(m[1])] : (c as unknown as Record<string, string | undefined>)[f];
};
const weight = (m: MonInference, f: string, v: string | number) => m.candidates.filter(c => fieldOf(c, f) === v).reduce((a, c) => a + c.w, 0);
const cmp = (a: number, op: string, b: number) => op === '>' ? a > b : op === '<' ? a < b : op === '>=' ? a >= b : op === '<=' ? a <= b : Math.abs(a - b) < 1e-9;

function replay(fx: Fixture) {
  let s: BattleState = initBattle({me: mySets, opp: fx.opp});
  const warnings: string[] = [];
  const apply = (e: Record<string, unknown>) => {
    const r = step(s, ev(e));
    if (!r.ok) throw new Error(`${String(e.type)}: ${r.error.code} ${r.error.message}`);
    s = r.state;
    warnings.push(...r.warnings.map(w => w.code));
  };
  if (fx.sheets) apply({type: 'OpponentSheetSeen', sheets: fx.sheets});
  const marks: Record<string, BattleState> = {};
  marks.start = s;
  for (const e of fx.events) {
    if (typeof e.checkpoint === 'string') marks[e.checkpoint] = s;
    else apply(e);
  }
  return {s, warnings, marks};
}

describe('inference fixtures', () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  it('finds the five fixtures', () => {
    expect(files).toEqual(['closed-scarf-outspeed.json', 'contradiction.json', 'item-clause-silent.json', 'mega-forme.json', 'open-sheet-spreads.json']);
  });
  for (const f of files) {
    const fx = JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as Fixture;
    it(`${f}: ${fx.description}`, () => {
      const {s, warnings, marks} = replay(fx);
      for (const m of s.inference!.opp) {
        expect(invariantProblems(m)).toEqual([]);
        expect(m.candidates.every(c => Number.isFinite(c.w))).toBe(true);
      }
      for (const c of fx.expect) {
        if ('warning' in c) { expect(warnings).toContain(c.warning); continue; }
        const mon = s.inference!.opp[c.idx];
        if ('flag' in c) { expect(mon.flags).toContain(c.flag); continue; }
        const got = weight(mon, c.field, c.value);
        const ref = typeof c.than === 'string' ? weight(marks[c.than.slice(1)].inference!.opp[c.idx], c.field, c.value) : c.than;
        expect(cmp(got, c.op, ref), `${c.field}=${c.value}: ${got} ${c.op} ${ref}`).toBe(true);
      }
    });
  }
});
