import model from "../../../research/modes/model.json";
import { haversine, lerp, type LngLat } from "../geo/coords";

/** What can be told from positions and times alone. A tram and a car look the same until one looks at the rails. */
export const MOVES = ["WALK", "BIKE", "MOTOR"] as const;
export type Move = (typeof MOVES)[number];
export const FEATURES = ["speed", "top", "change", "straight"] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, number>;
export type Fix = { t: number; at: LngLat };
export type Piece = { ticks: Fix[]; features: Features[]; moves: Move[] };

const { step: STEP, hole: HOLE, near: NEAR, wide: WIDE, weight: WEIGHT, switch: SWITCH } = model;
const LOGS: Record<Feature, number[][]> = model.logs;
const EDGES = Object.fromEntries(FEATURES.map((f) => [f, model.edges[f].map((e) => e ?? Infinity)])) as Record<Feature, number[]>;

/** Positions every ten seconds, on the straight line between the points on both sides. A new piece begins after every long pause. */
export function toTicks(fixes: readonly Fix[]): Fix[][] {
  const pieces: Fix[][] = [];
  for (let from = 0; from < fixes.length; ) {
    let to = from;
    while (to + 1 < fixes.length && fixes[to + 1]!.t - fixes[to]!.t <= HOLE) to++;
    const [start, end] = [fixes[from]!.t, fixes[to]!.t];
    if (end - start >= 6 * STEP) {
      const ticks: Fix[] = [];
      for (let t = start, i = from; t <= end; t += STEP) {
        while (i + 1 < to && fixes[i + 1]!.t <= t) i++;
        const [a, b] = [fixes[i]!, fixes[i + 1]!];
        ticks.push({ t, at: lerp(a.at, b.at, (t - a.t) / (b.t - a.t)) });
      }
      pieces.push(ticks);
    }
    from = to + 1;
  }
  return pieces;
}

/** Between the two closest values, as numpy.percentile does. */
function quantile(values: readonly number[], share: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = share * (sorted.length - 1);
  const low = Math.floor(at);
  return sorted[low]! + (at - low) * ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!);
}

/** What is measured around every tick: a minute to each side, and two minutes for the top speed. */
export function measure(ticks: readonly Fix[]): Features[] {
  const steps = ticks.slice(1).map((p, i) => haversine(ticks[i]!.at, p.at));
  const speeds = steps.map((s) => s / STEP);
  const changes = speeds.slice(1).map((v, i) => Math.abs(v - speeds[i]!) / STEP);
  const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
  const last = ticks.length - 1;
  return ticks.map((_, i) => {
    const [lo, hi] = [Math.max(0, i - NEAR), Math.min(last, i + NEAR)];
    const way = sum(steps.slice(lo, hi));
    const near = changes.slice(lo, Math.max(lo, hi - 1));
    return {
      speed: quantile(speeds.slice(lo, hi), 0.5),
      top: quantile(speeds.slice(Math.max(0, i - WIDE), Math.min(last, i + WIDE)), 0.9),
      change: near.length ? sum(near) / near.length : 0,
      straight: way > 5 ? Math.min(1, haversine(ticks[lo]!.at, ticks[hi]!.at) / way) : 0,
    };
  });
}

/** In which class of the counted tables a value lies: the last edge that it reaches. */
function classOf(feature: Feature, value: number): number {
  const edges = EDGES[feature];
  let k = 0;
  while (k < edges.length - 2 && value >= edges[k + 1]!) k++;
  return k;
}

/** How well each move explains what was measured at one tick, as a sum of log probabilities. */
export const evidence = (x: Features): number[] => MOVES.map((_, m) => FEATURES.reduce((total, f) => total + LOGS[f][m]![classOf(f, x[f])]!, 0));

/**
 * The sequence of moves that explains a whole piece best (Viterbi). A change of mode has a price, so a red light does not turn a
 * driver into a pedestrian. From a bicycle into a vehicle one walks, so that change costs twice.
 */
export function decode(all: readonly number[][]): Move[] {
  const cost = (a: number, b: number) => (a === b ? 0 : a === 0 || b === 0 ? SWITCH : 2 * SWITCH);
  let score = all[0]!.map((e) => WEIGHT * e);
  const back: number[][] = [[0, 0, 0]];
  for (const e of all.slice(1)) {
    const from = MOVES.map((_, k) => MOVES.reduce((best, _, j) => (score[j]! - cost(j, k) > score[best]! - cost(best, k) ? j : best), 0));
    score = from.map((j, k) => score[j]! - cost(j, k) + WEIGHT * e[k]!);
    back.push(from);
  }
  let k = score.indexOf(Math.max(...score));
  const path = new Array<Move>(all.length);
  for (let i = all.length - 1; i >= 0; i--) {
    path[i] = MOVES[k]!;
    k = back[i]![k]!;
  }
  return path;
}

export const findMoves = (fixes: readonly Fix[]): Piece[] =>
  toTicks(fixes).map((ticks) => {
    const features = measure(ticks);
    return { ticks, features, moves: decode(features.map(evidence)) };
  });
