import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {COVERS} from './covers';
import {allRows, gateFailure} from './index';
import {GAP_GATE, toId} from './types';

/**
 * A `test` tag shared by several registry entries proves little unless each gated entry is named by a test with that tag
 * (M7c C2). An entity is named when its id appears in the title of a test that carries the tag, or in `COVERS[tag]`
 * (`covers.ts`), which `family.test.ts` asserts by looping. Entries the gate already flags are exempt: the C-step that closes
 * them gives them their own tag.
 */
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
const text = files.map(f => readFileSync(f, 'utf8')).join('\n');

/** tag -> normalised titles and covers lists that carry it. */
export function namedBy(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (tag: string, s: string) => out.set(tag, [...(out.get(tag) ?? []), toId(s)]);
  for (const m of text.matchAll(/\bit(?:\.fails)?\((['"`])((?:(?!\1)[^\n])*)\1/g)) {
    for (const t of m[2].match(/cov:[\w-]+/g) ?? []) add(t, m[2]);
  }
  for (const [tag, ids] of Object.entries(COVERS)) for (const id of ids) add(tag, id);
  return out;
}

describe('coverage registry: shared tags name each gated entity (M7c C2)', () => {
  it('every gated handled or partial entry whose tag is shared appears in a test title or in COVERS for that tag', () => {
    const rows = allRows().filter(r => r.entry.test && (r.entry.cover === 'handled' || r.entry.cover === 'partial') && r.weight >= GAP_GATE && r.kind !== 'species' && r.kind !== 'condition' && !gateFailure(r));
    const users = new Map<string, number>();
    for (const r of allRows()) if (r.entry.test) users.set(r.entry.test, (users.get(r.entry.test) ?? 0) + 1);
    const named = namedBy();
    const missing = rows
      .filter(r => (users.get(r.entry.test!) ?? 0) > 1)
      .filter(r => !(named.get(r.entry.test!) ?? []).some(t => t.includes(r.id)))
      .map(r => `${r.kind}:${r.id} (${r.weight.toFixed(4)}) ${r.entry.test}`);
    expect(missing).toEqual([]);
  });
});
