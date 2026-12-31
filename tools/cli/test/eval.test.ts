import {describe, expect, it} from 'vitest';
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseReplay} from '../../replay/parse';
import {evaluateSide, parseEvalArgs, runEval, summarize} from '../eval-replays';
import {bootstrapRate} from '../eval-stats';

// Synthetic log (hand-written, not a real battle): the S3 parser fragment.
const LOG = readFileSync(resolve(__dirname, '../../replay/test/synthetic-doubles.log'), 'utf8');

describe('eval:replays on a synthetic log (M8 S5)', () => {
  const replay = parseReplay(LOG, {id: 'synthetic'});

  it('scores each turn from both sides', () => {
    for (const side of ['p1', 'p2'] as const) {
      const r = evaluateSide(replay, side);
      expect(r.foldError).toBeUndefined();
      expect(r.turns.map(t => t.turn)).toEqual([1, 2, 3]);
      expect(r.winner).toBe(side === 'p1');
      expect(r.preview).toBeDefined();
      for (const t of r.turns) {
        expect(t.skipped).toBeUndefined();
        expect((t.rank !== undefined) !== (t.unmatched !== undefined)).toBe(true);
        expect(t.myLegalMoves.length).toBeGreaterThan(0);
        expect(t.oppLegalMoves.length).toBeGreaterThan(0);
      }
      for (const t of [r.turns[0], r.turns[2]]) {
        expect(t.levels.beginner).toBeDefined();
        expect(t.levels.intermediate!.logLikelihood).toBeLessThanOrEqual(0);
      }
    }
  });

  it('finds the real joint of turn 1 among the ranked joints', () => {
    const t = evaluateSide(replay, 'p1').turns[0];
    expect(t.completeness).toBe('full');
    expect(t.rank).toBeGreaterThanOrEqual(1);
    expect(t.observedOpp).toEqual([{move: 'protect'}, {move: 'extremespeed'}]);
  });

  it('gives no level evidence for an action outside every policy, and names an illegal real action', () => {
    // In the fragment, Incineroar uses Fake Out on its second turn out.
    expect(evaluateSide(replay, 'p1').turns[1].levels).toEqual({});
    expect(evaluateSide(replay, 'p2').turns[1].unmatched).toBe('illegal-in-engine');
  });

  it('reports a move that is not on the sheet as unknown', () => {
    const odd = parseReplay(LOG.replace('|move|p1b: Whimsy|Tailwind|p1b: Whimsy', '|move|p1b: Whimsy|Splash|p1b: Whimsy'), {id: 'synthetic'});
    expect(evaluateSide(odd, 'p1').turns[0].unmatched).toBe('unknown-move');
  });

  it('keeps outcomes and writes the JSON and the report under the run id', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eval-'));
    try {
      writeFileSync(join(dir, 'synthetic.log'), LOG);
      const md = join(dir, 'report.md');
      const code = runEval(['--run-id', 't1', '--dir', dir, '--out', dir, '--sensitivity', '1', '--report', md], () => {}, () => 0);
      expect(code).toBe(0);
      const json = JSON.parse(readFileSync(join(dir, 'eval-t1.json'), 'utf8'));
      expect(json.summary.sides).toBe(2);
      expect(json.sensitivity.turns).toBeGreaterThan(0);
      expect(readdirSync(join(dir, 'cache', 't1'))).toContain('synthetic-p1-t1.json');
      expect(readFileSync(md, 'utf8')).toContain('## Baseline (run `t1`)');
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });

  it('summarizes winner and loser apart', () => {
    const s = summarize([evaluateSide(replay, 'p1'), evaluateSide(replay, 'p2')], {}, []);
    expect(s.turns.winner.counts.full + (s.turns.winner.counts.partial ?? 0)).toBe(3);
    expect(s.turns.loser.full.top1.total).toBeLessThanOrEqual(3);
  });

  it('gives the same interval for the same seed', () => {
    const counts = [{hits: 1, total: 4}, {hits: 3, total: 5}, {hits: 0, total: 2}];
    expect(bootstrapRate(counts)).toEqual(bootstrapRate(counts));
    expect(bootstrapRate(counts).lo).toBeLessThanOrEqual(bootstrapRate(counts).rate);
    expect(bootstrapRate([]).total).toBe(0);
  });

  it('requires a run id', () => {
    expect(parseEvalArgs([])).toMatch(/run-id/);
    expect(parseEvalArgs(['--run-id', '../x'])).toMatch(/run-id/);
    expect(parseEvalArgs(['--run-id', 'a', '--bogus', '1'])).toMatch(/unknown option/);
  });
});
