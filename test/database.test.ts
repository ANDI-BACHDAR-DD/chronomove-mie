import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { CITIES } from "@/lib/dataset/modes";
import { asServer, asUser, type Actor } from "@/lib/db/client";
import { benchmarkRuns, networkLines, spatialPois, studyAreas, trajectories } from "@/lib/db/schema";
import { areaId, seedDemo, trajectoryId } from "@/lib/demo/seed";
import { deleteTrack, saveTrack } from "@/lib/import/save";
import { deleteExperiment, saveExperiment } from "@/lib/lab/save";
import { placesOf } from "@/lib/dataset/source";
import { shift } from "@/lib/geo/coords";
import { outcomeOf } from "@/lib/privacy/outcome";
import { deletePrivacy, savePrivacy } from "@/lib/privacy/save";
import { placeAt } from "@/lib/semantics/places";
import { labChoices, ownTracks, sampleRuns, savedPrivacy, viewLab, viewTrajectory } from "@/lib/workspace";
import { admin, CHECK, DENIED, failsWith, signUp } from "./support/fixtures";

let demo: string;
let anna: string;
let budi: string;
/** The parts of a signed-in person that the queries do not look at. */
const person = { email: "", name: "", isDemo: false, session: null };
const visit = (session: string): Actor => ({ id: demo, session });

const track = (change: (points: Record<string, unknown>[]) => void = () => {}) => {
  const points: Record<string, unknown>[] = Array.from({ length: 5 }, (_, i) => ({ seq: i, lat: 47.37 + i * 0.001, lng: 8.54, ele: 400 + i, timestamp: new Date(Date.UTC(2026, 11, 15, 7, i)).toISOString(), speed_ms: 1.8, mode: "WALK" }));
  change(points);
  return JSON.stringify(points);
};
const upload = (actor: Actor, points = track(), { owner = typeof actor === "string" ? actor : actor.id, session = typeof actor === "string" ? null : (actor.session ?? null), source = "UPLOADED", area = areaId("ZRH") } = {}) =>
  asUser(actor, async (tx) => (await tx.execute<{ id: string }>(sql`insert into chronomove.trajectories (owner_id, study_area_id, agent_label, title, source, primary_mode, points_json, session_key)
    values (${owner}, ${area}, 'Mine', 'My walk', ${source}, 'WALK', ${points}::jsonb, ${session}) returning id`))[0]!.id);

beforeAll(async () => {
  [demo, anna, budi] = [await signUp({ demo: true }), await signUp({ name: "Anna" }), await signUp({ name: "Budi" })];
  await seedDemo({ userId: demo });
});

describe("the benchmark samples", () => {
  it("are complete, and compiled by PostGIS from their points", async () => {
    const rows = await admin`select t.agent_label, t.point_count, t.total_distance_m, t.duration_seconds, jsonb_array_length(points_json) as n,
        extensions.st_npoints(route_geom) as vertices, extensions.st_ndims(route_geom) as dims, extensions.st_srid(route_geom) as srid, (points_json -> 0 ->> 'timestamp')::timestamptz = started_at as starts
      from chronomove.trajectories t where is_sample order by 1`;
    expect(rows).toHaveLength(10);
    for (const r of rows) {
      expect(r).toMatchObject({ point_count: r.n, vertices: r.n, dims: 3, srid: 4326, starts: true });
      expect(r.total_distance_m).toBeGreaterThan(3000);
      expect(r.duration_seconds).toBeGreaterThan(3600);
    }
    const [counts] = await admin`select (select count(*)::int from chronomove.benchmark_runs) runs, (select count(*)::int from chronomove.spatial_pois) places, (select count(*)::int from chronomove.network_lines) lines, (select count(*)::int from chronomove.study_areas) areas`;
    expect(counts).toEqual({ runs: 60, places: 29, lines: 19, areas: 2 });
  });

  it("are not built twice, also when visitors arrive together, and come back after an update", async () => {
    expect(await Promise.all([1, 2, 3].map(() => seedDemo({ userId: demo })))).toEqual([false, false, false]);
    await admin`update chronomove.study_areas set dataset_version = 99 where city_code = 'JOG'`;
    const own = await upload(anna, track(), { area: areaId("JOG") });
    expect(await seedDemo({ userId: demo })).toBe(true);
    const [after] = await admin`select (select count(*)::int from chronomove.benchmark_runs) runs, (select count(*)::int from chronomove.trajectories where id = ${own}) own`;
    expect(after).toEqual({ runs: 60, own: 1 });
  });

  it("are readable for everyone who is signed in, and changeable for nobody", async () => {
    for (const actor of [anna, visit("s1")]) {
      const [areas, places, lines, runs] = await asUser(actor, async (tx) => [await tx.select().from(studyAreas), await tx.select().from(spatialPois), await tx.select().from(networkLines), await tx.select().from(benchmarkRuns)] as const);
      expect([areas.length, places.length, lines.length, runs.length]).toEqual([2, 29, 19, 60]);
      const id = trajectoryId("ZRH-01");
      const changed = await asUser(actor, (tx) => tx.execute(sql`update chronomove.trajectories set title = 'Hacked' where id = ${id} returning id`));
      const deleted = await asUser(actor, (tx) => tx.execute(sql`delete from chronomove.trajectories where id = ${id} returning id`));
      const places2 = await asUser(actor, (tx) => tx.execute(sql`delete from chronomove.spatial_pois returning id`));
      expect([changed.length, deleted.length, places2.length]).toEqual([0, 0, 0]);
      expect(await failsWith(asUser(actor, (tx) => tx.execute(sql`update chronomove.benchmark_runs set hidden_points = 1`)))).toBe(DENIED);
    }
  });
});

describe("a member", () => {
  it("sees and changes only their own trajectories", async () => {
    const id = await upload(anna);
    const count = (actor: Actor) => asUser(actor, async (tx) => (await tx.select({ id: trajectories.id }).from(trajectories).where(eq(trajectories.id, id))).length);
    expect([await count(anna), await count(budi), await count(visit("s1"))]).toEqual([1, 0, 0]);
    const changed = await asUser(budi, (tx) => tx.execute(sql`delete from chronomove.trajectories where id = ${id} returning id`));
    expect(changed).toHaveLength(0);
  });

  it("cannot write in someone else's name, pass an upload for a sample, or mark it as one", async () => {
    expect(await failsWith(upload(anna, track(), { owner: budi }))).toBe(DENIED);
    expect(await failsWith(upload(anna, track(), { source: "SIMULATED" }))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.execute(sql`insert into chronomove.study_areas (owner_id, name, city_code, center_lat, center_lng, is_sample) values (${anna}, 'Fake', 'ZRH', 0, 0, true)`)))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.execute(sql`insert into chronomove.trajectories (owner_id, study_area_id, agent_label, title, source, primary_mode, points_json, total_distance_m) values (${anna}, ${areaId("ZRH")}, 'x', 'x', 'UPLOADED', 'WALK', ${track()}::jsonb, 1)`)))).toBe(DENIED);
  });

  it("cannot put anything into an area they cannot see, or record a run of a trajectory they cannot see", async () => {
    const area = randomUUID();
    await asUser(anna, (tx) => tx.execute(sql`insert into chronomove.study_areas (id, owner_id, name, city_code, center_lat, center_lng) values (${area}, ${anna}, 'Private', 'ZRH', 47.3, 8.5)`));
    expect(await failsWith(upload(budi, track(), { area }))).toBe(DENIED);
    expect(await failsWith(asUser(budi, (tx) => tx.execute(sql`insert into chronomove.network_lines (study_area_id, key, profile, source, geom) values (${area}, 'x', 'foot', 'x', extensions.st_geomfromtext('LINESTRING(8 47, 8.1 47)', 4326))`)))).toBe(DENIED);
    const hidden = await upload(anna);
    const run = (actor: string, trajectory: string, inArea: string) => asUser(actor, (tx) => tx.execute(sql`insert into chronomove.benchmark_runs (owner_id, study_area_id, trajectory_id, dropout_rate, dropout_pattern, seed, hidden_points, gaps, metrics_by_method, statistical_tests)
      select ${actor}, ${inArea}, ${trajectory}, 0.5, 'RANDOM', 's', 1, 1, metrics_by_method, statistical_tests from chronomove.benchmark_runs where is_sample limit 1`));
    expect(await failsWith(run(budi, hidden, areaId("ZRH")))).toBe(DENIED);
    // A trajectory is counted for the area it lies in, not for another one.
    expect(await failsWith(run(anna, hidden, areaId("JOG")))).toBe(DENIED);
    expect(await failsWith(run(anna, hidden, areaId("ZRH")))).toBeUndefined();
  });

  it("without a name sees nothing at all", async () => {
    const rows = await asServer(async (tx) => {
      await tx.execute(sql`set local role chronomove_member`);
      return tx.select().from(studyAreas);
    });
    expect(rows).toHaveLength(0);
  });
});

describe("demo visitors", () => {
  it("share an account and not their work", async () => {
    const id = await upload(visit("s1"));
    const sees = (actor: Actor) => asUser(actor, async (tx) => (await tx.select({ id: trajectories.id }).from(trajectories).where(eq(trajectories.id, id))).length);
    expect([await sees(visit("s1")), await sees(visit("s2"))]).toEqual([1, 0]);
    expect(await failsWith(upload(visit("s1"), track(), { session: "s2" }))).toBe(DENIED);
    const renamed = await asUser(visit("s1"), (tx) => tx.execute(sql`update chronomove.profiles set full_name = 'Mine now' returning id`));
    expect(renamed).toHaveLength(0);
  });

  it("leave nothing behind after a day, and members keep theirs", async () => {
    const [visitor, member] = [await upload(visit("s3")), await upload(anna)];
    await admin`update chronomove.trajectories set created_at = now() - interval '25 hours' where id in ${admin([visitor, member])}`;
    await seedDemo({ userId: demo });
    const left = await admin`select id from chronomove.trajectories where id in ${admin([visitor, member])}`;
    expect(left.map((r) => r.id)).toEqual([member]);
  });

  it("cannot lock out the next visitor", async () => {
    await expect(admin`update auth.users set encrypted_password = 'x' where id = ${demo}`).rejects.toThrow("demo account cannot be changed");
  });
});

describe("points of a trajectory", () => {
  it.each([
    ["wrong numbers", (p) => { p[2]!.seq = 7; }],
    ["a place off the globe", (p) => { p[2]!.lat = 91; }],
    ["a missing longitude", (p) => { delete p[2]!.lng; }],
    ["time that stands still", (p) => { p[2]!.timestamp = p[1]!.timestamp; }],
    ["an unknown mode", (p) => { p[2]!.mode = "ROCKET"; }],
    ["a single point", (p) => { p.length = 1; }],
  ] as [string, (p: Record<string, unknown>[]) => void][])("are refused with %s", async (_, change) => {
    expect(await failsWith(upload(anna, track(change)))).toBe(CHECK);
  });

  it("decide the length, whatever the server says", async () => {
    const id = await upload(anna);
    await asServer((tx) => tx.execute(sql`update chronomove.trajectories set total_distance_m = 1, point_count = 99 where id = ${id}`));
    const [row] = await admin`select total_distance_m, point_count from chronomove.trajectories where id = ${id}`;
    // Four steps of 0.001° of latitude at 47° north: 111.17 m each on the ellipsoid.
    expect(row!.point_count).toBe(5);
    expect(row!.total_distance_m).toBeCloseTo(444.7, 0);
  });
});

describe("places", () => {
  const placeAt = async (city: (typeof CITIES)[number], lng: number, lat: number) =>
    (await asUser(anna, (tx) => tx.execute<{ name: string; category: string }>(sql`select name, category from chronomove.place_at(${areaId(city)}, extensions.st_setsrid(extensions.st_makepoint(${lng}, ${lat}), 4326))`)))[0]?.name;

  it("are found by point, then by zone, then by distance", async () => {
    // The tram stop lies within the quarter of ZRH-01's home, and is still the stop.
    expect(await placeAt("ZRH", 8.4954, 47.3678)).toBe("Triemliplatz tram stop");
    expect(await placeAt("ZRH", 8.5482, 47.3764)).toBe("ETH Zentrum, main building");
    expect(await placeAt("JOG", 110.38, -7.76195)).toBe("Universitas Gadjah Mada (UGM)");
    expect(await placeAt("ZRH", 8.7, 47.5)).toBeUndefined();
  });

  it("name the stays of a commuter's day in order", async () => {
    const stays = await asUser(visit("s1"), (tx) => tx.execute<{ place: string; starts_at: string }>(sql`select place, starts_at from chronomove.marked_stays(${trajectoryId("ZRH-01")})`));
    expect(stays.map((s) => s.place)).toEqual(["Home of ZRH-01 (simulated)", "Triemliplatz tram stop", "ETH Zentrum, main building", expect.stringContaining("Zurich main station"), "Home of ZRH-01 (simulated)"]);
    const hidden = await upload(anna);
    expect(await asUser(budi, (tx) => tx.execute(sql`select * from chronomove.marked_stays(${hidden})`))).toHaveLength(0);
  });
});

describe("the workbench", () => {
  const walk = (n = 60, start = 47.378) => Array.from({ length: n }, (_, i): [number, number, number, number] => [1_780_000_000 + i * 10, 8.54 + i * 0.0002, start, 410]);
  const setup = { trajectory: trajectoryId("ZRH-05"), rate: 80, pattern: "RANDOM" as const, draw: 1 };

  it("saves an experiment with the results of the server, once for each setup", async () => {
    const { id, isNew } = await saveExperiment(anna, setup);
    expect(isNew).toBe(true);
    expect(await saveExperiment(anna, setup)).toEqual({ id, isNew: false });
    const [same] = await admin`select a.metrics_by_method = b.metrics_by_method and a.statistical_tests = b.statistical_tests and a.hidden_points = b.hidden_points and a.gaps = b.gaps and a.seed = b.seed as same
      from chronomove.benchmark_runs a, chronomove.benchmark_runs b where a.id = ${id} and b.is_sample and b.trajectory_id = a.trajectory_id and b.dropout_rate = 0.8 and b.dropout_pattern = 'RANDOM'`;
    expect(same!.same).toBe(true);
    // Budi has none of it, and cannot delete it. The averages of the site stay those of the samples.
    expect(await deleteExperiment(budi, id)).toBe(false);
    expect((await viewLab({ ...person, id: budi }, setup.trajectory))!.saved).toEqual([]);
    expect((await viewLab({ ...person, id: anna }, setup.trajectory))!.saved.map((s) => s.id)).toEqual([id]);
    expect(await sampleRuns({ ...person, id: anna })).toHaveLength(60);
    expect(await deleteExperiment(anna, id)).toBe(true);
  });

  it("refuses setups that the page cannot make, and tracks of others", async () => {
    await expect(saveExperiment(anna, { ...setup, rate: 10 })).rejects.toThrow();
    await expect(saveExperiment(anna, { ...setup, draw: 0 })).rejects.toThrow();
    const mine = await saveTrack(anna, { title: "Limmat walk", mode: "WALK", fixes: walk() });
    await expect(saveExperiment(budi, { ...setup, trajectory: mine })).rejects.toMatchObject({ status: 404 });
    expect((await saveExperiment(anna, { ...setup, trajectory: mine })).isNew).toBe(true);
    expect((await ownTracks({ ...person, id: anna })).find((t) => t.id === mine)).toMatchObject({ label: "GPS-01", city: "ZRH", points: 60, saved: 1 });
    expect(await deleteTrack(budi, mine)).toBe(false);
    expect(await deleteTrack(anna, mine)).toBe(true);
    expect(await admin`select 1 from chronomove.benchmark_runs where trajectory_id = ${mine}`).toHaveLength(0);
  });

  it("puts a track into its city, and keeps demo visitors apart", async () => {
    const id = await saveTrack(visit("w1"), { title: "Kaliurang", mode: "MOTORCYCLE", fixes: walk(60, -7.7).map(([t, lng, lat, ele]) => [t, lng + 101.83, lat, ele]) });
    const own = async (session: string) => (await labChoices({ ...person, id: demo, isDemo: true, session })).filter((c) => !c.simulated);
    expect(await own("w1")).toEqual([{ id, label: "GPS-01", title: "Kaliurang", city: "JOG", simulated: false }]);
    expect(await own("w2")).toEqual([]);
    expect(await viewTrajectory({ ...person, id: demo, isDemo: true, session: "w2" }, id)).toBeNull();
    expect((await viewTrajectory({ ...person, id: demo, isDemo: true, session: "w1" }, id))!.runs).toEqual([]);
  });

  it("explains what is wrong with a track, and stops at ten", async () => {
    await expect(saveTrack(budi, { title: "Berlin", mode: "WALK", fixes: walk(60, 52.5) })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("too far away") });
    await expect(saveTrack(budi, { title: "Back in time", mode: "WALK", fixes: walk().reverse() })).rejects.toThrow();
    for (let i = 0; i < 10; i++) await saveTrack(budi, { title: `Walk ${i}`, mode: "WALK", fixes: walk() });
    await expect(saveTrack(budi, { title: "One more", mode: "WALK", fixes: walk() })).rejects.toMatchObject({ status: 409 });
    expect((await ownTracks({ ...person, id: budi })).map((t) => t.label).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `GPS-${String(i + 1).padStart(2, "0")}`));
  });
});

describe("phase 3 in the database", () => {
  const setting = { city: "ZRH" as const, epsilon: 0.0123456, adaptive: true, reporting: "ONE_PER_PLACE" as const };

  it("saves a privacy setting with the results of the server, once, for its owner only", async () => {
    const { id, isNew } = await savePrivacy(anna, setting);
    expect(isNew).toBe(true);
    expect(await savePrivacy(anna, setting)).toEqual({ id, isNew: false });
    const [row] = await savedPrivacy({ ...person, id: anna }, "ZRH");
    const { riskPct, utilityPct } = outcomeOf("ZRH", { epsilon: 0.0123, adaptive: true, reporting: "ONE_PER_PLACE" });
    expect(row).toMatchObject({ id, epsilon: 0.0123, adaptive: true, reporting: "ONE_PER_PLACE", risk: riskPct, utility: utilityPct });
    expect(await savedPrivacy({ ...person, id: anna }, "JOG")).toEqual([]);
    expect(await savedPrivacy({ ...person, id: budi }, "ZRH")).toEqual([]);
    expect(await deletePrivacy(budi, id)).toBe(false);
    expect(await deletePrivacy(anna, id)).toBe(true);
    await expect(savePrivacy(anna, { ...setting, epsilon: 1 })).rejects.toThrow();
  });

  it("finds the same place in the browser as in the database, for every stay", async () => {
    for (const city of CITIES) {
      const places = placesOf(city);
      const around = places.flatMap((p) => [p.at, shift(p.at, 90, 40), shift(p.at, -250, 130), shift(p.at, 600, 0)]);
      for (const [lng, lat] of around) {
        const [row] = await asUser(anna, (tx) => tx.execute<{ name: string }>(sql`select name from chronomove.place_at(${areaId(city)}, extensions.st_setsrid(extensions.st_makepoint(${lng}, ${lat}), 4326))`));
        expect(placeAt(places, [lng, lat])?.place.name).toBe(row?.name);
      }
    }
  });

  it("keeps AI texts for the server alone", async () => {
    const key = "k".repeat(43);
    await asServer((tx) => tx.execute(sql`select chronomove_private.keep_ai_answer(${key}, '{"a":1}'::jsonb)`));
    expect((await asServer((tx) => tx.execute(sql`select chronomove_private.ai_answer(${key}) as answer`)))[0]).toEqual({ answer: { a: 1 } });
    expect(await failsWith(asUser(anna, (tx) => tx.execute(sql`select chronomove_private.ai_answer(${key})`)))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.execute(sql`select * from chronomove_private.ai_answers`)))).toBe(DENIED);
    expect(await failsWith(asServer((tx) => tx.execute(sql`select * from chronomove_private.ai_answers`)))).toBe(DENIED);
  });
});
