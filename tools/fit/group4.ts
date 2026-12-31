/**
 * S7 group 4: fit the preview weights to the real lead pair (log-likelihood under a softmax over every ranked option), and
 * report the revealed bring next to it.
 *
 *   npx tsx tools/fit/group4.ts --machine "<cpu>" [--out tools/cli/out]
 */
import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {PREVIEW_CONFIG, type PreviewConfigOverride} from '../../packages/vgc-core/src';
import {mean} from '../cli/eval-stats';
import {bootstrapMean, loadFixtures} from './lib';
import {bestPreviewTau, leadLogLikelihood, previewSides, scorePreview, type PreviewScore, type PreviewSide} from './preview';
import {mdTable, num, pct, signed} from './report';
import {GROUP4_GRIDS, GROUP4_START, coordinateDescent, previewConfigOfPoint, type Point} from './search';

const flag = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const machine = flag('--machine') ?? 'not named', out = flag('--out') ?? 'tools/cli/out';
const now = () => Number(process.hrtime.bigint()) / 1e9;

const fixtures = loadFixtures();
const matrices = new Map<number, PreviewSide[]>();
const sidesAt = (usageBlend: number): PreviewSide[] => {
  let s = matrices.get(usageBlend);
  if (!s) matrices.set(usageBlend, s = previewSides(fixtures, {oppWeights: {usageBlend}}));
  return s;
};
const scored = (p: Point): PreviewScore[] => sidesAt(p.usageBlend).map(s => scorePreview(s, previewConfigOfPoint(p)));

const t0 = now();
const startScores = scored(GROUP4_START);
const passSeconds = now() - t0;
console.log(`one full pass ${passSeconds.toFixed(1)} s over ${startScores.length} sides on ${machine}`);
if (passSeconds > 600) throw new Error('one pass takes more than 10 minutes: stop and ask');

const onFit = (xs: readonly PreviewScore[]) => xs.filter(x => x.split === 'fit');
const t1 = now();
const fitted = coordinateDescent(GROUP4_START, GROUP4_GRIDS, p => bestPreviewTau(onFit(scored(p))).ll, console.log);
const searchSeconds = now() - t1;
const fittedScores = scored(fitted.point);
const tau = {default: bestPreviewTau(onFit(startScores)).tau, fitted: bestPreviewTau(onFit(fittedScores)).tau};

const measures = (xs: readonly PreviewScore[], t: number) => [
  xs.length, num(mean(xs.flatMap(x => (x.lead ? [leadLogLikelihood(x.lead, t)] : []))), 4),
  pct(mean(xs.map(x => (x.leadTop1 ? 1 : 0)))), pct(mean(xs.map(x => (x.leadTop3 ? 1 : 0)))), pct(mean(xs.map(x => x.overlap))),
];
const rows = (['default', 'fitted'] as const).flatMap(name => (['fit', 'held'] as const).flatMap(split => (['winner', 'loser', 'both'] as const).map(side => {
  const xs = (name === 'default' ? startScores : fittedScores).filter(x => x.split === split && (side === 'both' || x.winner === (side === 'winner')));
  return [name, split, side, ...measures(xs, tau[name])];
})));
const diffs = (['winner', 'loser', 'both'] as const).map(side => {
  const keep = (x: PreviewScore) => x.split === 'held' && x.lead !== undefined && (side === 'both' || x.winner === (side === 'winner'));
  const was = startScores.filter(keep), is = fittedScores.filter(keep);
  const ll = bootstrapMean(is.map((x, i) => ({replay: x.replay, value: leadLogLikelihood(x.lead!, tau.fitted) - leadLogLikelihood(was[i].lead!, tau.default)})));
  const bring = bootstrapMean(is.map((x, i) => ({replay: x.replay, value: 100 * (x.overlap - was[i].overlap)})));
  return [side, `${signed(ll.mean)} [${signed(ll.lo)}, ${signed(ll.hi)}]`, `${signed(bring.mean, 1)} [${signed(bring.lo, 1)}, ${signed(bring.hi, 1)}]`];
});

const md = [
  `${startScores.length} sides. Machine: ${machine}. One full pass (matrices and ranking) ${passSeconds.toFixed(1)} s; search ${searchSeconds.toFixed(0)} s, ${fitted.sweeps} sweeps.`,
  '',
  mdTable(['parameter', 'default', 'fitted', 'grid'], [
    ...Object.keys(GROUP4_GRIDS).map(k => [k, GROUP4_START[k], fitted.point[k], GROUP4_GRIDS[k].join(', ')]),
    ['τ (fitted on the fit split)', num(tau.default, 2), num(tau.fitted, 2), '61 values, 0.02 to 20'],
  ]),
  '',
  mdTable(['weights', 'split', 'side', 'sides', 'lead-pair log-likelihood', 'lead top-1', 'lead top-3', 'revealed bring in top option'], rows),
  '',
  mdTable(['held-out side', 'change in lead-pair log-likelihood [95%]', 'change in bring overlap, points [95%]'], diffs),
  '',
  `A uniform choice among the 15 lead pairs of six has log-likelihood ${num(Math.log(1 / 15), 4)}.`,
  '',
].join('\n');

mkdirSync(join(out, 'fit'), {recursive: true});
const config: PreviewConfigOverride = previewConfigOfPoint(fitted.point);
writeFileSync(join(out, 'fit', 'group4.json'), JSON.stringify({machine, point: fitted.point, config, default: PREVIEW_CONFIG}, null, 1));
writeFileSync(join(out, 'fit', 'group4.md'), md);
console.log(md);
