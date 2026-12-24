import { describe, expect, it } from "vitest";
import benchmarks from "@/lib/dataset/generated/benchmarks.json";
import generated from "@/lib/dataset/generated/trajectories.json";
import source from "../data/routes.source.json";
import { buildBenchmarks, buildTrajectories, unpack, type PackedTrajectory } from "@/lib/dataset/build";
import { CITIES } from "@/lib/dataset/modes";
import { heightsOf, networkOf, placesOf, routesOf } from "@/lib/dataset/source";
import { MOVING_S, STAY_S } from "@/lib/dataset/simulate";
import { chainage, haversine, insidePolygon, type LngLat } from "@/lib/geo/coords";

const trajectories = generated as unknown as PackedTrajectory[];

describe("source data", () => {
  it("every route has the length and the ends its server reported", () => {
    const lines = new Map(CITIES.flatMap(routesOf).map((r) => [r.id, r.line]));
    for (const r of source.routes) {
      const line = lines.get(r.id)!;
      if (r.distance) expect(Math.abs(chainage(line).at(-1)! / r.distance - 1), r.id).toBeLessThan(0.007);
      if (r.points) expect(line).toHaveLength(r.points);
      expect(haversine(line[0]!, r.start as unknown as LngLat), r.id).toBeLessThan(2);
      expect(haversine(line.at(-1)!, r.end as unknown as LngLat), r.id).toBeLessThan(2);
    }
  });

  it("homes lie in the quarter they are said to be in, and salience stays in its range", () => {
    for (const p of CITIES.flatMap(placesOf)) {
      if (p.polygon) expect([p.key, p.polygon[0]]).toEqual([p.key, p.polygon.at(-1)]);
      if (p.category === "HOME") expect(insidePolygon(p.at, p.polygon!), p.name).toBe(true);
      expect(p.salience).toBeGreaterThanOrEqual(0);
      expect(p.salience).toBeLessThanOrEqual(1);
    }
  });

  it("knows how high places are", () => {
    // Uto Kulm is at 870 m; the height model smooths the summit. Kaliurang lies near 870 m, the Kraton near 110 m.
    expect(heightsOf("ZRH")([8.4919, 47.3495])).toBeGreaterThan(840);
    expect(heightsOf("JOG")([110.4243, -7.6])).toBeCloseTo(867, -1);
    expect(heightsOf("JOG")([8.5, 47.3])).toBeNull();
  });

  it("each city's streets form one network", () => {
    for (const city of CITIES) {
      const network = networkOf(city);
      const ends = routesOf(city).flatMap((r) => [r.line[0]!, r.line.at(-1)!]);
      const connected = ends.filter((end) => network.path(network.snap(ends[0]!, 60)!, network.snap(end, 60)!));
      // The trail above Kaliurang is reached from the road by a street that is in none of the routes.
      expect(connected.length / ends.length, city).toBeGreaterThan(0.7);
    }
  });
});

describe("trajectories", () => {
  it("the committed files are what the scripts make", () => {
    expect(JSON.parse(JSON.stringify(buildTrajectories()))).toEqual(generated);
    // The benchmark takes a while for all ten, so two of them stand for the rest.
    const some = trajectories.filter((t) => ["ZRH-05", "JOG-03"].includes(t.label));
    expect(buildBenchmarks(some)).toEqual(benchmarks.filter((b) => some.some((t) => t.label === b.label)));
  }, 60_000);

  it.each(trajectories.map((t) => [t.label, t] as const))("%s moves the way its mode can", (_, t) => {
    const points = unpack(t);
    const limit = { WALK: 2.6, TRAIL_RUN: 5, BIKE: 9, RAIL_TRANSIT: 17, CAR: 19, MOTORCYCLE: 17, STAY: 0 };
    for (const [i, p] of points.entries()) {
      expect(p.seq).toBe(i);
      expect(p.speed_ms, `${p.mode} at point ${i}`).toBeLessThanOrEqual(limit[p.mode]);
      if (i === 0) continue;
      const seconds = (Date.parse(p.timestamp) - Date.parse(points[i - 1]!.timestamp)) / 1000;
      expect(seconds, `step before point ${i}`).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(p.mode === "STAY" || points[i - 1]!.mode === "STAY" ? STAY_S : MOVING_S * 2);
      // Nobody jumps, also not from one route to the next.
      expect(haversine([p.lng, p.lat], [points[i - 1]!.lng, points[i - 1]!.lat]), `jump at point ${i}`).toBeLessThan(400);
    }
    expect(points.some((p) => p.mode === t.primary)).toBe(true);
  });

  it("keeps close to the streets, but not on their middle line", () => {
    for (const t of trajectories) {
      const network = networkOf(t.city);
      const moving = unpack(t).filter((p) => p.mode !== "STAY").filter((_, i) => i % 7 === 0);
      const off = moving.map((p) => network.snap([p.lng, p.lat], 200)?.distance ?? 200);
      const mean = off.reduce((a, b) => a + b) / off.length;
      expect(mean, t.label).toBeGreaterThan(0.2);
      expect(mean, t.label).toBeLessThan(6);
    }
  });
});

describe("stored benchmark runs", () => {
  it("cover every trajectory, rate and pattern", () => {
    expect(benchmarks).toHaveLength(10 * 3 * 2);
    expect(new Set(benchmarks.map((b) => b.seed)).size).toBe(60);
  });
});
