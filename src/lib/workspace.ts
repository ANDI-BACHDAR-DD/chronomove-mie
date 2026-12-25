import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { cache } from "react";
import type { PlanPlace, PlanZone } from "@/components/charts/corridor";
import type { City, Mode, PlaceCategory } from "./dataset/modes";
import { asUser, type Tx } from "./db/client";
import { benchmarkRuns, privacyExperiments, studyAreas, trajectories } from "./db/schema";
import type { LngLat } from "./geo/coords";
import type { Run } from "./lab/summary";
import type { User } from "./auth";
import type { Point } from "./dataset/simulate";

/** What the pages read. Everything runs as the signed-in person, so row-level security decides what comes back. */

const line = (json: { coordinates: LngLat[] }) => json.coordinates;

const areaOf = async (tx: Tx, city: City) => (await tx.select({ id: studyAreas.id, name: studyAreas.name, description: studyAreas.description, city: studyAreas.cityCode }).from(studyAreas).where(and(eq(studyAreas.cityCode, city), eq(studyAreas.isSample, true))))[0];

const streetsOf = async (tx: Tx, area: string, metres: number) =>
  // Simplified by about as many metres as the drawing can show. A degree of latitude is 111 km.
  (await tx.execute<{ line: { coordinates: LngLat[] } }>(sql`select extensions.st_asgeojson(extensions.st_simplify(geom, ${metres / 111_000}), 5)::json as line from chronomove.network_lines where study_area_id = ${area} order by key`)).map((r) => line(r.line));

export type Place = PlanPlace & { key: string; osm: string | null; zone: string | null };
async function placesOf(tx: Tx, area: string): Promise<{ places: Place[]; zones: PlanZone[] }> {
  const rows = await tx.execute<{ key: string; name: string; category: PlaceCategory; salience: number; osm: string | null; zone: string | null; lng: number; lat: number; ring: { coordinates: LngLat[][] } | null }>(sql`
    select key, name, category, landmark_salience_score as salience, osm_ref as osm, zone_name as zone, extensions.st_x(geom) as lng, extensions.st_y(geom) as lat, extensions.st_asgeojson(zone_polygon, 5)::json as ring
    from chronomove.spatial_pois where study_area_id = ${area} order by category, landmark_salience_score desc, name`);
  return {
    places: rows.map(({ lng, lat, ring: _, ...p }) => ({ ...p, at: [lng, lat] })),
    zones: rows.flatMap((p) => (p.zone && p.ring ? [{ name: p.zone, ring: p.ring.coordinates[0]! }] : [])),
  };
}

type StayRow = { id: string; from_seq: number; to_seq: number; place: string | null };
/** The days of a corridor with all their points, for a map on which every one of them can be clicked. */
async function daysOf(tx: Tx, area: string): Promise<{ id: string; points: Point[]; stays: { from: number; to: number; place: string | null }[] }[]> {
  const rows = await tx.select({ id: trajectories.id, points: trajectories.pointsJson }).from(trajectories).where(eq(trajectories.studyAreaId, area));
  const stays = await tx.execute<StayRow>(sql`select t.id, s.from_seq, s.to_seq, s.place from chronomove.trajectories t cross join lateral chronomove.marked_stays(t.id) s where t.study_area_id = ${area}`);
  return rows.map((r) => ({ ...r, stays: stays.filter((s) => s.id === r.id).map((s) => ({ from: s.from_seq, to: s.to_seq, place: s.place })) }));
}

export type TrajectoryLine = { id: string; label: string; title: string; mode: Mode; points: number; metres: number; seconds: number; startedAt: Date; simulated: boolean; line: LngLat[] };
async function trajectoriesOf(tx: Tx, area: string): Promise<TrajectoryLine[]> {
  const rows = await tx.execute<Omit<TrajectoryLine, "line" | "startedAt"> & { line: { coordinates: LngLat[] }; startedAt: string }>(sql`
    select id, agent_label as label, title, primary_mode as mode, point_count as points, total_distance_m as metres, duration_seconds as seconds, started_at as "startedAt", source = 'SIMULATED' as simulated,
           extensions.st_asgeojson(extensions.st_simplify(extensions.st_force2d(route_geom), 0.00008), 5)::json as line
    from chronomove.trajectories where study_area_id = ${area} order by is_sample desc, agent_label`);
  return rows.map((r) => ({ ...r, startedAt: new Date(r.startedAt), line: line(r.line) }));
}

const runColumns = { city: studyAreas.cityCode, rate: benchmarkRuns.dropoutRate, pattern: benchmarkRuns.dropoutPattern, metrics: benchmarkRuns.metricsByMethod, tests: benchmarkRuns.statisticalTests };
/** The runs of the built-in benchmark. A visitor's own runs never enter its averages. */
export const sampleRuns = cache((user: User): Promise<Run[]> =>
  asUser(user, (tx) => tx.select(runColumns).from(benchmarkRuns).innerJoin(studyAreas, eq(studyAreas.id, benchmarkRuns.studyAreaId)).where(eq(benchmarkRuns.isSample, true))));

export const viewCity = cache((user: User, city: City) =>
  asUser(user, async (tx) => {
    const area = await areaOf(tx, city);
    if (!area) return null;
    return { area, streets: await streetsOf(tx, area.id, 8), ...(await placesOf(tx, area.id)), trajectories: await trajectoriesOf(tx, area.id), days: await daysOf(tx, area.id) };
  }));

export const viewTrajectory = cache((user: User, id: string) =>
  asUser(user, async (tx) => {
    const [found] = await tx.select({ id: trajectories.id, label: trajectories.agentLabel, title: trajectories.title, source: trajectories.source, mode: trajectories.primaryMode, points: trajectories.pointsJson, metres: trajectories.totalDistanceM, seconds: trajectories.durationSeconds, startedAt: trajectories.startedAt, areaId: trajectories.studyAreaId, city: studyAreas.cityCode })
      .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).where(eq(trajectories.id, id));
    if (!found) return null;
    const stays = await tx.execute<{ from_seq: number; to_seq: number; place: string | null; category: PlaceCategory | null }>(sql`select from_seq, to_seq, place, category from chronomove.marked_stays(${id})`);
    const runs = await tx.select({ ...runColumns, id: benchmarkRuns.id, hidden: benchmarkRuns.hiddenPoints, gaps: benchmarkRuns.gaps }).from(benchmarkRuns).innerJoin(studyAreas, eq(studyAreas.id, benchmarkRuns.studyAreaId))
      .where(and(eq(benchmarkRuns.trajectoryId, id), eq(benchmarkRuns.isSample, true))).orderBy(sql`${benchmarkRuns.dropoutPattern} desc`, asc(benchmarkRuns.dropoutRate));
    return { ...found, stays: stays.map((s) => ({ from: s.from_seq, to: s.to_seq, place: s.place, category: s.category })), streets: await streetsOf(tx, found.areaId, 4), places: (await placesOf(tx, found.areaId)).places, runs };
  }));

export type TrackChoice = { id: string; label: string; title: string; city: City; simulated: boolean };
/** Every trajectory the lab can open: the ten samples, then the person's own. */
export const labChoices = cache((user: User): Promise<TrackChoice[]> =>
  asUser(user, async (tx) => (await tx.select({ id: trajectories.id, label: trajectories.agentLabel, title: trajectories.title, city: studyAreas.cityCode, simulated: trajectories.isSample })
    .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).orderBy(desc(trajectories.isSample), desc(studyAreas.cityCode), asc(trajectories.agentLabel)))));

/** The points of one trajectory, and the experiments this person saved with it. */
export const viewLab = cache((user: User, id: string) =>
  asUser(user, async (tx) => {
    const [found] = await tx.select({ id: trajectories.id, label: trajectories.agentLabel, title: trajectories.title, city: studyAreas.cityCode, simulated: trajectories.isSample, points: trajectories.pointsJson })
      .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).where(eq(trajectories.id, id));
    if (!found) return null;
    const saved = await tx.select({ id: benchmarkRuns.id, rate: benchmarkRuns.dropoutRate, pattern: benchmarkRuns.dropoutPattern, seed: benchmarkRuns.seed, metrics: benchmarkRuns.metricsByMethod, createdAt: benchmarkRuns.createdAt })
      .from(benchmarkRuns).where(and(eq(benchmarkRuns.trajectoryId, id), eq(benchmarkRuns.isSample, false))).orderBy(desc(benchmarkRuns.createdAt)).limit(50);
    return { ...found, saved };
  }));

export type OwnTrack = Omit<TrajectoryLine, "line" | "simulated"> & { city: City; saved: number };
export const ownTracks = cache((user: User) =>
  asUser(user, async (tx): Promise<OwnTrack[]> => (await tx.select({ id: trajectories.id, label: trajectories.agentLabel, title: trajectories.title, mode: trajectories.primaryMode, points: trajectories.pointCount, metres: trajectories.totalDistanceM, seconds: trajectories.durationSeconds, startedAt: trajectories.startedAt, city: studyAreas.cityCode,
    saved: sql<number>`(select count(*)::int from chronomove.benchmark_runs r where r.trajectory_id = "chronomove"."trajectories"."id")` })
    .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).where(eq(trajectories.source, "UPLOADED")).orderBy(desc(trajectories.createdAt)))));

export const savedPrivacy = cache((user: User, city: City) =>
  asUser(user, (tx) => tx.select({ id: privacyExperiments.id, epsilon: privacyExperiments.epsilon, adaptive: privacyExperiments.adaptiveMode, reporting: privacyExperiments.reporting, risk: privacyExperiments.reidentificationRiskPct, utility: privacyExperiments.utilityRetentionPct, createdAt: privacyExperiments.createdAt })
    .from(privacyExperiments).innerJoin(studyAreas, eq(studyAreas.id, privacyExperiments.studyAreaId)).where(eq(studyAreas.cityCode, city)).orderBy(desc(privacyExperiments.createdAt)).limit(50)));

/** The whole days of a city: its samples, and the last few tracks this person added. */
export const viewDays = cache((user: User, city: City) =>
  asUser(user, async (tx) => {
    const days = (sample: boolean) => tx.select({ id: trajectories.id, label: trajectories.agentLabel, title: trajectories.title, simulated: trajectories.isSample, points: trajectories.pointsJson })
      .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).where(and(eq(studyAreas.cityCode, city), eq(trajectories.isSample, sample)));
    return [...(await days(true).orderBy(asc(trajectories.agentLabel))), ...(await days(false).orderBy(desc(trajectories.createdAt)).limit(5))];
  }));
