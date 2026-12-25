import { haversine, type LngLat } from "../geo/coords";
import { dropout, type DropoutPattern } from "./dropout";
import { measure, type Metrics } from "./metrics";
import type { Network } from "./network";
import { METHODS, reconstruct, type Method } from "./reconstruct";
import { cliffsDelta, mean, wilcoxon } from "./stats";

export type Track = { t: number; at: LngLat; moving: boolean }[];
export type Baseline = Exclude<Method, "ACGI2">;
export const BASELINES: Baseline[] = ["LINEAR", "NEAREST", "ACGI", "MAP_MATCH"];
/**
 * ACGI-2 against one baseline. `gaps` is the number of gaps in which the two differ. Below zero, all three effect sizes say that
 * ACGI-2 is closer: r counts gap against gap, delta compares the two sets of errors, and the mean difference is in metres.
 * They can disagree, when a method is slightly worse in many gaps and much better in a few.
 */
export type Comparison = { gaps: number; p: number | null; r: number; delta: number; meanDifferenceM: number };

export type Benchmark = {
  hidden: number; gaps: number;
  metrics: Record<Method, Metrics>;
  tests: Record<Baseline, Comparison>;
};

export type Setup = { rate: number; pattern: DropoutPattern; seed: string };
export type Experiment = {
  /** Which points of the track were left. */
  visible: boolean[];
  /** Where each method puts the hidden points, in order of time. Null where it has no answer. */
  guesses: Record<Method, (LngLat | null)[]>;
  result: Benchmark;
};

export const benchmark = (track: Track, network: Network, setup: Setup): Benchmark => experiment(track, network, setup).result;

/**
 * Hides points of a track and lets every method bring them back.
 *
 * The tests compare one number per gap: the mean error of its points on the move. Points within a gap depend on each other,
 * and testing them one by one would make almost any difference look significant. Gaps in which nobody moved are left out:
 * every method places a person at a desk to within centimetres, and hundreds of such gaps would decide the test.
 */
export function experiment(track: Track, network: Network, options: Setup): Experiment {
  const visible = dropout(track.length, options.rate, options.pattern, options.seed);
  const seen = track.filter((_, i) => visible[i]);
  const hidden = track.filter((_, i) => !visible[i]);
  const gapOf: number[] = [];
  let gaps = 0;
  visible.forEach((v, i) => {
    if (v) return;
    if (visible[i - 1]) gaps++;
    gapOf.push(gaps - 1);
  });

  const errorsByGap = {} as Record<Method, (number | null)[]>;
  const metrics = {} as Record<Method, Metrics>;
  const all = {} as Experiment["guesses"];
  const truth = track.map((p) => p.at);
  for (const method of METHODS) {
    const guesses = reconstruct(method, seen, hidden.map((p) => p.t), network);
    all[method] = guesses;
    let next = 0;
    const rebuilt = track.flatMap((p, i) => {
      const at = visible[i] ? p.at : guesses[next++]!;
      return at ? [at] : [];
    });
    metrics[method] = measure(hidden.map((p, i) => ({ truth: p.at, moving: p.moving, guess: guesses[i]! })), truth, rebuilt);
    const perGap: number[][] = Array.from({ length: gaps }, () => []);
    hidden.forEach((p, i) => p.moving && guesses[i] && perGap[gapOf[i]!]!.push(haversine(p.at, guesses[i]!)));
    errorsByGap[method] = perGap.map((errors) => (errors.length ? mean(errors) : null));
  }

  const tests = {} as Record<Baseline, Comparison>;
  for (const baseline of BASELINES) {
    const pairs = errorsByGap.ACGI2.flatMap((own, i) => (own !== null && errorsByGap[baseline][i] !== null ? [[own, errorsByGap[baseline][i]!] as const] : []));
    const [own, other] = [pairs.map((p) => p[0]), pairs.map((p) => p[1])];
    const test = wilcoxon(own, other);
    tests[baseline] = { gaps: test?.n ?? 0, p: test?.p ?? null, r: test?.r ?? 0, delta: pairs.length ? cliffsDelta(own, other) : 0, meanDifferenceM: pairs.length ? mean(own) - mean(other) : 0 };
  }
  return { visible, guesses: all, result: { hidden: hidden.length, gaps, metrics, tests } };
}

/** Five significant digits are more than the data supports, and keep what is stored readable. */
export const rounded = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_, v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? Number(v.toPrecision(5)) : v))) as T;
