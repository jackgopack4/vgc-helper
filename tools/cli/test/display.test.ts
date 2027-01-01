/** What the CLI shows (engine fixes step 6). */
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {board, describeState} from '../board';
import {createSession, turnOptions, type Session} from '../index';
import {analyze, likelyPlays, whatIf} from '../reasons';
import {advise, oppPolicy, parsePlay} from '../../../packages/vgc-core/src';
import type {Level} from '../../../packages/vgc-core/src/turn/types';
import {rangeLines} from '../ranges';
import {resolveTurnConfig} from '../../../packages/vgc-core/src/turn/config';

const REPLAY = {ref: 'gen9championsvgc2026regmdbo3-2736801094', side: 'p1'} as const;

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'vgc-display-')); });
afterEach(() => { rmSync(dir, {recursive: true, force: true}); });

const replay = (): Session => createSession({profile: 'cli', json: false, cold: false}, {dataDir: dir, battle: 'r', replay: REPLAY});

describe('teams', () => {
  it('prints both open sheets with item, ability and moves', () => {
    const out = replay().handle('teams').join('\n');
    expect(out).toMatch(/my team:\n(.*\n)* {2}Farigiraf @ Sitrus Berry \| Armor Tail \| Ally Switch, Psychic, Helping Hand, Trick Room/);
    const opp = out.slice(out.indexOf('opp team:'));
    expect(opp.split('\n')).toHaveLength(7);
    expect(opp).toMatch(/Raichu @ Raichunite Y \| Lightning Rod \| .*Zap Cannon/);
  });
});

describe('ranges', () => {
  /** Turn 1 of the replay: my Farigiraf and Camerupt against Incineroar and Volcarona. */
  const pass = (slot: 0 | 1) => ({kind: 'pass' as const, slot});
  const theirs = [{kind: 'move' as const, slot: 0 as const, idx: 3, move: 'Flare Blitz', target: {kind: 'foe' as const, slot: 0 as const}}, pass(1)];

  it('puts the engine\'s average and KO chance beside a range, and marks a range they disagree with', () => {
    const state = replay().state!;
    const line = (taken: number, ko: number) => rangeLines(state, {key: '', actions: [pass(0), pass(1)]}, theirs,
      {dealt: [0, 0], koOpp: [0, 0], taken: [taken, 0], koMe: [ko, 0]})[0];
    const [lo, hi] = /(\d+)-(\d+)%/.exec(line(0, 0))!.slice(1).map(Number);
    const inside = Math.round((lo + hi) / 2);
    expect(line(inside, 0)).toContain(`| engine: ${inside}% avg, KO 0%`);
    expect(line(inside, 0)).not.toContain('before other effects');
    // A KO chance that the hit alone cannot have.
    expect(line(inside, 0.25)).toContain('KO 25% (range is before other effects)');
    expect(line(lo - 20, 0)).toContain('KO 0% (range is before other effects)');
  });

  it('counts an Intimidate that switches in', () => {
    const state = structuredClone(replay().state!);
    const bench = state.sides.me.team.findIndex(m => m.species === 'Incineroar');
    const line = (move: 'stays' | 'switches') => rangeLines(state, {key: '', actions: [pass(0),
      move === 'switches' ? {kind: 'switch', slot: 1, to: bench} : pass(1)]}, theirs)[0];
    const top = (l: string) => Number(/-(\d+)%/.exec(l)![1]);
    expect(top(line('switches'))).toBeLessThan(top(line('stays')));
  });

  it('why carries them on its range lines', () => {
    expect(replay().handle('why').join('\n')).toMatch(/→ \S+ \d+-\d+%.*\| engine: \d+% avg, KO/);
  });
});

describe('a KO range of zero', () => {
  it('is not printed, and stays in the JSON', () => {
    const s = createSession({profile: 'cli', json: true, cold: false}, {dataDir: dir, battle: 'j', replay: REPLAY});
    s.handle('goto 2');
    const j = JSON.parse(s.handle('advise')[0]);
    const zero = (j.advise.top as {parts: {koPct: [number, number] | null}[]}[]).flatMap(r => r.parts).filter(p => p.koPct?.[1] === 0);
    expect(zero.length).toBeGreaterThan(0);
    expect((j.output as string[]).join('\n')).not.toMatch(/\(KO 0%\)/);
    // A range that says something is still printed.
    s.handle('goto 4');
    expect((JSON.parse(s.handle('advise')[0]).output as string[]).join('\n')).toMatch(/\(KO ([1-9]|0-[1-9])/);
  });
});

describe('names', () => {
  const cfg = resolveTurnConfig(turnOptions({profile: 'cli', json: false, cold: false})).config;

  it('names the item that is used up', () => {
    const state = structuredClone(replay().state!);
    const mon = state.sides.me.team.find(m => m.species === 'Incineroar')!;
    mon.revealed.itemConsumed = true;
    for (const out of [describeState(state, cfg), board(state)]) expect(out.join('\n')).toContain('White Herb used');
  });

  it('shows the Mega forme\'s ability', () => {
    const state = structuredClone(replay().state!);
    state.sides.me.team.find(m => m.species === 'Camerupt')!.form = 'Camerupt-Mega';
    const line = describeState(state, cfg).find(l => l.startsWith('me: Camerupt-Mega'));
    expect(line).toContain('ability Sheer Force');
  });

  it('says `opp` for a species that both teams have', () => {
    const s = replay();
    const advice = s.handle('why').join('\n');
    expect(advice).toContain('opp Incineroar: Throat Chop → Farigiraf');
    expect(advice).not.toMatch(/Volcarona: .*opp Volcarona|opp Volcarona/);
    const next = s.handle('next').join('\n');
    expect(next).toMatch(/they did: .*opp Incineroar/);
  });
});

describe('messages', () => {
  it('says that Throat Chop is why a sound move is refused', () => {
    const state = structuredClone(replay().state!);
    const slot = state.sides.me.team.findIndex(m => m.species === 'Sylveon');
    state.sides.me.actives = [slot, state.sides.me.actives[1]];
    Object.assign(state.sides.me.team[slot], {active: true, slot: 0, turnsActive: 1, volatiles: {...state.sides.me.team[slot].volatiles, throatChop: 1}});
    const opts = turnOptions({profile: 'cli', json: false, cold: false});
    const play = parsePlay(state, 'Sylveon Hyper Voice');
    expect(play.ok).toBe(true);
    if (!play.ok) return;
    const w = whatIf(state, play.play, advise(state, {...opts, keepOutcomes: true}), opts);
    expect(w.ok ? '' : w.message).toContain('Throat Chop');
  });

  it('says why an action is missing', () => {
    // Turn 5 of this replay: one of my Pokémon could not act.
    const s = replay();
    const seen: string[] = [];
    for (let n = 1; n <= 20 && !s.handle('next').join('\n').startsWith('! '); n++) seen.push(...s.handle('report'));
    expect(seen.join('\n')).toMatch(/no action \((fainted before it could act|fully paralyzed|flinched)\)/);
  });

  it('says that the replay is over, not that nobody is on the field', () => {
    const s = replay();
    s.handle('goto 99');
    for (const line of ['why', 'advise']) expect(s.handle(line).join('\n')).toMatch(/^! the replay is over/);
  });
});

describe('--level worst', () => {
  it('lists the likely plays with the chances `why` shows: those of the worst level, from the full list', () => {
    const state = replay().state!;
    const opts = turnOptions({profile: 'cli', level: 'worst', json: false, cold: false});
    const result = advise(state, {...opts, keepOutcomes: true});
    const i = result.outcomes!.joints.findIndex(j => j.key === result.ranked[0].key);
    const [worst] = (Object.entries(result.top[0].evByLevel) as [Level, number][]).sort((a, b) => a[1] - b[1])[0];
    const full = new Map(oppPolicy(state, worst, resolveTurnConfig(opts).config).full.map(e => [e.joint.key, e.p]));
    const {all} = analyze(state, result, i, opts);
    const keys = result.outcomes!.oppKeys.filter(k => (result.outcomes!.dists[worst] ?? []).some(e => e.joint.key === k));
    expect(all.map(x => x.p)).toEqual(keys.map(k => full.get(k)));
    const likely = likelyPlays(state, result, opts);
    expect(likely.length).toBeGreaterThan(0);
    for (const l of likely) expect(l.p).toBeGreaterThanOrEqual(Math.max(0, ...all.filter(x => x.text === l.text).map(x => x.p)) - 1e-9);
  });
});
