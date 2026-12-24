import type { LngLat } from "../geo/coords";
import { benchmark, type Benchmark, type Track } from "../lab/benchmark";
import { DROPOUT_PATTERNS, type DropoutPattern } from "../lab/dropout";
import { MODES, type City, type Mode, type PointMode } from "./modes";
import { PLANS } from "./plan";
import { simulate, type Point } from "./simulate";
import { heightsOf, networkOf, placesOf, routesOf } from "./source";

/** Raise this when the generated files change: the seeder replaces the samples of an older version. */
export const DATASET_VERSION = 1;

export const DROPOUT_RATES = [0.5, 0.8, 0.95] as const;

/** A point as numbers, to keep the file small: seconds since the start, lat, lng, height, speed, and the mode's index (−1 is a stay). */
type Packed = [seconds: number, lat: number, lng: number, ele: number, speed: number, mode: number];
export type PackedTrajectory = { label: string; city: City; title: string; primary: Mode; start: string; points: Packed[] };
export type StoredBenchmark = { label: string; city: City; rate: number; pattern: DropoutPattern; seed: string } & Benchmark;

export function buildTrajectories(): PackedTrajectory[] {
  return PLANS.map((plan) => {
    const [routes, places] = [new Map(routesOf(plan.city).map((r) => [r.id, r.line])), new Map(placesOf(plan.city).map((p) => [p.key, p.at]))];
    const find = <T>(from: Map<string, T>, key: string) => {
      const found = from.get(key);
      if (!found) throw new Error(`${plan.label} uses ${key}, which is not in the source files`);
      return found;
    };
    const points = simulate(plan, { route: (id) => find(routes, id), place: (key) => find(places, key), heights: heightsOf(plan.city) });
    const start = points[0]!.timestamp;
    return { label: plan.label, city: plan.city, title: plan.title, primary: plan.primary, start, points: points.map((p): Packed => [(Date.parse(p.timestamp) - Date.parse(start)) / 1000, p.lat, p.lng, p.ele, p.speed_ms, MODES.indexOf(p.mode as Mode)]) };
  });
}

export const unpack = (t: PackedTrajectory): Point[] =>
  t.points.map(([seconds, lat, lng, ele, speed, mode], seq) => ({ seq, lat, lng, ele, timestamp: new Date(Date.parse(t.start) + seconds * 1000).toISOString(), speed_ms: speed, mode: (MODES[mode] ?? "STAY") as PointMode }));

export const toTrack = (points: readonly Pick<Point, "lat" | "lng" | "timestamp" | "mode">[]): Track =>
  points.map((p) => ({ t: Date.parse(p.timestamp) / 1000, at: [p.lng, p.lat] as LngLat, moving: p.mode !== "STAY" }));

/** Every trajectory at three dropout rates and with both patterns. */
export function buildBenchmarks(trajectories: readonly PackedTrajectory[]): StoredBenchmark[] {
  const world = { ZRH: { network: networkOf("ZRH"), heights: heightsOf("ZRH") }, JOG: { network: networkOf("JOG"), heights: heightsOf("JOG") } };
  return trajectories.flatMap((trajectory) => {
    const track = toTrack(unpack(trajectory));
    const { network, heights } = world[trajectory.city];
    return DROPOUT_PATTERNS.flatMap((pattern) =>
      DROPOUT_RATES.map((rate) => {
        const seed = `${trajectory.label}:${pattern}:${rate}`;
        return { label: trajectory.label, city: trajectory.city, rate, pattern, seed, ...rounded(benchmark(track, network, heights, { rate, pattern, seed })) };
      }),
    );
  });
}

/** Four significant digits are more than the simulation supports, and keep the file readable. */
const rounded = <T>(value: T): T => JSON.parse(JSON.stringify(value, (_, v: unknown) => (typeof v === "number" && !Number.isInteger(v) ? Number(v.toPrecision(5)) : v))) as T;
