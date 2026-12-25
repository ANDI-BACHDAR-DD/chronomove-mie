import type { City } from "../dataset/modes";
import { networkOf } from "../dataset/source";
import { haversine } from "../geo/coords";
import { experiment, rounded, type Experiment, type Track } from "./benchmark";
import type { Network } from "./network";
import { METHODS, type Method } from "./reconstruct";
import { seedOf, type LabSetup } from "./setup";
import { mean } from "./stats";

/** Points in a row that were hidden, as positions in the track. The points before and after are visible. */
export type Gap = { from: number; to: number; /** Points on the move in it. */ moving: number; /** Their mean error for each method, in metres. */ error: Record<Method, number | null> };
/** Errors of the hidden points on the move, from the 10th to the 90th percentile. */
export type Spread = { p10: number; p25: number; p50: number; p75: number; p90: number };
export type LabView = Experiment & { seed: string; gaps: Gap[]; spread: Record<Method, Spread> | null };

/** The value below which a share of the sorted values lies, between the two closest ones. */
export function quantile(sorted: readonly number[], share: number): number {
  const at = share * (sorted.length - 1);
  const low = Math.floor(at);
  return sorted[low]! + (at - low) * ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!);
}

/** Everything the lab shows for one setup. The numbers are the ones a saved run gets, rounded in the same way. */
export function labView(track: Track, network: Network, key: string, setup: LabSetup): LabView {
  const rate = setup.rate / 100;
  const seed = seedOf(key, setup.pattern, rate, setup.draw);
  const run = experiment(track, network, { rate, pattern: setup.pattern, seed });

  const errors = Object.fromEntries(METHODS.map((m) => [m, [] as number[]])) as Record<Method, number[]>;
  const gaps: Gap[] = [];
  let next = 0;
  for (let i = 0; i < track.length; i++) {
    if (run.visible[i]) continue;
    const from = i;
    const own = Object.fromEntries(METHODS.map((m) => [m, [] as number[]])) as Record<Method, number[]>;
    let moving = 0;
    for (; i < track.length && !run.visible[i]; i++, next++) {
      if (!track[i]!.moving) continue;
      moving++;
      for (const m of METHODS) {
        const guess = run.guesses[m][next];
        if (guess) own[m].push(haversine(track[i]!.at, guess));
      }
    }
    for (const m of METHODS) errors[m].push(...own[m]);
    gaps.push({ from, to: i - 1, moving, error: Object.fromEntries(METHODS.map((m) => [m, own[m].length ? mean(own[m]) : null])) as Gap["error"] });
  }
  const spread = METHODS.every((m) => errors[m].length)
    ? (Object.fromEntries(METHODS.map((m) => {
        const sorted = errors[m].sort((a, b) => a - b);
        return [m, { p10: quantile(sorted, 0.1), p25: quantile(sorted, 0.25), p50: quantile(sorted, 0.5), p75: quantile(sorted, 0.75), p90: quantile(sorted, 0.9) }];
      })) as Record<Method, Spread>)
    : null;
  return { ...run, result: rounded(run.result), seed, gaps, spread };
}

const networks = new Map<City, Network>();
/** Building the graph takes longer than using it, so each city's is kept. */
export function networkFor(city: City): Network {
  let network = networks.get(city);
  if (!network) networks.set(city, (network = networkOf(city)));
  return network;
}
