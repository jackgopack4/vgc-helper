import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {mergeOverride, parseAbility, parseMove, renderAccuracyModule, type SimMechanics} from '../extract-sim-data';

const move = (extra: string) => `\t\tnum: 1,\n\t\taccuracy: 100,\n\t\tbasePower: 80,\n${extra}\t\ttarget: "normal",\n`;
const BASE = move('\t\tflags: { protect: 1, mirror: 1, contact: 1 },\n\t\tpriority: 1,\n\t\tsecondary: { chance: 10, status: \'brn\' },\n');

describe('mergeOverride (M7c C1): a Champions override changes only the fields its body declares', () => {
  const base = parseMove(BASE);

  it('keeps the base flags when the override body has no flags block', () => {
    const body = '\t\tinherit: true,\n\t\taccuracy: 95,\n';
    const merged = mergeOverride('moves', base, parseMove(body), body);
    expect(merged.flags).toEqual(['contact', 'mirror', 'protect']);
    expect(merged.accuracy).toBe(95);
    expect(merged.priority).toBe(1);
    expect(merged.secondary).toEqual(base.secondary);
  });

  it('replaces the flags when the override body has a flags block', () => {
    const body = '\t\tinherit: true,\n\t\tflags: { protect: 1 },\n';
    expect(mergeOverride('moves', base, parseMove(body), body).flags).toEqual(['protect']);
  });

  it('replaces the secondary when the override declares one, and drops it when it declares none', () => {
    const swap = '\t\tinherit: true,\n\t\tsecondary: {\n\t\t\tchance: 20,\n\t\t\tvolatileStatus: \'flinch\',\n\t\t},\n';
    expect(mergeOverride('moves', base, parseMove(swap), swap).secondary).toEqual([{chance: 20, volatileStatus: 'flinch'}]);
    const none = '\t\tinherit: true,\n\t\tsecondary: null,\n';
    expect(mergeOverride('moves', base, parseMove(none), none).secondary).toBeUndefined();
  });

  it('never ends with fewer flags than the base unless the override declares flags (generic loop)', () => {
    const bodies = ['\t\tinherit: true,\n\t\tbasePower: 70,\n', '\t\tinherit: true,\n\t\tpriority: 0,\n', '\t\tinherit: true,\n\t\tisNonstandard: "Past",\n'];
    for (const body of bodies) {
      const merged = mergeOverride('moves', base, parseMove(body), body);
      expect(merged.flags, body).toEqual(base.flags);
    }
  });

  it('a non-inherit override replaces the entry', () => {
    const body = '\t\tflags: { snatch: 1 },\n';
    expect(mergeOverride('moves', base, parseMove(body), body).flags).toEqual(['snatch']);
  });

  it('keeps ability flags the same way', () => {
    const b = parseAbility('\t\tonModifyAtk(atk) {},\n\t\tflags: { breakable: 1 },\n');
    const body = '\t\tinherit: true,\n\t\tonModifyDef(def) {},\n';
    const merged = mergeOverride('abilities', b, parseAbility(body), body);
    expect(merged.flags).toEqual(['breakable']);
    expect(merged.hooks).toEqual(['onModifyAtk', 'onModifyDef']);
  });
});

describe('accuracy.gen.ts (M7c C1)', () => {
  const root = join(__dirname, '..', '..', 'packages', 'vgc-core');
  it('is exactly what `npm run extract:sim` writes from the committed data', () => {
    const mech = JSON.parse(readFileSync(join(root, 'data', 'sim-mechanics.json'), 'utf8')) as SimMechanics;
    expect(readFileSync(join(root, 'src', 'turn', 'accuracy.gen.ts'), 'utf8')).toBe(renderAccuracyModule(mech));
  });
});
