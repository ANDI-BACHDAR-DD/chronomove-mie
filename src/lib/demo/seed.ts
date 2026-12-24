import { createHash } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { DATASET_VERSION, unpack, type PackedTrajectory, type StoredBenchmark } from "../dataset/build";
import generatedBenchmarks from "../dataset/generated/benchmarks.json";
import generatedTrajectories from "../dataset/generated/trajectories.json";
import { CITIES, type City } from "../dataset/modes";
import { placesOf, routesOf } from "../dataset/source";
import { asServer, type Tx } from "../db/client";
import { lineString, point, polygon } from "../db/geo";
import { benchmarkRuns, privacyExperiments, studyAreas, trajectories } from "../db/schema";

export const DEMO_EMAIL = "demo@chronomove.research";

const DAY = 86_400_000;

const AREAS: Record<City, { name: string; description: string; center: [number, number]; zoom: number }> = {
  ZRH: { name: "Zurich multimodal corridor", description: "From the main station over Limmatquai to ETH Zentrum, and up to the Uetliberg ridge. Tram, bicycle, car, and a lot on foot, on steep ground.", center: [8.5203, 47.3612], zoom: 11.6 },
  JOG: { name: "Yogyakarta mixed-mobility corridor", description: "From Kotabaru and the UGM campus to Malioboro, and north to Kaliurang on the slope of Mount Merapi. Motorcycles, cars, bicycles and trails.", center: [110.4005, -7.7002], zoom: 10.8 },
};

/** The same id after every rebuild, so a link to a sample keeps working. Shaped like a version 4 UUID. */
export function stableId(name: string): string {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const areaId = (city: City) => stableId(`chronomove-area:${city}`);
export const trajectoryId = (label: string) => stableId(`chronomove-trajectory:${label}`);

/**
 * Puts the benchmark dataset into the database when it is missing or older than this build, and clears what demo visitors
 * left behind a day ago. The samples belong to the demo account and are readable for everyone who is signed in.
 * The lock makes visitors who arrive together share one build. Returns whether it built.
 */
export async function seedDemo({ userId, now = new Date() }: { userId: string; now?: Date }): Promise<boolean> {
  return asServer(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('chronomove-samples'))`);
    const yesterday = new Date(now.getTime() - DAY);
    for (const table of [benchmarkRuns, privacyExperiments, trajectories, studyAreas]) {
      await tx.delete(table).where(and(eq(table.ownerId, userId), eq(table.isSample, false), lt(table.createdAt, yesterday)));
    }
    const current = await tx.select({ version: studyAreas.datasetVersion }).from(studyAreas).where(eq(studyAreas.isSample, true));
    if (current.length === CITIES.length && current.every((a) => a.version === DATASET_VERSION)) return false;
    for (const city of CITIES) await buildArea(tx, userId, city);
    return true;
  });
}

async function buildArea(tx: Tx, ownerId: string, city: City) {
  const id = areaId(city);
  const { name, description, center, zoom } = AREAS[city];
  const values = { name, description, centerLng: center[0], centerLat: center[1], zoomLevel: zoom, datasetVersion: DATASET_VERSION };
  // Updated in place: deleting an area would take the visitors' own trajectories in it along.
  await tx.insert(studyAreas).values({ id, ownerId, cityCode: city, isSample: true, ...values }).onConflictDoUpdate({ target: studyAreas.id, set: values });
  await tx.delete(benchmarkRuns).where(and(eq(benchmarkRuns.studyAreaId, id), eq(benchmarkRuns.isSample, true)));
  await tx.execute(sql`delete from chronomove.spatial_pois where study_area_id = ${id}`);
  await tx.execute(sql`delete from chronomove.network_lines where study_area_id = ${id}`);

  for (const p of placesOf(city)) {
    await tx.execute(sql`insert into chronomove.spatial_pois (study_area_id, key, name, category, landmark_salience_score, osm_ref, geom, zone_name, zone_polygon)
      values (${id}, ${p.key}, ${p.name}, ${p.category}, ${p.salience}, ${p.osm}, ${point(p.at)}, ${p.zone}, ${p.polygon ? polygon(p.polygon) : null})`);
  }
  for (const r of routesOf(city)) {
    await tx.execute(sql`insert into chronomove.network_lines (study_area_id, key, profile, source, geom) values (${id}, ${r.id}, ${r.profile}, ${r.source}, ${lineString(r.line)})`);
  }
  for (const t of (generatedTrajectories as unknown as PackedTrajectory[]).filter((t) => t.city === city)) {
    const points = JSON.stringify(unpack(t));
    // In place as well, for the visitors' own benchmark runs of it.
    await tx.execute(sql`insert into chronomove.trajectories (id, owner_id, study_area_id, agent_label, title, source, primary_mode, points_json, is_sample)
      values (${trajectoryId(t.label)}, ${ownerId}, ${id}, ${t.label}, ${t.title}, 'SIMULATED', ${t.primary}, ${points}::jsonb, true)
      on conflict (id) do update set title = excluded.title, primary_mode = excluded.primary_mode, points_json = excluded.points_json`);
  }
  const runs = (generatedBenchmarks as unknown as StoredBenchmark[]).filter((r) => r.city === city);
  await tx.insert(benchmarkRuns).values(runs.map((r) => ({
    ownerId, studyAreaId: id, trajectoryId: trajectoryId(r.label), dropoutRate: r.rate, dropoutPattern: r.pattern, seed: r.seed,
    hiddenPoints: r.hidden, gaps: r.gaps, metricsByMethod: r.metrics, statisticalTests: r.tests, isSample: true,
  })));
}
