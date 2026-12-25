import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clock, hourMarks } from "@/lib/charts/cube";
import { buildExample, toTrack, unpack, type PackedTrajectory, type StoredBenchmark } from "@/lib/dataset/build";
import benchmarksJson from "@/lib/dataset/generated/benchmarks.json";
import trajectoriesJson from "@/lib/dataset/generated/trajectories.json";
import { offsetOf } from "@/lib/format";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import { cityFor, ImportError, LIMITS, readTrack, toPoints, withoutEnds, type Fix } from "@/lib/import/track";
import { escapeLatex, toCsv, toGeoJson, toGpx, toLatex } from "@/lib/lab/export";
import { METHODS } from "@/lib/lab/reconstruct";
import { drawOf, seedKey, seedOf, setupFrom } from "@/lib/lab/setup";
import { comparable, coverage } from "@/lib/lab/summary";
import { labView, networkFor, quantile } from "@/lib/lab/view";
import { findStays } from "@/lib/semantics/stays";

const samples = trajectoriesJson as unknown as PackedTrajectory[];
const stored = benchmarksJson as unknown as StoredBenchmark[];
const sample = (label: string) => samples.find((t) => t.label === label)!;
const trackOf = (label: string) => toTrack(unpack(sample(label)));

const T0 = Date.UTC(2026, 5, 1, 6) / 1000;
/** Walks east from Zurich HB: one point every ten seconds, 14 m apart. */
const walk = (n: number, start: LngLat = [8.54, 47.378]): Fix[] => Array.from({ length: n }, (_, i) => { const [lng, lat] = shift(start, i * 14, 0); return { t: T0 + i * 10, lng, lat, ele: 410 }; });
const gpxOf = (fixes: Fix[], name = "Walk") => toGpx(fixes.map((f) => ({ t: f.t, at: [f.lng, f.lat], ele: f.ele })), name);
const refusal = (work: () => unknown) => { try { work(); } catch (error) { if (error instanceof ImportError) return error.message; throw error; } return null; };

describe("the lab", () => {
  it("shows the numbers of the built-in benchmark for the same setup", () => {
    for (const [label, pattern, rate] of [["ZRH-05", "RANDOM", 80], ["JOG-02", "BLACKOUT_BLOCKS", 95], ["JOG-05", "RANDOM", 50]] as const) {
      const known = stored.find((r) => r.label === label && r.pattern === pattern && r.rate === rate / 100)!;
      const view = labView(trackOf(label), networkFor(sample(label).city), label, { rate, pattern, draw: 1 });
      expect(view.seed).toBe(known.seed);
      expect(view.result).toEqual({ hidden: known.hidden, gaps: known.gaps, metrics: known.metrics, tests: known.tests });
    }
  });

  it("hides other points in the next draw, and the same ones when asked again", () => {
    const [track, network] = [trackOf("ZRH-05"), networkFor("ZRH")];
    const ask = (draw: number) => labView(track, network, "ZRH-05", { rate: 70, pattern: "RANDOM", draw });
    expect(ask(2)).toEqual(ask(2));
    expect(ask(2).visible).not.toEqual(ask(1).visible);
    expect(ask(2).result.hidden).toBe(ask(1).result.hidden);
  });

  it("describes every gap, and its gaps add up to the whole", () => {
    const track = trackOf("ZRH-04");
    const view = labView(track, networkFor("ZRH"), "ZRH-04", { rate: 85, pattern: "BLACKOUT_BLOCKS", draw: 3 });
    expect(view.gaps).toHaveLength(view.result.gaps);
    expect(view.gaps.reduce((sum, g) => sum + g.to - g.from + 1, 0)).toBe(view.result.hidden);
    for (const g of view.gaps) {
      expect(view.visible[g.from - 1] && view.visible[g.to + 1]).toBe(true);
      expect(view.visible.slice(g.from, g.to + 1)).not.toContain(true);
    }
    for (const m of METHODS) {
      const { p10, p25, p50, p75, p90 } = view.spread![m];
      expect([p10, p25, p50, p75, p90]).toEqual([p10, p25, p50, p75, p90].sort((a, b) => a - b));
    }
    // Every method that answers for all points: the mean over the gaps, weighted by their points, is the mean of the scorecard.
    const moving = view.gaps.reduce((sum, g) => sum + g.moving, 0);
    const linear = view.gaps.reduce((sum, g) => sum + g.moving * (g.error.LINEAR ?? 0), 0) / moving;
    expect(linear).toBeCloseTo(view.result.metrics.LINEAR.movingMaeM, 1);
  });

  it("takes quantiles as NumPy does by default", () => {
    expect([0, 0.1, 0.25, 0.5, 0.9, 1].map((q) => quantile([1, 2, 4, 8, 16], q))).toEqual([1, 1.4, 2, 4, expect.closeTo(12.8, 10), 16]);
  });

  it("keeps the setup in the address, and repairs what makes no sense there", () => {
    expect(setupFrom({ rate: "72", pattern: "BLACKOUT_BLOCKS", draw: "4" })).toEqual({ rate: 72, pattern: "BLACKOUT_BLOCKS", draw: 4 });
    expect(setupFrom({ rate: "999", pattern: "x", draw: "-1" })).toEqual({ rate: 95, pattern: "RANDOM", draw: 1 });
    expect(setupFrom({ rate: "abc", pattern: ["RANDOM"], draw: "" })).toEqual({ rate: 80, pattern: "RANDOM", draw: 1 });
    expect(seedOf("ZRH-01", "RANDOM", 0.8)).toBe("ZRH-01:RANDOM:0.8");
    for (const draw of [1, 2, 999]) expect(drawOf(seedOf("ZRH-01", "BLACKOUT_BLOCKS", 0.55, draw))).toBe(draw);
    expect(seedKey({ id: "0a1b2c3d-0000-4000-8000-000000000000", label: "GPS-01", simulated: false })).toBe("0a1b2c3d");
  });
});

describe("stays (Hariharan and Toyama)", () => {
  const still = (n: number, at: LngLat, from: number) => Array.from({ length: n }, (_, i) => ({ t: from + i * 60, at: shift(at, (i % 3) * 20, (i % 2) * 20) }));
  it("finds a place where someone was within 150 m for ten minutes", () => {
    const way = walk(120).map((f) => ({ t: f.t, at: [f.lng, f.lat] as LngLat }));
    const end = way.at(-1)!;
    const track = [...way, ...still(15, shift(end.at, 200, 0), end.t + 60)];
    expect(findStays(track)).toEqual([{ from: 120, to: 134 }]);
  });
  it("does not take a slow walk or a short stop for one", () => {
    expect(findStays(walk(200).map((f) => ({ t: f.t, at: [f.lng, f.lat] })))).toEqual([]);
    expect(findStays(still(10, [8.54, 47.37], T0))).toEqual([]);
    expect(findStays([])).toEqual([]);
  });
  it("finds every stay of ten minutes that the simulated days were built with, and no other", () => {
    for (const t of samples) {
      const points = unpack(t);
      const built: { from: number; to: number }[] = [];
      points.forEach((p, i) => { if (p.mode !== "STAY") return; const last = built.at(-1); if (last?.to === i - 1) last.to = i; else built.push({ from: i, to: i }); });
      const holds = (a: { from: number; to: number }, b: { from: number; to: number }) => a.from <= b.from && a.to >= b.to;
      const minutes = (s: { from: number; to: number }) => (Date.parse(points[s.to]!.timestamp) - Date.parse(points[s.from]!.timestamp)) / 60_000;
      const found = findStays(toTrack(points));
      for (const stay of built.filter((s) => minutes(s) >= 10)) expect(found.some((f) => holds(f, stay)), `${t.label} ${stay.from}`).toBe(true);
      for (const f of found) expect(built.some((stay) => holds(f, stay)), `${t.label} ${f.from}`).toBe(true);
    }
  });
});

describe("reading a file", () => {
  it("reads GPX with several segments, entities in the name and points in any order", () => {
    const text = gpxOf(walk(40), "Limmat & <back>").replace("</trkpt>\n      <trkpt", "</trkpt>\n    </trkseg><trkseg>\n      <trkpt");
    const { name, fixes, left } = readTrack(`\uFEFF${text}`, "a.gpx");
    expect(name).toBe("Limmat & <back>");
    expect(fixes).toHaveLength(40);
    expect(fixes[0]).toMatchObject({ t: T0, lng: 8.54, lat: 47.378, ele: 410 });
    expect(left).toEqual({ withoutTime: 0, sameSecond: 0, thinned: 0 });
  });

  it("reads the common kinds of GeoJSON", () => {
    const fixes = walk(35);
    const coordinates = fixes.map((f) => [f.lng, f.lat, f.ele]);
    const iso = fixes.map((f) => new Date(f.t * 1000).toISOString());
    const line = (properties: object) => JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Ride", ...properties }, geometry: { type: "LineString", coordinates } }] });
    const kinds = [line({ coordTimes: iso }), line({ coordinateProperties: { times: iso } }), line({ times: fixes.map((f) => f.t * 1000) }),
      JSON.stringify({ type: "FeatureCollection", features: fixes.map((_, i) => ({ type: "Feature", properties: { time: iso[i], name: "Ride" }, geometry: { type: "Point", coordinates: coordinates[i] } })) }),
      JSON.stringify({ type: "Feature", properties: { name: "Ride", coordTimes: [iso.slice(0, 20), iso.slice(20)] }, geometry: { type: "MultiLineString", coordinates: [coordinates.slice(0, 20), coordinates.slice(20)] } })];
    for (const text of kinds) expect(readTrack(text, "ride.geojson")).toMatchObject({ name: "Ride", fixes });
  });

  it("drops what it cannot use, and says how much", () => {
    const fixes = walk(LIMITS.points + 500);
    const text = gpxOf([...fixes, fixes[10]!]).replace(/<time>[^<]*<\/time>/, "");
    const { fixes: kept, left } = readTrack(text, "long.gpx");
    expect(kept).toHaveLength(LIMITS.points);
    expect([kept[0]!.t, kept.at(-1)!.t]).toEqual([fixes[1]!.t, fixes.at(-1)!.t]);
    expect(left).toEqual({ withoutTime: 1, sameSecond: 1, thinned: 499 });
  });

  it("explains why a file cannot be used", () => {
    expect(refusal(() => readTrack("hello", "a.txt"))).toMatch(/neither a GPX nor a GeoJSON/);
    expect(refusal(() => readTrack("<gpx><trk>", "a.gpx"))).toMatch(/damaged/);
    expect(refusal(() => readTrack("<kml></kml>", "a.kml"))).toMatch(/not a GPX/);
    expect(refusal(() => readTrack('{"type":', "a.json"))).toMatch(/damaged/);
    expect(refusal(() => readTrack('{"a":1}', "a.json"))).toMatch(/No track/);
    expect(refusal(() => readTrack("<gpx></gpx>", "a.gpx"))).toMatch(/No track/);
    expect(refusal(() => readTrack(gpxOf(walk(40)).replace(/<time>[^<]*<\/time>/g, ""), "a.gpx"))).toMatch(/no time/);
    expect(refusal(() => readTrack(gpxOf(walk(40)).replace('lat="47.378000"', 'lat="95"'), "a.gpx"))).toMatch(/valid latitude/);
    expect(refusal(() => cityFor(walk(10)))).toMatch(/at least 30/);
    expect(refusal(() => cityFor(walk(40).map((f) => ({ ...f, lng: 8.54 }))))).toMatch(/at least 300 m/);
    expect(refusal(() => cityFor(walk(60, [13.4, 52.5])))).toMatch(/too far away/);
    expect(refusal(() => cityFor(walk(60).map((f, i) => ({ ...f, t: T0 + i * 20_000 }))))).toMatch(/seven days/);
  });

  it("does not expand entities that a file defines", () => {
    const bomb = `<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]>${gpxOf(walk(40), "NAME").split("\n").slice(1).join("\n").replace("NAME", "&b;&b;&b;")}`;
    expect(refusal(() => readTrack(bomb, "a.gpx")) ?? readTrack(bomb, "a.gpx").name).not.toContain("aaaa");
  });

  it("knows the city, and marks speeds and stays", () => {
    expect(cityFor(walk(60))).toBe("ZRH");
    expect(cityFor(walk(60, [110.37, -7.77]))).toBe("JOG");
    const way = walk(60);
    const last = way.at(-1)!;
    const points = toPoints([...way, ...Array.from({ length: 12 }, (_, i) => ({ ...last, lng: shift([last.lng, last.lat], 300, 0)[0], t: last.t + 60 * (i + 1) }))], "WALK");
    expect(points.map((p) => p.seq)).toEqual(points.map((_, i) => i));
    expect(points[0]!.speed_ms).toBe(0);
    expect(points[5]!.speed_ms).toBeCloseTo(1.4, 1);
    expect(points.filter((p) => p.mode === "STAY")).toHaveLength(12);
  });

  it("leaves nothing within 200 m of either end when asked", () => {
    const fixes = walk(100);
    // Past home once more in the middle.
    fixes[50] = { ...fixes[0]!, t: fixes[50]!.t };
    const kept = withoutEnds(fixes);
    const ends = [fixes[0]!, fixes.at(-1)!].map((f): LngLat => [f.lng, f.lat]);
    expect(kept.length).toBeGreaterThan(60);
    for (const f of kept) for (const end of ends) expect(haversine(end, [f.lng, f.lat])).toBeGreaterThan(200);
    expect(withoutEnds([])).toEqual([]);
  });

  it("reads back the example that visitors can try", () => {
    const text = readFileSync("public/examples/zurich-simulated.gpx", "utf8");
    expect(text).toBe(buildExample(samples));
    const { name, fixes } = readTrack(text, "x.gpx");
    expect(name).toContain("(simulated)");
    expect(cityFor(withoutEnds(fixes))).toBe("ZRH");
  });
});

describe("exports", () => {
  const track = trackOf("JOG-02");
  const view = labView(track, networkFor("JOG"), "JOG-02", { rate: 80, pattern: "RANDOM", draw: 1 });
  const about = { label: "JOG-02", title: sample("JOG-02").title, simulated: true, rate: 0.8, pattern: "RANDOM" as const, seed: view.seed };

  it("writes a LaTeX table with the numbers of the scorecard", () => {
    const table = toLatex(view.result, about);
    expect(table).toContain("a simulated trajectory");
    expect(table.match(/\\\\$/gm)).toHaveLength(METHODS.length + 1);
    for (const line of table.split("\n").filter((l) => l.endsWith("\\\\"))) expect(line.match(/(?<!\\)&/g)).toHaveLength(8);
    expect(table).toContain(view.result.metrics.ACGI2.movingMaeM.toFixed(1));
    expect(table.match(/\\begin/g)!.length).toBe(table.match(/\\end/g)!.length);
    expect(escapeLatex("50% & a_b #1 {x} \\ ~^$")).toBe("50\\% \\& a\\_b \\#1 \\{x\\} \\textbackslash{} \\textasciitilde{}\\textasciicircum{}\\$");
  });

  it("writes GeoJSON that can be uploaded again", () => {
    const geo = toGeoJson(track, view, about);
    expect(geo.features.map((f) => f.properties!.role)).toEqual(["recorded", "visible", ...METHODS.map(() => "reconstructed")]);
    const { name, fixes } = readTrack(JSON.stringify(geo), "x.geojson");
    expect(name).toBe(about.title);
    expect(fixes.map((f) => f.t)).toEqual(track.map((p) => p.t));
    for (const f of geo.features.slice(2)) if (f.geometry.type === "LineString") expect(f.properties!.coordTimes).toHaveLength(f.geometry.coordinates.length);
  });

  it("writes one CSV row for each point, with errors that give the mean of the scorecard", () => {
    const [header, ...rows] = toCsv(track, view).trimEnd().split("\n").map((l) => l.split(","));
    expect(rows).toHaveLength(track.length);
    expect(new Set(rows.map((r) => r.length))).toEqual(new Set([header!.length]));
    const [hidden, error] = [header!.indexOf("hidden"), header!.indexOf("acgi2_error_m")];
    const errors = rows.filter((r) => r[hidden] === "1").map((r) => Number(r[error]));
    expect(errors).toHaveLength(view.result.hidden);
    expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeCloseTo(view.result.metrics.ACGI2.maeM, 0);
  });
});

describe("the best method", () => {
  it("is not one that left out hard points", () => {
    const { result } = labView(trackOf("JOG-02"), networkFor("JOG"), "JOG-02", { rate: 80, pattern: "RANDOM", draw: 1 });
    const metrics = { ...result.metrics, MAP_MATCH: { ...result.metrics.MAP_MATCH, maeM: 0.1, coveragePct: 98.9 } };
    expect(comparable(metrics)).toEqual(METHODS.filter((m) => m !== "MAP_MATCH"));
    expect(toLatex({ ...result, metrics }, { label: "X", title: "X", simulated: false, rate: 0.8, pattern: "RANDOM", seed: "x" })).not.toContain("\\textbf{0.1}");
    expect([coverage(100), coverage(99.96), coverage(98.9)]).toEqual(["100%", "99.9%", "98.9%"]);
  });
});

describe("times of a day", () => {
  it("know summer time, and what comes after midnight", () => {
    expect([offsetOf("ZRH", new Date("2026-07-01T10:00Z")), offsetOf("ZRH", new Date("2026-12-15T10:00Z")), offsetOf("JOG", new Date("2026-07-01T10:00Z"))]).toEqual(["+02:00", "+01:00", "+07:00"]);
    expect([clock(7.5 * 3600), clock(25.5 * 3600)]).toEqual(["07:30", "01:30 +1"]);
    expect(hourMarks(5 * 3600, 20 * 3600).map((s) => s / 3600)).toEqual([6, 9, 12, 15, 18]);
    for (const hours of [1, 2, 5, 12, 24, 72, 168]) expect(hourMarks(7 * 3600, (7 + hours) * 3600).length).toBeLessThanOrEqual(7);
  });
});
