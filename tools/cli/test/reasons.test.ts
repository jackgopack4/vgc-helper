import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {advise, initBattle, observe, parseCommand, parsePlay, type BattleState} from '../../../packages/vgc-core/src';
import {revealedBring, OPTS as EVAL} from '../eval-replays';
import {createSession, type CliOptions, type Session} from '../index';
import {rangeLines} from '../ranges';
import {analyze, whatIf} from '../reasons';
import {parseReplay} from '../../replay/parse';

const root = resolve(__dirname, '../../..');
const paste = readFileSync(resolve(root, 'fixtures/pastes/valid-regmd.txt'), 'utf8');
const OPTS: CliOptions = {profile: 'cli', json: false, cold: true};

function session(opts: CliOptions = OPTS, ...extra: string[]): Session {
  const s = createSession(opts);
  for (const l of [`team ${paste}`, 'opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit', 'brought Whimsicott, Kingambit, Sneasler, Basculegion',
    'lead Whimsicott, Kingambit', 'opp lead Garchomp, Incineroar', ...extra]) { s.handle(l); expect(s.failed, l).toBe(false); }
  return s;
}
const json = (line: string, ...extra: string[]) => JSON.parse(session({...OPTS, json: true}, ...extra).handle(line)[0]);

describe('the chance times value over the opponent plays is the value of the choice', () => {
  const folder = resolve(root, 'fixtures/replays');
  const logs = ['gen9championsvgc2026regmdbo3-2736826645', 'gen9championsvgc2026regmdbo3-2736827105', 'gen9championsvgc2026regmdbo3-2736827708'];
  it.each(logs)('turn 2 of %s', id => {
    const r = parseReplay(readFileSync(resolve(folder, `${id}.log`), 'utf8'), {id});
    const sets = r.sheets!.p1.sets;
    let state: BattleState = initBattle({me: sets});
    const brought = {type: 'BroughtRevealed' as const, side: 'me' as const, species: revealedBring(r, 'p1').bring.map(i => sets[i].species), source: 'replay' as const, confidence: 1};
    for (const ev of [...r.turns[0].events.p1View, brought, ...r.turns[1].events.p1View]) {
      const o = observe(state, ev, EVAL);
      expect(o.ok).toBe(true);
      if (o.ok) state = o.state;
    }
    const result = advise(state, {...EVAL, keepOutcomes: true});
    expect(result.ranked.length).toBeGreaterThan(0);
    for (const rank of [0, 1, 2]) {
      const i = result.outcomes!.joints.findIndex(j => j.key === result.ranked[rank].key);
      expect(Math.abs(analyze(state, result, i, EVAL).ev - result.ranked[rank].ev)).toBeLessThan(0.05);
    }
  }, 30_000);
});

describe('advise, why and what if', () => {
  it('advise names the likely opponent plays with their chance', () => {
    const out = session().handle('advise');
    const at = out.indexOf('  likely from the opponent:');
    expect(at).toBeGreaterThan(0);
    const plays = out.slice(at + 1).filter(l => /^\s+\d+%/.test(l));
    expect(plays.length).toBeGreaterThanOrEqual(2);
    expect(plays.length).toBeLessThanOrEqual(3);
    expect(plays[0]).toMatch(/Garchomp: .*Incineroar: /);
    expect(json('advise').advise.oppPlays.length).toBe(plays.length);
  });

  it('why shows the plays, what they do and the worst one', () => {
    const out = session().handle('why').join('\n');
    expect(out).toMatch(/^why 1: Whimsicott: .* \| Kingambit: .* {3}EV [+-]/);
    expect(out).toMatch(/<- worst/);
    expect(out).toMatch(/you deal: .* \| {2}you take: /);
    const j = json('why 2').why;
    expect(j.rank).toBe(2);
    expect(Math.abs(j.evFromPlays - j.ev)).toBeLessThan(0.05);
    expect(j.plays.filter((p: {worst?: boolean}) => p.worst)).toHaveLength(1);
    expect(session().handle('why 9999')[0]).toMatch(/^! there are \d+ choices/);
    const worst = json('why', 'Whimsicott used Protect');
    expect(worst.why.plays.length).toBeLessThanOrEqual(5);
  });

  it('why gives each hit its damage range and knockout chance', () => {
    const out = session().handle('why').join('\n');
    expect(out).toMatch(/^ {12}\S.* → \S+ \d+-\d+%/m);
    expect(out).toMatch(/(OHKO|2HKO) (under )?\d+%/);
    const plays = json('why').why.plays as {ranges: string[]}[];
    expect(plays.some(p => p.ranges.length > 0)).toBe(true);
  });

  it('why shows no damage for a priority move that Armor Tail blocks', () => {
    const theirs = [{kind: 'move' as const, slot: 0 as const, idx: 1, move: 'Fake Out', target: {kind: 'foe' as const, slot: 1 as const}}, {kind: 'pass' as const, slot: 1 as const}] as const;
    const mine = {key: '', actions: [{kind: 'pass' as const, slot: 0 as const}, {kind: 'pass' as const, slot: 1 as const}] as const};
    const state = structuredClone(session().state!);
    expect(rangeLines(state, mine as never, theirs)).toHaveLength(1);
    state.sides.me.team[state.sides.me.actives[0]!].set!.ability = 'Armor Tail';
    expect(rangeLines(state, mine as never, theirs)).toHaveLength(0);
  });

  it('why shows no damage into Protect, or from a spread move into Wide Guard', () => {
    const state = session().state!;
    const hit = (move: string, kind: 'foe' | 'spreadFoes', guard?: string) => rangeLines(state, {key: '', actions: [
      {kind: 'pass', slot: 0}, guard ? {kind: 'move', slot: 1, move: guard, target: {kind: 'self'}} : {kind: 'pass', slot: 1},
    ]} as never, [{kind: 'move', slot: 0, idx: 0, move, target: kind === 'foe' ? {kind, slot: 1} : {kind}}, {kind: 'pass', slot: 1}] as never);
    expect(hit('Dragon Claw', 'foe')).toHaveLength(1);
    expect(hit('Dragon Claw', 'foe', 'Protect')).toHaveLength(0);
    expect(hit('Rock Slide', 'spreadFoes')).toHaveLength(2);
    expect(hit('Rock Slide', 'spreadFoes', 'Wide Guard')).toHaveLength(0);
  });

  it('why leaves a Pokémon flinched by Fake Out out of the combined hits', () => {
    const state = structuredClone(session().state!);
    state.sides.me.team[state.sides.me.actives[0]!].hpPct = 5;
    const theirs = [
      {kind: 'move', slot: 0, idx: 0, move: 'Rock Slide', target: {kind: 'foe', slot: 0}},
      {kind: 'move', slot: 1, idx: 1, move: 'Flare Blitz', target: {kind: 'foe', slot: 0}},
    ] as never;
    const lines = (move: string) => rangeLines(state, {key: '', actions: [
      {kind: 'pass', slot: 0}, {kind: 'move', slot: 1, move, target: {kind: 'foe', slot: 0}},
    ]} as never, theirs).join('\n');
    expect(lines('Sucker Punch')).toMatch(/both hits/);
    expect(lines('Fake Out')).toMatch(/Garchomp Rock Slide → .*, but Fake Out flinches Garchomp/);
    expect(lines('Fake Out')).not.toMatch(/both hits/);
  });

  it('why says how often an inaccurate move hits', () => {
    const lines = rangeLines(session().state!, {key: '', actions: [{kind: 'pass', slot: 0}, {kind: 'pass', slot: 1}]} as never,
      [{kind: 'move', slot: 0, idx: 0, move: 'Rock Slide', target: {kind: 'spreadFoes'}}, {kind: 'pass', slot: 1}] as never);
    expect(lines[0]).toMatch(/\(.*hits 95%\)$/);
  });

  it('why drops the miss chance once the attacker has No Guard, and says so while it may still get it', () => {
    const s = createSession(OPTS);
    for (const l of [`team ${paste}`, 'opp Raichu, Incineroar, Dragonite, Charizard, Staraptor, Kingambit', 'brought Whimsicott, Kingambit, Sneasler, Basculegion',
      'lead Whimsicott, Kingambit', 'opp lead Raichu, Incineroar']) { s.handle(l); expect(s.failed, l).toBe(false); }
    const line = () => rangeLines(s.state!, {key: '', actions: [{kind: 'pass', slot: 0}, {kind: 'pass', slot: 1}]} as never,
      [{kind: 'move', slot: 0, idx: 0, move: 'Focus Blast', target: {kind: 'foe', slot: 1}}, {kind: 'pass', slot: 1}] as never)[0];
    expect(line()).toMatch(/hits 70% unless Mega Evolved/);
    s.handle('opp Raichu mega y');
    expect(s.failed).toBe(false);
    expect(line()).not.toMatch(/hits/);
  });

  it('why lands a single-target hit where Ally Switch or Follow Me puts it', () => {
    const state = session().state!;
    const line = (move?: string) => rangeLines(state, {key: '', actions: [
      {kind: 'pass', slot: 0}, move ? {kind: 'move', slot: 1, move, target: {kind: 'self'}} : {kind: 'pass', slot: 1},
    ]} as never, [{kind: 'move', slot: 0, idx: 0, move: 'Dragon Claw', target: {kind: 'foe', slot: 1}}, {kind: 'pass', slot: 1}] as never)[0] ?? '';
    const other = (move: string) => rangeLines(state, {key: '', actions: [
      {kind: 'pass', slot: 0}, {kind: 'move', slot: 1, move, target: {kind: 'self'}},
    ]} as never, [{kind: 'move', slot: 0, idx: 0, move: 'Rock Slide', target: {kind: 'foe', slot: 0}}, {kind: 'pass', slot: 1}] as never)[0];
    expect(line()).toMatch(/→ Kingambit/);
    expect(line('Ally Switch')).not.toMatch(/→ Kingambit/);
    expect(other('Ally Switch')).toMatch(/→ Kingambit/);
    expect(other('Follow Me')).toMatch(/→ Kingambit/);
  });

  it('what if on the top choice gives rank 1 and the same value', () => {
    const s = session();
    const top = JSON.parse(session({...OPTS, json: true}).handle('advise')[0]).advise.top[0];
    const words = top.parts.map((p: {species: string; label: string; target: string | null}) => {
      const label = p.label.replace(' (Mega)', '');
      return label.startsWith('Switch to ') ? `${p.species} switch to ${label.slice(10)}` : `${p.species} ${label}${p.target && p.target !== 'both foes' ? ` ${p.target}` : ''}${p.label.includes('(Mega)') ? ' mega' : ''}`;
    }).join(', ');
    const out = s.handle(`what if ${words}`);
    expect(s.failed).toBe(false);
    expect(out[1]).toMatch(/^ {2}rank 1 of \d+, EV [+-]\d+\.\d: this is the best$/);
    const j = json(`what if ${words}`).whatIf;
    expect(j.rank).toBe(1);
    expect(j.ev).toBeCloseTo(top.ev, 1);
  });

  it('what if gives the rank and the difference from the best', () => {
    const s = session();
    const out = s.handle('what if Whimsicott Tailwind, Kingambit Sucker Punch Garchomp');
    expect(s.failed).toBe(false);
    expect(out[0]).toBe('what if: Whimsicott: Tailwind | Kingambit: Sucker Punch → Garchomp');
    expect(out[1]).toMatch(/rank \d+ of \d+, EV [+-]\d+\.\d: \d+\.\d below the best/);
    for (const l of ['what if whimsicott moonblast on incineroar', 'what if Kingambit switch to Sneasler', 'what if switch Sneasler', 'what if switch Sneasler in for Whimsicott']) {
      s.handle(l);
      expect(s.failed, l).toBe(false);
    }
  });

  it('an illegal play says why', () => {
    const s = session(OPTS, 'Whimsicott used Protect', 'end turn');
    const why = (l: string) => { const o = s.handle(l); expect(s.failed, l).toBe(true); return o.join(' '); };
    expect(why('what if Whimsicott Surf')).toMatch(/has no move "surf"/);
    expect(why('what if Sneasler Fake Out')).toMatch(/name one of your Pokémon on the field/);
    expect(why('what if Whimsicott switch to Kingambit')).toMatch(/already on the field/);
    expect(why('what if Whimsicott switch to Regidrago')).toMatch(/not brought/);
    expect(why('what if Kingambit switch to Sneasler, Whimsicott switch to Sneasler')).toMatch(/cannot be taken together/);
    const taunted = session(OPTS, 'Whimsicott taunted');
    taunted.handle('what if Whimsicott Tailwind');
    expect(taunted.failed).toBe(true);
    const out = session(OPTS, 'Whimsicott taunted').handle('what if Whimsicott Tailwind').join(' ');
    expect(out).toContain('Whimsicott is taunted');
    expect(parseCommand('what if Whimsicott Protect, Whimsicott Moonblast', session().state).warnings[0].message).toMatch(/twice/);
    expect(parsePlay(session().state!, '').ok).toBe(false);
  });

  it('a play that the caps skipped is searched again, and the answer says so', () => {
    const state = session().state!;
    const play = parsePlay(state, 'Whimsicott Tailwind, Kingambit Sucker Punch Garchomp');
    if (!play.ok) throw new Error(play.message);
    const opts = {profile: 'cli' as const};
    const full = advise(state, {...opts, keepOutcomes: true});
    const narrow = advise(state, {...opts, keepOutcomes: true, config: {search: {maxMyJoints: 2}}});
    expect(narrow.ranked).toHaveLength(2);
    const wide = whatIf(state, play.play, narrow, opts);
    const plainly = whatIf(state, play.play, full, opts);
    if (!wide.ok || !plainly.ok) throw new Error('not legal');
    expect(wide.answer.widened).toBe(true);
    expect(plainly.answer.widened).toBe(false);
    expect(wide.answer).toMatchObject({rank: plainly.answer.rank, ev: plainly.answer.ev});
  });
});
