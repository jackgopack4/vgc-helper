/** Coarse-grid searches for the S7 fits. Pure. */
import {TURN_CONFIG} from '../../packages/vgc-core/src/turn/config';
import {PREVIEW_CONFIG, type PreviewConfigOverride} from '../../packages/vgc-core/src/preview/config';
import type {ValueWeights} from '../../packages/vgc-core/src/turn/types';
import type {RescoreWeights} from '../../packages/vgc-core/src/turn/rescore';

export type Point = Record<string, number>;
export type Grids = Record<string, readonly number[]>;

export interface Descent {point: Point; value: number; sweeps: number}

/**
 * Coordinate descent (maximizing): each sweep tries every grid value of one parameter at a time and keeps a value only when it
 * is strictly better, so a parameter that changes nothing keeps its start. Stops after a sweep with no move, or `maxSweeps`.
 */
export function coordinateDescent(
  start: Point, grids: Grids, objective: (p: Point) => number, log: (line: string) => void = () => {}, maxSweeps = 3, tolerance = 1e-9,
): Descent {
  let point = {...start};
  let value = objective(point);
  let sweeps = 0;
  for (; sweeps < maxSweeps;) {
    let moved = false;
    for (const [k, grid] of Object.entries(grids)) {
      for (const v of grid) {
        if (v === point[k]) continue;
        const trial = {...point, [k]: v};
        const x = objective(trial);
        if (x > value + tolerance) { point = trial; value = x; moved = true; }
      }
      log(`sweep ${sweeps + 1} ${k} = ${point[k]} (${value.toFixed(5)})`);
    }
    sweeps++;
    if (!moved) break;
  }
  return {point, value, sweeps};
}

/** `stage` is one scale on the per-stat weights; the others are the weights themselves. */
export const GROUP1_START: Point = {ko: 40, stage: 1, tailwind: 12, trickRoom: 15, status: 1};
export const GROUP1_GRIDS: Grids = {
  ko: [10, 20, 28, 40, 57, 80, 120],
  stage: [0, 0.25, 0.5, 1, 1.5, 2, 3, 4.5, 6, 9],
  tailwind: [3, 6, 12, 24, 48, 96, 192],
  trickRoom: [4, 7.5, 15, 30, 60],
  status: [0, 0.25, 0.5, 1, 2, 4],
};

export function valueOfPoint(p: Point, base: ValueWeights): RescoreWeights {
  const stage = Object.fromEntries(Object.entries(base.stage).map(([k, v]) => [k, v * p.stage])) as ValueWeights['stage'];
  return {ko: p.ko, stage, tailwind: p.tailwind, trickRoom: p.trickRoom, status: p.status};
}

export interface Param {
  name: string;
  start: number;
  grid: readonly number[];
  /** Two values far from the start, to see which turns the weight reaches. */
  probe: readonly [number, number];
}

const d = TURN_CONFIG.value;
const param = (name: Exclude<keyof ValueWeights, 'stage' | 'cure'>, factors: readonly number[]): Param => {
  const start = d[name];
  return {name, start, grid: factors.map(f => f * start), probe: [0, 2 * start]};
};
const DOUBLING = [0, 0.25, 0.5, 1, 2, 4];

/** The S7 group 3 weights. `cure` is one scale on its per-status weights. */
export const GROUP3: readonly Param[] = [
  param('itemLoss', DOUBLING),
  {name: 'hazardEntries', start: d.hazardEntries, grid: [0, 0.5, 1, 1.5, 2, 3], probe: [0, 2]},
  param('sashBreak', DOUBLING),
  {name: 'hazardActive', start: d.hazardActive, grid: [0, 0.15, 0.3, 0.6, 1], probe: [0, 0.6]},
  param('screen', [...DOUBLING, 8, 16]),
  {name: 'screenHorizon', start: d.screenHorizon, grid: [1, 2, 3, 4, 5], probe: [0, 6]},
  {name: 'delayed', start: d.delayed, grid: [0, 0.4, 0.6, 0.8, 1], probe: [0, 1.6]},
  param('choiceLock', DOUBLING),
  param('perish', [0, 0.25, 0.5, 1, 1.5, 2]),
  param('perishSwitchCost', DOUBLING),
  param('confusion', [...DOUBLING, 8, 16]),
  {name: 'accDropEquiv', start: d.accDropEquiv, grid: [0, 0.25, 0.5, 0.75, 1, 1.5], probe: [0, 1.5]},
  param('leechSeed', DOUBLING),
  {name: 'cure', start: 1, grid: [0, 0.25, 0.5, 1, 2, 3, 4.5, 6, 9], probe: [0, 2]},
];

export function group3Value(p: Point, base: ValueWeights): Partial<ValueWeights> {
  const {cure, ...rest} = p;
  return {...rest, cure: Object.fromEntries(Object.entries(base.cure).map(([k, v]) => [k, v * cure])) as ValueWeights['cure']};
}

const pv = PREVIEW_CONFIG;
export const GROUP4_START: Point = {
  usageBlend: pv.oppWeights.usageBlend, ...pv.weights, leadWeight: pv.leadWeight, backWeight: pv.backWeight,
};
export const GROUP4_GRIDS: Grids = {
  usageBlend: [0, 0.25, 0.5, 0.75, 1],
  // `coverage` stays at 1: the other term weights and the temperature are only fixed up to a common scale.
  exposure: [0, 0.2, 0.4, 0.8, 1.6, 3.2],
  speed: [0, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 12.8],
  synergy: [0, 0.2, 0.4, 0.8, 1.6, 3.2],
  megaClash: [0, 0.25, 0.5, 1, 2],
  leadWeight: [0, 0.5, 1, 2, 4],
  backWeight: [0, 0.25, 0.5, 1, 2],
};

export function previewConfigOfPoint(p: Point): PreviewConfigOverride {
  const {usageBlend, leadWeight, backWeight, ...weights} = p;
  return {oppWeights: {usageBlend}, leadWeight, backWeight, weights};
}
