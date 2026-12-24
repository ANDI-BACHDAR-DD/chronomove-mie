import type { City } from "../dataset/modes";
import type { Benchmark, Baseline } from "./benchmark";
import type { DropoutPattern } from "./dropout";
import { METHODS, type Method } from "./reconstruct";
import { mean } from "./stats";

export const METHOD_NAME: Record<Method, string> = { LINEAR: "Straight line", NEAREST: "Nearest point", MAP_MATCH: "Map matching", ACGI: "ACGI" };
export const PATTERN_NAME: Record<DropoutPattern, string> = { RANDOM: "Single points", BLACKOUT_BLOCKS: "Blackouts" };
export const BASELINES: Baseline[] = ["LINEAR", "NEAREST", "MAP_MATCH"];

export type Run = { city: City; rate: number; pattern: DropoutPattern; metrics: Benchmark["metrics"]; tests: Benchmark["tests"] };
export type Summary = {
  city: City; rate: number; pattern: DropoutPattern; runs: number;
  /** Mean over the trajectories of the mean error on the move, in metres. */
  error: Record<Method, number>;
  best: Method;
  /** In how many trajectories ACGI is closer, or further off, than a baseline with p < .05. */
  acgi: Record<Baseline, { better: number; worse: number }>;
};

export const ALPHA = 0.05;

/** One line for each city, pattern and rate, in that order. */
export function summarize(runs: readonly Run[]): Summary[] {
  const groups = new Map<string, Run[]>();
  for (const run of runs) {
    const key = `${run.city === "ZRH" ? 0 : 1}|${run.pattern === "RANDOM" ? 0 : 1}|${run.rate}`;
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  return [...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, group]) => {
    const { city, rate, pattern } = group[0]!;
    const error = Object.fromEntries(METHODS.map((m) => [m, mean(group.map((r) => r.metrics[m].movingMaeM))])) as Record<Method, number>;
    const count = (baseline: Baseline, sign: 1 | -1) => group.filter(({ tests }) => (tests[baseline].p ?? 1) < ALPHA && Math.sign(tests[baseline].r) === sign).length;
    return {
      city, rate, pattern, runs: group.length, error,
      best: METHODS.reduce((a, b) => (error[b] < error[a] ? b : a)),
      acgi: Object.fromEntries(BASELINES.map((b) => [b, { better: count(b, -1), worse: count(b, 1) }])) as Summary["acgi"],
    };
  });
}
