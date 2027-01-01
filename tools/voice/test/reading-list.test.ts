/** Every phrase of the reading test, checked against the replay turn it came from. */
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {LIST_VERSION, PHRASE_PROMPTS, type Prompt} from '../../../lens/Assets/Scripts/Test/reading-list';
import type {BattleEvent, SideId} from '../../../packages/vgc-core/src';
import {parseReplay} from '../../replay/parse';

const replays = resolve(__dirname, '../../../fixtures/replays');
const plain = (s: string | undefined): string => (s ?? '').replace(/-Mega(-[XYZ])?$/, '');
const GUARDS = ['Protect', 'Detect', 'Wide Guard', 'Quick Guard', 'Spiky Shield', 'King\'s Shield', 'Baneful Bunker'];

/** Why the replay turn does not bear the phrase out, or undefined when it does. */
function fault(p: Prompt): string | undefined {
  const m = /^ph-(\d+)-t(\d+)-/.exec(p.id)!;
  const log = readFileSync(join(replays, `gen9championsvgc2026regmdbo3-${m[1]}.log`), 'utf8');
  const r = parseReplay(log, {id: m[1]});
  const raw = log.split(`|turn|${m[2]}\n`)[1].split('|turn|')[0];
  const events = r.turns.find(t => t.n === Number(m[2]))!.events.p1View;
  const mine = r.sheets!.p1.sets.map(s => plain(s.species)), theirs = r.sheets!.p2.sets.map(s => plain(s.species));
  const slot = (kind: string) => p.slots.find(s => s.kind === kind);
  const rendered = p.slots.map(s => (s.their ? `their ${s.value}` : s.value)).join(' ');
  if (rendered !== p.text) return `the slots read "${rendered}"`;
  const actor = slot('actor')!, target = slot('target'), move = slot('move')?.value, word = slot('word')?.value;
  const number = slot('number')?.value, result = slot('result')?.value;
  for (const s of [actor, target]) {
    if (!s) continue;
    if (!p.species!.includes(s.value)) return `${s.value} is not among the candidates`;
    if (s.their && !(mine.includes(s.value) && theirs.includes(s.value))) return `"their" ${s.value}, but only one team has it`;
  }
  const side = (s: {value: string; their?: boolean}): SideId => (!s.their && mine.includes(s.value) ? 'me' : 'opp');
  const of = (e: BattleEvent, s: {value: string; their?: boolean}) => 'species' in e && typeof e.species === 'string'
    && plain(e.species) === s.value && 'side' in e && e.side === side(s);
  const has = (f: (e: BattleEvent) => boolean) => events.some(f);

  if (move) {
    const at = events.findIndex(e => e.type === 'MoveUsed' && of(e, actor) && e.move === move);
    const used = events[at];
    if (used?.type !== 'MoveUsed') return `${actor.value} did not use ${move}`;
    if (!target) return number || result ? 'a number or result with no target' : undefined;
    if (used.target !== undefined && plain(used.target) !== target.value) return `${move} was aimed at ${plain(used.target)}`;
    const next = events.findIndex((e, i) => i > at && e.type === 'MoveUsed');
    const hits = events.slice(at + 1, next < 0 ? events.length : next).filter(e => e.type === 'HpChanged' && of(e, target) && !e.from);
    if (used.target === undefined && !hits.length) return `${move} did not hit ${target.value}`;
    if (number && !hits.some(e => e.type === 'HpChanged' && String(Math.round(e.hpPct)) === number)) return `the hit did not leave ${target.value} at ${number}`;
    if (result === 'blocked' && (hits.length || !has(e => e.type === 'MoveUsed' && side(target) === e.side && GUARDS.includes(e.move)))) return 'nothing blocked it';
    return result && result !== 'blocked' ? `no check for "${result}"` : undefined;
  }
  if (word === 'in for') {
    if (has(e => e.type === 'SwitchedIn' && of(e, actor) && plain(e.replaces) === target!.value)) return undefined;
    // A refill after a faint names no one: the new Pokémon takes the position of the fainted one.
    const player = side(actor) === 'me' ? 'p1' : 'p2';
    const refill = [...raw.matchAll(new RegExp(`\\|faint\\|(${player}[ab]): ${target!.value}\n`, 'g'))]
      .some(f => raw.slice(f.index).includes(`|switch|${f[1]}: ${actor.value}|`));
    return refill ? undefined : 'no such switch';
  }
  if (word === 'down') return has(e => e.type === 'Fainted' && of(e, actor)) ? undefined : 'it did not faint';
  if (word === 'ability') return has(e => e.type === 'AbilityRevealed' && of(e, actor) && e.ability === slot('ability')!.value) ? undefined : 'no such ability shown';
  if (word === 'item') return has(e => e.type === 'ItemRevealed' && of(e, actor) && e.item === slot('item')!.value) ? undefined : 'no such item shown';
  if (word) return `no check for "${word}"`;
  const hp = events.filter(e => e.type === 'HpChanged' && of(e, actor)).pop();
  return hp?.type === 'HpChanged' && String(Math.round(hp.hpPct)) === number ? undefined : `${actor.value} did not end the turn at ${number}`;
}

describe('the reading list', () => {
  it('has 30 phrases that each match their replay turn', () => {
    expect(PHRASE_PROMPTS).toHaveLength(30);
    expect(PHRASE_PROMPTS.flatMap(p => { const f = fault(p); return f ? [`${p.id} "${p.text}": ${f}`] : []; })).toEqual([]);
  });
  it('has a new version since the phrases were corrected', () => {
    expect(LIST_VERSION).toBe(2);
  });
});
