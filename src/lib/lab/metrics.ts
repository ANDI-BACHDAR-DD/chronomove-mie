import { haversine, type LngLat } from "../geo/coords";
import { mean, median } from "./stats";

/**
 * Dynamic time warping of two lines, in metres per step of the best alignment. It compares the shape and forgives a
 * position that is right but early or late.
 */
export function dtw(a: readonly LngLat[], b: readonly LngLat[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  let cost = new Float64Array(b.length + 1).fill(Infinity);
  let steps = new Uint32Array(b.length + 1);
  cost[0] = 0;
  for (const p of a) {
    const nextCost = new Float64Array(b.length + 1).fill(Infinity);
    const nextSteps = new Uint32Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      const [diagonal, up, left] = [cost[j - 1]!, cost[j]!, nextCost[j - 1]!];
      const least = Math.min(diagonal, up, left);
      nextCost[j] = least + haversine(p, b[j - 1]!);
      nextSteps[j] = 1 + (least === diagonal ? steps[j - 1]! : least === up ? steps[j]! : nextSteps[j - 1]!);
    }
    [cost, steps] = [nextCost, nextSteps];
  }
  return cost[b.length]! / steps[b.length]!;
}

export type Metrics = {
  /** Mean and median distance between the hidden points and where the method put them, in metres. */
  maeM: number; medianM: number;
  /** The same mean over points recorded on the move. A person at a desk is easy to place and would hide the differences. */
  movingMaeM: number;
  dtwM: number;
  /** Share of the hidden points the method gave a position for. */
  coveragePct: number;
  tqi: number;
};

/** Distances at which half of the marks in the quality index are gone. */
const HALF = { maeM: 50, dtwM: 25 } as const;

/**
 * Trajectory Quality Index, 0 to 100. A summary for reading, defined here and nowhere else: 50 parts for the mean error,
 * 30 for the shape, 20 for the coverage. The first two halve every 50 m and 25 m. Tests use the errors, never this.
 */
export const quality = (maeM: number, dtwM: number, coverage: number) => 50 * 2 ** (-maeM / HALF.maeM) + 30 * 2 ** (-dtwM / HALF.dtwM) + 20 * coverage;

export type Judged = { truth: LngLat; moving: boolean; guess: LngLat | null };

/** `truth` and `rebuilt` are the whole lines, with the visible points in both. */
export function measure(hidden: readonly Judged[], truth: readonly LngLat[], rebuilt: readonly LngLat[]): Metrics {
  const errors: number[] = [];
  const moving: number[] = [];
  for (const point of hidden) {
    if (!point.guess) continue;
    const error = haversine(point.truth, point.guess);
    errors.push(error);
    if (point.moving) moving.push(error);
  }
  const coverage = hidden.length ? errors.length / hidden.length : 1;
  const maeM = errors.length ? mean(errors) : 0;
  const dtwM = dtw(truth, rebuilt);
  return { maeM, medianM: errors.length ? median(errors) : 0, movingMaeM: moving.length ? mean(moving) : 0, dtwM, coveragePct: 100 * coverage, tqi: errors.length ? quality(maeM, dtwM, coverage) : 0 };
}
