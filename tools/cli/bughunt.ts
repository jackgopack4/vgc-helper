/**
 * Automated replay drive: steps through replays turn by turn as a user would (`next`, `why`, `what if`) and checks the engine's
 * top choices against itself and against what the log shows happened next. Each finding is a lead to look at, not a proven bug.
 * Run with `npm run bughunt -- [--fetch N] [--logs dir] [--out dir] [--limit N] [--sheets open|closed]`. Logs and results stay in `tools/cli/out` (ignored).
 */
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
  advise, type BattleState, type JointAction, type ObservedMine, type SearchResult,
} from '../../packages/vgc-core/src';
import {parsePlay} from '../../packages/vgc-core/src/commands/play';
import {expectedDamage} from '../../packages/vgc-core/src/infer/query';
import {findMon} from '../../packages/vgc-core/src/state/reducer';
import {currentForme, toFieldState} from '../../packages/vgc-core/src/state/select';
import {megaFormeOf} from '../../packages/vgc-core/src/turn';
import {moveId} from '../../packages/vgc-core/src/turn/movedata';
import type {Level, OppAction, OppJointProb} from '../../packages/vgc-core/src/turn/types';
import {fetchReplays, rankRows, searchReplays, throttle} from '../replay/fetch';
import {parseReplay, type Player, type SheetMode, type SideSheet} from '../replay/parse';
import {detail, myText, whatIf} from './reasons';
import {createSession, turnOptions, type CliOptions} from './session';

export interface Finding {code: string; replay: string; side: Player; turn: number; detail: string}
type Add = (code: string, detail: string) => void;
type Slot = 0 | 1;

const FORMAT = 'gen9championsvgc2026regmdbo3';
const OPTS: CliOptions = {profile: 'cli', json: false, cold: false, hpRounding: 'floor'};
const SHOWN = 5;
const plain = (n: string): string => n.replace(/-Mega(-[XYZ])?$/, '');
const slotOf = (ident: string): {side: Player; slot: Slot; species: string} | undefined => {
  const m = /^(p[12])([ab]): (.+)$/.exec(ident);
  return m ? {side: m[1] as Player, slot: m[2] === 'a' ? 0 : 1, species: m[3]} : undefined;
};
const hpOf = (field: string): number | undefined => {
  if (/^0 fnt/.test(field)) return 0;
  const m = /^(\d+)\/(\d+)/.exec(field);
  return m ? (100 * Number(m[1])) / Number(m[2]) : undefined;
};

/** The lines of each turn, and the HP of every Pokémon (by `side:species`) at the start of it. */
export function turnLines(log: string): Map<number, {lines: string[][]; hp: Map<string, number>}> {
  const turns = new Map<number, {lines: string[][]; hp: Map<string, number>}>();
  const hp = new Map<string, number>();
  let open: string[][] | undefined;
  for (const l of log.split('\n')) {
    const p = l.split('|');
    if (p[1] === 'turn') { open = []; turns.set(Number(p[2]), {lines: open, hp: new Map(hp)}); continue; }
    open?.push(p);
    const at = slotOf(p[2] ?? '');
    const value = p[1] === 'switch' || p[1] === 'drag' ? p[4] : p[1] === '-damage' || p[1] === '-heal' ? p[3] : undefined;
    const now = value === undefined ? undefined : hpOf(value);
    if (at && now !== undefined) hp.set(`${at.side}:${at.species}`, now);
  }
  return turns;
}

/** Slots whose Pokémon an attack knocked out before the end-of-turn effects, as `side:slot`. */
export function attackFaints(lines: readonly string[][]): Set<string> {
  const out = new Set<string>(), hit = new Set<string>();
  for (const p of lines) {
    if (p[1] === 'upkeep') break;
    const at = slotOf(p[2] ?? '');
    if (!at) continue;
    const key = `${at.side}:${at.slot}`;
    if (p[1] === '-damage') { if (p.slice(4).some(x => x.startsWith('[from]'))) hit.delete(key); else hit.add(key); }
    else if (p[1] === 'faint' && hit.has(key)) out.add(key);
  }
  return out;
}

/** A turn whose outcome cannot be compared slot by slot: it turned on chance, or a swap moved the slot letters. */
export const unclear = (lines: readonly string[][]): boolean => lines.some(p => p[1] === '-crit' || p[1] === '-miss' || p[1] === 'cant' || p[1] === 'swap');

export interface LogHit {user: {side: Player; species: string}; move: string; target: {side: Player; species: string}; from: number; to: number; spread: boolean}

/** Direct hits whose damage the start-of-turn board can check: nothing before them in the turn changed the figures. */
export function checkableHits(lines: readonly string[][], hp: ReadonlyMap<string, number>): LogHit[] {
  const out: LogHit[] = [];
  const now = new Map(hp);
  const moved = new Set<string>();
  let stale = false;
  let cur: {user: {side: Player; species: string}; move: string; spread: boolean; hits: LogHit[]; bad: boolean} | undefined;
  const flush = (): void => { if (cur && !cur.bad) out.push(...cur.hits); cur = undefined; };
  for (const p of lines) {
    const kind = p[1];
    if (kind === 'upkeep') break;
    const at = slotOf(p[2] ?? '');
    const key = at ? `${at.side}:${at.species}` : '';
    // A faint changes Last Respects and Supreme Overlord for the rest of the turn.
    if (kind === 'faint') stale = true;
    if (kind === 'move' && at) {
      flush();
      const helped = moved.has('helpinghand');
      if (moveId(p[3] ?? '') === 'helpinghand') moved.add('helpinghand');
      cur = {user: at, move: p[3] ?? '', spread: p.slice(4).some(x => x.startsWith('[spread]')), hits: [], bad: stale || helped || moved.has(key)};
    } else if (kind === '-crit' || kind === '-hitcount') { if (cur) cur.bad = true; }
    else if (kind === '-damage' && at) {
      const to = hpOf(p[3] ?? ''), from = now.get(key);
      // A hit that stops at 1% met a Focus Sash or Sturdy.
      if (cur && !moved.has(key) && !(to !== undefined && to > 0 && to <= 1) && !p.slice(4).some(x => x.startsWith('[from]')) && to !== undefined && from !== undefined) {
        cur.hits.push({user: cur.user, move: cur.move, target: at, from, to, spread: cur.spread});
      }
      if (to !== undefined) now.set(key, to);
    } else if (kind === '-heal' && at) { const to = hpOf(p[3] ?? ''); if (to !== undefined) now.set(key, to); }
    else if ((kind === 'switch' || kind === 'drag') && at) { moved.add(key); const to = hpOf(p[4] ?? ''); if (to !== undefined) now.set(key, to); }
    else if (kind === 'detailschange' || kind === '-mega' || kind === '-formechange') moved.add(key);
    else if (['-boost', '-unboost', '-weather', '-fieldstart', '-fieldend', '-sidestart', '-sideend', '-status', '-terastallize'].includes(kind ?? '')) {
      if (!p.includes('[upkeep]')) stale = true;
    }
  }
  flush();
  return out;
}

const posteriorEntries = (r: SearchResult): {p: number; e: OppJointProb}[] =>
  (Object.entries(r.opponent.byLevel) as [Level, OppJointProb[]][]).flatMap(([l, list]) => list.map(e => ({p: r.opponent.posterior[l] * e.p, e})));

const oppMatches = (o: ObservedMine, a: OppAction): boolean => {
  if (o.kind === 'switch') return a.kind === 'switch';
  if (a.kind !== 'move' || moveId(a.move) !== moveId(o.move)) return false;
  return !o.target || o.target.kind !== 'foe' || (a.target.kind === 'foe' && a.target.slot === o.target.slot);
};

const nameAt = (s: BattleState, side: 'me' | 'opp', slot: Slot): string => {
  const i = s.sides[side].actives[slot];
  return i === null || i === undefined ? '(empty)' : plain(currentForme(s.sides[side].team[i]));
};

/** The joint as a user would type it after `what if`. */
export function playText(s: BattleState, j: JointAction): string {
  return j.actions.flatMap(a => {
    if (a.kind === 'pass') return [];
    const who = nameAt(s, 'me', a.slot);
    if (a.kind === 'switch') return [`${who} switch to ${plain(s.sides.me.team[a.to].species)}`];
    const t = a.target;
    const at = t.kind === 'foe' ? ` opp ${nameAt(s, 'opp', t.slot)}` : t.kind === 'ally' ? ' ally' : '';
    return [`${who} ${a.move}${a.mega ? ' mega' : ''}${at}`];
  }).join(', ');
}

/** A range line says more about a target than the engine's own figure for the same pair allows. */
export function rangeConflicts(lines: readonly string[], dealt: readonly {name: string; pct: number; ko: number}[], taken: typeof dealt): string[] {
  const out: string[] = [];
  for (const l of lines) {
    // The CLI itself marks a range that the turn changes, so only an unmarked disagreement is news.
    if (l.includes('(range is before other effects)')) continue;
    const m = /^(.+?) → (.+?) (\d+)-(\d+)%(?: \(([^)]*)\))?(?: \| engine: .*)?$/.exec(l);
    if (!m) continue;
    const [, who, target, lo, , notes = ''] = m;
    const known = [...dealt, ...taken].filter(h => h.name === target);
    // An attacker that may be knocked out first, and an Encore that changes its move, are outside the ranges on purpose.
    if ([...dealt, ...taken].some(h => who.startsWith(`${h.name} `) && h.ko >= 5)) continue;
    if (!known.length) out.push(`range "${l}" but the engine shows no damage to ${target} at all`);
    else if (/OHKO 100%/.test(notes) && !/hits/.test(notes) && known.every(h => h.ko <= 5)) {
      out.push(`range "${l}" is a sure knockout but the engine gives ${target} KO ${Math.max(...known.map(h => h.ko))}% (${who}, min ${lo}%)`);
    }
  }
  return out;
}

/** Checks on the board before a turn: the top choices, their explanations and the same plays typed back. */
function checkAdvice(s: BattleState, add: Add): SearchResult | undefined {
  const opts = turnOptions(OPTS);
  const t0 = Date.now();
  const result = advise(s, {...opts, keepOutcomes: true});
  const ms = Date.now() - t0;
  if (ms > 10_000) add('slow-advice', `${ms} ms`);
  for (const w of result.warnings) add('engine-warning', w.message);
  if (!result.outcomes || !result.ranked.length) { add('no-choice', 'advise ranked nothing'); return result; }
  const joints = new Map(result.outcomes.joints.map((j, i) => [j.key, {j, i}]));
  const seen = new Map<string, number>();
  for (let n = 0; n < Math.min(SHOWN, result.ranked.length); n++) {
    const r = result.ranked[n];
    const {j, i} = joints.get(r.key)!;
    const text = myText(s, j);
    const same = text.replace(/Ally Switch → \S+/g, 'Ally Switch');
    if (seen.has(same)) add('duplicate-choice', `choices ${seen.get(same)} and ${n + 1}: ${same}`);
    else seen.set(same, n + 1);
    if (/Ally Switch → /.test(text)) add('label-ally-switch-target', `choice ${n + 1}: ${text}`);
    for (const a of j.actions) {
      if (a.kind !== 'move') continue;
      const id = moveId(a.move);
      if (a.target.kind === 'foe') {
        const idx = s.sides.me.actives[a.slot], foe = s.sides.opp.actives[a.target.slot];
        if (idx !== null && foe !== null && idx !== undefined && foe !== undefined) {
          const d = expectedDamage(s, {side: 'me', idx}, a.move, {side: 'opp', idx: foe}, {field: toFieldState(s), ...(a.mega ? {myForm: megaFormeOf(s.sides.me.team[idx])} : {})});
          const attack = d.maxPct <= 0 && !d.warnings.length && !STATUS_LIKE.has(id);
          if (attack) add('no-effect-attack', `choice ${n + 1}: ${text} (${a.move} does nothing to ${nameAt(s, 'opp', a.target.slot)}; check whether that is expected)`);
        }
      }
    }
    const a = detail(s, result, i, opts);
    if (Math.abs(a.ev - r.ev) > 0.15) add('why-ev-mismatch', `choice ${n + 1} ${text}: ranked ${r.ev.toFixed(2)}, plays add to ${a.ev.toFixed(2)}`);
    for (const x of a.plays) {
      for (const c of rangeConflicts(x.ranges ?? [], x.dealt, x.taken)) add('range-vs-engine', `choice ${n + 1} ${text} vs ${x.text}: ${c}`);
    }
    const typed = playText(s, j);
    const parsed = parsePlay(s, typed);
    if (!parsed.ok) { add('whatif-unreadable', `"${typed}": ${parsed.message}`); continue; }
    const w = whatIf(s, parsed.play, result, opts);
    if (!w.ok) add('whatif-rejected', `"${typed}" is choice ${n + 1} but what if says: ${w.message}`);
    else if (Math.abs(w.answer.ev - r.ev) > 0.15 && w.answer.matches === 1) add('whatif-ev-mismatch', `"${typed}": choice ${n + 1} EV ${r.ev.toFixed(1)}, what if EV ${w.answer.ev.toFixed(1)}`);
  }
  return result;
}
/** Moves that deal no fixed damage on the target, so a zero is not news. */
const STATUS_LIKE = new Set([
  'thunderwave', 'willowisp', 'taunt', 'encore', 'disable', 'spore', 'sleeppowder', 'yawn', 'leechseed', 'helpinghand', 'followme', 'ragepowder',
  'partingshot', 'faketears', 'charm', 'screech', 'scaryface', 'stunspore', 'glare', 'toxic', 'hypnosis', 'roar', 'whirlwind', 'skillswap',
  'decorate', 'instruct', 'healpulse', 'quash', 'afteryou', 'memento', 'strengthsap', 'metalsound', 'nuzzle', 'defog', 'trick', 'switcheroo',
]);

/** Checks of what really happened in turn `n` against what the engine thought possible before it. */
function checkOutcome(
  s: BattleState, result: SearchResult, side: Player, real: readonly (ObservedMine | undefined)[], theirs: readonly (ObservedMine | undefined)[],
  log: {lines: string[][]; hp: Map<string, number>}, add: Add, theirSheet: SideSheet['opp'],
): void {
  const foe: Player = side === 'p1' ? 'p2' : 'p1';
  const entries = posteriorEntries(result);
  for (const slot of [0, 1] as const) {
    const o = theirs[slot];
    const idx = s.sides.opp.actives[slot];
    if (!o || o.kind !== 'move' || idx === null || idx === undefined) continue;
    const p = entries.reduce((t, x) => t + (x.e.joint.actions[slot].kind === 'move' && moveId((x.e.joint.actions[slot] as {move: string}).move) === moveId(o.move) ? x.p : 0), 0);
    // The sheet judges the finding even when the engine was not given it.
    const species = plain(s.sides.opp.team[idx].species);
    const onSheet = theirSheet.find(x => plain(x.species) === species)?.moves.some(m => moveId(m) === moveId(o.move));
    if (onSheet && p < 0.01) add(p === 0 ? 'opp-move-unmodelled' : 'opp-move-under-1pct', `${nameAt(s, 'opp', slot)} used ${o.move}; the model gave it ${(100 * p).toFixed(1)}%`);
  }
  const joints = result.outcomes!.joints;
  const mineBoth = real[0] && real[1];
  const i = mineBoth ? joints.findIndex(j => j.actions.every((a, slot) => oppMatchesMine(real[slot]!, a))) : -1;
  const keys = new Map(entries.map(x => [x.e.joint.key, x.e.joint.actions]));
  const weight = new Map<string, number>();
  for (const x of entries) weight.set(x.e.joint.key, (weight.get(x.e.joint.key) ?? 0) + x.p);
  const fit = result.outcomes!.oppKeys.flatMap((key, k) => {
    const acts = keys.get(key);
    return acts && theirs.every((o, slot) => !o || oppMatches(o, acts[slot])) ? [{k, p: weight.get(key) ?? 0}] : [];
  });
  const total = fit.reduce((t, x) => t + x.p, 0);
  if (i < 0 || total <= 0 || !theirs.some(Boolean) || unclear(log.lines)) return;
  const fainted = attackFaints(log.lines);
  const said = myText(s, joints[i]);
  for (const [who, player] of [['me', side], ['opp', foe]] as const) {
    for (const slot of [0, 1] as const) {
      const p = fit.reduce((t, x) => t + x.p * (who === 'me' ? result.outcomes!.pairs[i][x.k].koMe : result.outcomes!.pairs[i][x.k].koOpp)[slot], 0) / total;
      const did = fainted.has(`${player}:${slot}`);
      const where = `${who === 'me' ? 'my' : 'their'} slot ${slot + 1} (${nameAt(s, who, slot)} at turn start), given ${said}`;
      if (did && p <= 0.02) add('surprise-ko', `${where}: knocked out, engine gave ${Math.round(100 * p)}%`);
      else if (!did && p >= 0.98) add('missed-ko', `${where}: survived, engine gave ${Math.round(100 * p)}%`);
    }
  }
}

/** My real action against an evaluated one. */
const oppMatchesMine = (o: ObservedMine, a: JointAction['actions'][number]): boolean => {
  if (o.kind === 'switch') return a.kind === 'switch' && (o.to === undefined || o.to === a.to);
  if (a.kind !== 'move' || moveId(a.move) !== moveId(o.move)) return false;
  if (o.mega !== undefined && !!a.mega !== o.mega) return false;
  return !o.target || (o.target.kind === 'foe' && a.target.kind === 'foe' && o.target.slot === a.target.slot);
};

/** The damage the log shows against the range the start-of-turn board allows. My stat points are assumed, so the margin is wide. */
function checkDamage(s: BattleState, side: Player, log: {lines: string[][]; hp: Map<string, number>}, add: Add): void {
  for (const h of checkableHits(log.lines, log.hp)) {
    const who = (x: {side: Player; species: string}): {side: 'me' | 'opp'; idx: number} => {
      const sd = x.side === side ? 'me' : 'opp';
      return {side: sd, idx: findMon(s, sd, x.species)};
    };
    const a = who(h.user), d = who(h.target);
    if (a.idx < 0 || d.idx < 0 || a.side === d.side || !s.sides[a.side].actives.includes(a.idx) || !s.sides[d.side].actives.includes(d.idx)) continue;
    const alive = s.sides[d.side].actives.filter(x => x !== null).length;
    const r = expectedDamage(s, a, h.move, d, {field: toFieldState(s), targets: h.spread && alive > 1 ? 2 : 1});
    if (r.warnings.length) continue;
    const got = h.from - h.to;
    const high = got > r.maxPct * 1.15 + 3;
    const low = h.to > 0 ? got < r.minPct * 0.85 - 3 : r.maxPct * 1.15 + 3 < h.from;
    if (high || low) add('damage-outside-assumed-range', `${h.user.species} ${h.move} → ${h.target.species}: did ${Math.round(got)}%${h.to === 0 ? ' (fainted)' : ''}, allowed ${Math.round(r.minPct)}-${Math.round(r.maxPct)}%`);
  }
}

/** Step through one replay as `side`. */
export function hunt(path: string, side: Player, dataDir: string, sheets: SheetMode = 'open'): {findings: Finding[]; turns: number} {
  const replay = basename(path, '.log');
  const findings: Finding[] = [];
  let turn = 0, turns = 0;
  const add: Add = (code, detail) => findings.push({code, replay, side, turn, detail});
  const attempt = <T>(what: string, f: () => T): T | undefined => {
    try { return f(); } catch (e) { add('crash', `${what}: ${(e as Error).stack?.split('\n').slice(0, 3).join(' / ')}`); return undefined; }
  };
  const log = readFileSync(path, 'utf8');
  const parsed = parseReplay(log, {id: replay});
  for (const w of parsed.warnings) add('parser-warning', `line ${w.line} ${w.code}: ${w.message}`);
  const lines = turnLines(log);
  const session = attempt('open', () => createSession(OPTS, {battle: `${replay}-${side}`, dataDir, replay: {ref: resolve(path), side, ...(sheets === 'closed' ? {sheets} : {})}, given: new Set()}));
  if (!session) return {findings, turns};
  for (const t of parsed.turns.filter(x => x.n > 0)) {
    turn = t.n;
    const s = session.state!;
    const board = s.sides.me.actives.some(x => x !== null) && s.sides.opp.actives.some(x => x !== null);
    let result: SearchResult | undefined;
    if (board && !t.unreliable) result = attempt('advice', () => checkAdvice(s, add));
    const out = session.handle('next');
    for (const l of out) {
      if (l.startsWith('! ') && !/unreliable/.test(l)) add(/internal error/.test(l) ? 'crash' : 'fold-warning', l.slice(2));
      const v = /^ {2}not in the engine's list: (.+)$/.exec(l);
      if (v) add('my-play-not-listed', `${out.find(x => x.startsWith('  you did:'))?.slice(11)}: ${v[1]}`);
    }
    if (session.failed) { add('cannot-continue', out.join(' / ')); break; }
    turns++;
    const here = lines.get(t.n);
    if (result?.outcomes && here) {
      const theirs = t.observed[side === 'p1' ? 'p2' : 'p1'].slots;
      attempt('outcome check', () => checkOutcome(s, result!, side, t.observed[side].slots, theirs, here, add, parsed.sheets?.[side === 'p1' ? 'p2' : 'p1'].opp ?? []));
      attempt('damage check', () => checkDamage(s, side, here, add));
    }
  }
  // After the last turn the commands should say that the replay is over.
  const after = session.handle('why 1').join(' ');
  if (!/over/.test(after) && /nobody is on the field/.test(after)) add('after-end-message', `why 1 after the last turn says: ${after}`);
  return {findings, turns};
}

export function summary(findings: readonly Finding[], logs: number, turns: number, sheets: SheetMode = 'open'): string[] {
  const by = new Map<string, Finding[]>();
  for (const f of findings) by.set(f.code, [...(by.get(f.code) ?? []), f]);
  return [
    `# Bug hunt: ${logs} replays, ${turns} turns, ${findings.length} findings`, '', `Opponent sheets: ${sheets}.`, '', '| Check | Findings | Replays |', '|---|---|---|',
    ...[...by].sort((a, b) => b[1].length - a[1].length).map(([code, x]) => `| ${code} | ${x.length} | ${new Set(x.map(f => f.replay)).size} |`),
    ...[...by].sort().flatMap(([code, x]) => ['', `## ${code}`, '', ...x.map(f => `- ${f.replay.replace(/^.*-/, '')} ${f.side} t${f.turn}: ${f.detail}`)]),
  ];
}

/** The ids of the logs in the folders and in everything under them. */
export const knownIds = (dirs: readonly string[]): Set<string> => new Set(dirs.filter(d => existsSync(d)).flatMap(logsIn).map(f => basename(f, '.log')));

/** Fetch `count` replays that the fixtures and `dir` do not have yet. */
async function fetchNew(count: number, dir: string, print: (l: string) => void): Promise<void> {
  const root = resolve(__dirname, '../..');
  const have = knownIds([join(root, 'fixtures/replays'), join(root, 'fixtures/replays-fresh'), dir]);
  const http = throttle(url => fetch(url, {signal: AbortSignal.timeout(30_000)}), 500, ms => new Promise(done => setTimeout(done, ms)));
  const found = await searchReplays(FORMAT, http);
  if (found.error) print(`search stopped early: ${found.error}`);
  // `fetchReplays` rewrites index.json, so each batch gets its own folder and the logs are read from all of them.
  const batch = join(dir, `batch-${readdirSync(dir).filter(f => f.startsWith('batch-')).length + 1}`);
  const r = await fetchReplays(rankRows(found.rows).filter(x => !have.has(x.id)), batch, http, {count});
  print(`fetched ${r.rows.length} new replays into ${batch} (${r.failed.length} unusable)`);
}

const logsIn = (dir: string): string[] => readdirSync(dir, {withFileTypes: true})
  .flatMap(e => (e.isDirectory() ? logsIn(join(dir, e.name)) : e.name.endsWith('.log') ? [join(dir, e.name)] : [])).sort();

async function main(argv: readonly string[]): Promise<void> {
  const value = (flag: string): string | undefined => { const i = argv.indexOf(flag); return i < 0 ? undefined : argv[i + 1]; };
  const out = resolve(value('--out') ?? join(__dirname, 'out/bughunt'));
  const dir = resolve(value('--logs') ?? join(out, 'logs'));
  const sheets = value('--sheets') ?? 'open';
  if (sheets !== 'open' && sheets !== 'closed') { console.log(`--sheets is open or closed, not ${sheets}`); process.exitCode = 2; return; }
  mkdirSync(dir, {recursive: true});
  const fetchCount = Number(value('--fetch') ?? 0);
  if (fetchCount > 0) await fetchNew(fetchCount, dir, l => console.log(l));
  const logs = logsIn(dir).slice(0, Number(value('--limit') ?? Infinity));
  if (!logs.length) { console.log('no logs: use --fetch N or --logs dir'); process.exitCode = 1; return; }
  const dataDir = mkdtempSync(join(tmpdir(), 'bughunt-'));
  const findings: Finding[] = [];
  let turns = 0;
  try {
    for (const [i, path] of logs.entries()) {
      // Sides alternate, so that both seats of the parser and the sheets are used.
      const side: Player = i % 2 ? 'p2' : 'p1';
      const t0 = Date.now();
      const r = hunt(path, side, dataDir, sheets);
      findings.push(...r.findings);
      turns += r.turns;
      console.log(`${i + 1}/${logs.length} ${basename(path)} ${side}: ${r.turns} turns, ${r.findings.length} findings, ${Math.round((Date.now() - t0) / 1000)} s`);
      writeFileSync(join(out, 'findings.json'), `${JSON.stringify({logs: i + 1, sheets, turns, findings}, null, 2)}\n`);
      writeFileSync(join(out, 'findings.md'), `${summary(findings, i + 1, turns, sheets).join('\n')}\n`);
    }
  } finally { rmSync(dataDir, {recursive: true, force: true}); }
  console.log(summary(findings, logs.length, turns, sheets).slice(0, 40).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main(process.argv.slice(2));
