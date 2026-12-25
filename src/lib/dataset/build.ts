import type { LngLat } from "../geo/coords";
import { benchmark, rounded, type Benchmark, type Track } from "../lab/benchmark";
import { DROPOUT_PATTERNS, type DropoutPattern } from "../lab/dropout";
import { toGpx } from "../lab/export";
import { evaluate, GRID, prepare, REPORTING, type Outcome, type Prepared, type Reporting } from "../privacy/sandbox";
import { seedOf } from "../lab/setup";
import { CITIES, MODES, type City, type Mode, type PointMode } from "./modes";
import { PLANS } from "./plan";
import { simulate, type Point } from "./simulate";
import { heightsOf, networkOf, placesOf, routesOf } from "./source";

/** Raise this when the generated files change: the seeder replaces the samples of an older version. */
export const DATASET_VERSION = 2;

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
  const networks = { ZRH: networkOf("ZRH"), JOG: networkOf("JOG") };
  return trajectories.flatMap((trajectory) => {
    const track = toTrack(unpack(trajectory));
    return DROPOUT_PATTERNS.flatMap((pattern) =>
      DROPOUT_RATES.map((rate) => {
        const seed = seedOf(trajectory.label, pattern, rate);
        return { label: trajectory.label, city: trajectory.city, rate, pattern, seed, ...rounded(benchmark(track, networks[trajectory.city], { rate, pattern, seed })) };
      }),
    );
  });
}

/** One of the simulated days as a GPX file, for visitors who want to try the upload and have no track of their own at hand. */
export function buildExample(trajectories: readonly PackedTrajectory[]): string {
  const day = trajectories.find((t) => t.label === "ZRH-05")!;
  return toGpx(unpack(day).map((p) => ({ t: Date.parse(p.timestamp) / 1000, at: [p.lng, p.lat] as LngLat, ele: p.ele })), `${day.title} (simulated)`);
}

/** Three simulated people in one table, as an Indonesian data portal might hand it out: day and clock apart, day before month. */
export function buildTableExample(trajectories: readonly PackedTrajectory[]): string {
  const rows = trajectories.filter((t) => ["JOG-01", "JOG-02", "JOG-04"].includes(t.label)).flatMap((t) => unpack(t).map((p) => {
    const local = new Date(Date.parse(p.timestamp) + 7 * 3_600_000).toISOString();
    return [t.label, `${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)}`, local.slice(11, 19), p.lat, p.lng, p.ele].join(",");
  }));
  return `id_pengguna,tanggal,jam,lintang,bujur,ketinggian\n${rows.join("\n")}\n`;
}

/** The five people of a city, ready for the privacy sandbox. */
export const residentsOf = (city: City, trajectories: readonly PackedTrajectory[]): Prepared[] =>
  trajectories.filter((t) => t.city === city).map((t) => prepare({ label: t.label, points: toTrack(unpack(t)) }, placesOf(city)));

export type PrivacyCurve = { city: City; reporting: Reporting; adaptive: boolean; points: (Outcome & { epsilon: number })[] };
/** Risk against usefulness from one end of the slider to the other, for both ways of reporting and both kinds of noise. */
export const buildPrivacyCurves = (trajectories: readonly PackedTrajectory[]): PrivacyCurve[] =>
  CITIES.flatMap((city) => {
    const people = residentsOf(city, trajectories);
    return REPORTING.flatMap((reporting) =>
      [false, true].map((adaptive) => ({
        city, reporting, adaptive,
        points: rounded(evaluate(city, people, placesOf(city), GRID.map((epsilon) => ({ epsilon, adaptive, reporting })))).map((o, i) => ({ epsilon: GRID[i]!, ...o })),
      })));
  });
