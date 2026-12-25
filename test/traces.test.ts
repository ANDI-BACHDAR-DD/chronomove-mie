import { describe, expect, it } from "vitest";
import { frame } from "@/lib/charts/plan";
import { benchmarkTracks } from "@/lib/charts/samples";
import { toTrack } from "@/lib/dataset/build";
import { networkOf } from "@/lib/dataset/source";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import { pickLab } from "@/lib/lab/pick";
import { labView } from "@/lib/lab/view";
import { kindOf, pickPhone, type About } from "@/lib/phone/pick";
import { pickPrivacy } from "@/lib/privacy/pick";
import { traceOfDay } from "@/lib/traces/build";
import { closestMoment, exactClock, legAt, legDetail, legLine, momentOf, passesAt, pickTrace, traceOf } from "@/lib/traces/trace";

const days = benchmarkTracks();
const day = (label: string) => days.find((d) => d.label === label)!;
const traceFor = (label: string, every?: number) => traceOfDay(day(label).city, { ...day(label), simulated: true }, { ...(every && { every }) });
const facts = (d: { facts: readonly (readonly [string, string])[] }) => Object.fromEntries(d.facts);

describe("a day as a trace", () => {
  it.each(days.map((d) => [d.label] as const))("%s is cut into parts without holes", (label) => {
    const trace = traceFor(label);
    expect(trace.legs[0]!.from).toBe(trace.points[0]![0]);
    expect(trace.legs.at(-1)!.to).toBe(trace.points.at(-1)![0]);
    for (const [i, leg] of trace.legs.entries()) {
      if (i) expect(leg.from).toBe(trace.legs[i - 1]!.to);
      expect(leg.mode).not.toBe(trace.legs[i - 1]?.mode);
      expect(legLine(trace, leg).length).toBeGreaterThan(0);
    }
    expect(trace.legs.reduce((sum, l) => sum + l.points, 0)).toBe(day(label).points.length);
    expect(Math.abs(trace.legs.reduce((sum, l) => sum + l.metres, 0) - trace.metres)).toBeLessThanOrEqual(1);
  });

  it("keeps the length that PostGIS measured", () => {
    const d = day("ZRH-01");
    const trace = traceOfDay(d.city, { ...d, simulated: true, metres: 11_234 });
    expect([trace.metres, trace.points.at(-1)![4]]).toEqual([11_234, 11_234]);
  });

  it("only shows points that are in the data, thinned or not", () => {
    const { points } = day("ZRH-01");
    for (const every of [1, 2, 6]) for (const [, lng, lat, ele, , index] of traceFor("ZRH-01", every).points) {
      expect([lng, lat, ele]).toEqual([Number(points[index]!.lng.toFixed(5)), Number(points[index]!.lat.toFixed(5)), Math.round(points[index]!.ele)]);
    }
  });

  it("names the places of its stays", () => {
    const named = traceFor("ZRH-01").legs.filter((l) => l.mode === "STAY").map((l) => l.place);
    expect(named).toContain("ETH Zentrum, main building");
    expect(named).not.toContain(null);
  });

  it("counts on after midnight", () => {
    const at = (s: number) => new Date(Date.parse("2026-12-15T22:50:00Z") + s * 1000).toISOString();
    const points = Array.from({ length: 121 }, (_, i) => ({ seq: i, lat: 47.37 + i * 1e-4, lng: 8.54, ele: 400, timestamp: at(i * 10), speed_ms: 1, mode: "WALK" as const }));
    const trace = traceOf({ label: "N", title: "Night", simulated: false, day: "", utcOffset: "+01:00", points });
    expect([trace.points[0]![0], trace.points.at(-1)![0]]).toEqual([23 * 3600 + 3000, 24 * 3600 + 600]);
    expect(exactClock(trace.points.at(-1)![0])).toBe("00:10:00 +1");
  });

  it("is one part when nobody ever moved, or a single point", () => {
    const point = { seq: 0, lat: 47.37, lng: 8.54, ele: 400, timestamp: "2026-12-15T10:00:00Z", speed_ms: 0, mode: "STAY" as const };
    const trace = traceOf({ label: "S", title: "", simulated: false, day: "", utcOffset: "+01:00", points: [point] });
    expect(trace.legs).toHaveLength(1);
    expect(momentOf(trace, 0).head).toBe("11:00 to 11:00");
  });
});

describe("the card of a moment", () => {
  const trace = traceFor("ZRH-01", 1);
  it("says when, how far and from which data", () => {
    const tram = trace.legs.findIndex((l) => l.mode === "RAIL_TRANSIT");
    const detail = momentOf(trace, trace.legs[tram]!.from + 300);
    expect(detail).toMatchObject({ title: "ZRH-01", source: { kind: "GPS" }, step: `Part ${tram + 1} of ${trace.legs.length}` });
    expect(detail.text).toMatch(/^Tram, from \d\d:\d\d to \d\d:\d\d$/);
    expect(facts(detail)["This stretch"]).toBe("3.9 km in 16 min");
    expect(detail.source.text).toContain("no real person");
  });
  it("walks through the whole day with its arrows, and back", () => {
    let detail = legDetail(trace, 0);
    const seen = [detail.step];
    while (detail.after) { detail = detail.after(); seen.push(detail.step); }
    expect(seen).toEqual(trace.legs.map((_, i) => `Part ${i + 1} of ${trace.legs.length}`));
    expect(detail.before!().step).toBe(seen.at(-2));
    expect(legDetail(trace, 0).before).toBeUndefined();
  });
  it("never gives a speed across the end of a part", () => {
    for (const p of trace.points) {
      const leg = trace.legs[legAt(trace, p[0])]!;
      const speed = facts(momentOf(trace, p[0]))["Speed here"];
      if (leg.mode === "WALK" && speed) expect(Number.parseFloat(speed)).toBeLessThan(12);
    }
  });
  it("says so when the way of travelling was worked out", () => {
    const d = day("ZRH-04");
    const found = traceOfDay(d.city, { ...d, simulated: false }, { modes: d.points.map((p) => p.mode), stays: [] });
    const car = found.legs.findIndex((l) => l.mode === "CAR");
    expect(legDetail(found, car)).toMatchObject({ text: "Car or motorcycle", source: { text: expect.stringContaining("worked out") } });
  });
});

describe("a click on a map", () => {
  const traces = days.filter((d) => d.city === "ZRH").map((d) => traceFor(d.label));
  const trace = traces[0]!;
  const tram = trace.legs.filter((l) => l.mode === "RAIL_TRANSIT");
  const middle = legLine(trace, tram[0]!)[20]!;
  it("finds the way there and the way back", () => {
    const own = passesAt([trace], middle, 25).map((p) => legAt(trace, p.t));
    expect(new Set(own).size).toBe(2);
    const detail = pickTrace([trace])(middle, 25)!;
    expect(detail.also).toHaveLength(1);
    expect(detail.also![0]!.open().step).not.toBe(detail.step);
  });
  it("finds nothing where nobody was", () => expect(pickTrace(traces)(shift(middle, 0, 9000), 50)).toBeNull());
  it("prefers a place, and knows who stayed there", () => {
    const at: LngLat = [8.5482, 47.37632];
    const detail = pickTrace(traces, [{ name: "ETH Zentrum, main building", category: "WORK_EDU", at, salience: 0.9, osm: "way/1" }])(shift(at, 5, 5), 20)!;
    expect(detail).toMatchObject({ head: "ETH Zentrum, main building", source: { kind: "MAP" }, href: "https://www.openstreetmap.org/way/1", alsoName: "Who stayed" });
    expect(detail.also!.map((a) => a.text.slice(0, 6))).toEqual(expect.arrayContaining(["ZRH-01", "ZRH-02"]));
  });
  it("gets back from the drawing to the ground", () => {
    const f = frame(trace.points.map((p): LngLat => [p[1], p[2]]), { width: 640, maxHeight: 600 });
    for (const p of trace.points) expect(haversine(f.back(...f.at([p[1], p[2]])), [p[1], p[2]])).toBeLessThan(1);
  });
  it("finds the closest path in a drawing", () => {
    const paths = [{ label: "A", points: [[0, 0, 0], [100, 0, 100]] as const }, { label: "B", points: [[0, 50, 0], [100, 50, 200]] as const }];
    expect(closestMoment(paths, [25, 4], 10)).toEqual({ label: "A", t: 25 });
    expect(closestMoment(paths, [50, 46], 10)).toEqual({ label: "B", t: 100 });
    expect(closestMoment(paths, [50, 25], 10)).toBeNull();
  });
});

describe("a click in the lab", () => {
  const d = day("ZRH-01");
  const track = toTrack(d.points);
  const view = labView(track, networkOf("ZRH"), "ZRH-01", { rate: 95, pattern: "RANDOM", draw: 1 });
  const pick = pickLab({ track, view, shown: ["ACGI2", "MAP_MATCH", "LINEAR"], city: "ZRH", label: "ZRH-01", simulated: true, colorOf: () => "#000" });
  it("tells a point that was left from one that was hidden", () => {
    const left = track.findIndex((p, i) => view.visible[i] && p.moving);
    expect(pick(track[left]!.at, 5)).toMatchObject({ about: "A point that was left", source: { kind: "GPS" } });
    const hidden = track.findIndex((p, i) => !view.visible[i] && p.moving && track.every((q, k) => !view.visible[k] || haversine(q.at, p.at) > 60));
    const bare = pickLab({ track, view, shown: [], city: "ZRH", label: "ZRH-01", simulated: true, colorOf: () => "#000" });
    expect(bare(track[hidden]!.at, 5)).toMatchObject({ about: "A point that was hidden", gap: view.gaps.findIndex((g) => g.from <= hidden && g.to >= hidden) });
  });
  it("gives the error of a method where it was clicked, and calls it worked out", () => {
    const gap = view.gaps.findIndex((g) => g.moving > 5);
    const before = view.gaps.slice(0, gap).reduce((sum, g) => sum + g.to - g.from + 1, 0);
    const [i, guess] = [view.gaps[gap]!.from + 2, view.guesses.LINEAR[before + 2]!];
    const only = pickLab({ track, view, shown: ["LINEAR"], city: "ZRH", label: "ZRH-01", simulated: true, colorOf: () => "#000" });
    const detail = only(guess, 3)!;
    expect(detail).toMatchObject({ title: "Straight line", gap, source: { text: expect.stringContaining("Not measured") } });
    expect(Math.abs(Number.parseFloat(facts(detail)["Off by here"]!.replace(",", "")) - haversine(guess, track[i]!.at))).toBeLessThan(60);
  });
});

describe("a click in the sandbox", () => {
  const truth: LngLat[] = [[8.54, 47.37], [8.55, 47.37]];
  const sent = truth.map((p) => shift(p, 0, 300));
  const pick = pickPrivacy({ truth, sent, times: [0, 60], home: null, guess: null, city: "ZRH", label: "ZRH-01", simulated: true, epsilon: () => 0.01, color: "#000" });
  it("says how far a report was moved, and leads to the true position", () => {
    const detail = pick(shift(sent[0]!, 4, 0), 10)!;
    expect(facts(detail)["Moved by"]).toBe("300 m");
    expect(detail.also![0]!.open().at).toEqual(truth[0]);
    expect(detail.after!().at).toEqual(sent[1]);
  });
});

describe("a click on phone records", () => {
  const at: LngLat = [110.37, -7.78];
  const about: About = { kind: "CDR", example: false, person: "P1", fill: "Straight line", km: "5", least: 5, colors: { flow: "", square: "", home: "", work: "", elsewhere: "" } };
  const scene = { towers: [{ at, records: 40, people: 2 }, { at: shift(at, 3000, 0), records: 900, people: 90 }], squares: [], flows: [], way: [], home: null, work: null };
  it("does not say how few people used a tower", () => {
    const quiet = pickPhone(scene, about)(at, 20)!;
    expect(facts(quiet).People).toBe("Fewer than 5");
    expect(JSON.stringify(quiet.facts)).not.toMatch(/Records for each/);
    expect(facts(pickPhone(scene, about)(scene.towers[1]!.at, 20)!)).toMatchObject({ People: "90", "Records for each": "10.0" });
  });
  it("names the kind of data, and whether an hour was seen", () => {
    const way = [{ t: 0, at, seen: true }, { t: 3600, at: shift(at, 2000, 0), seen: false }];
    const pick = pickPhone({ ...scene, towers: [], way, home: at }, { ...about, kind: "MPD" });
    const second = pick(shift(at, 1900, 0), 30)!;
    expect(second).toMatchObject({ about: "Worked out, not seen", source: { kind: "MPD", text: expect.stringContaining("Not in the file") } });
    expect(facts(second)).toMatchObject({ "Filled in with": "Straight line", "From the hour before": "2.0 km" });
    expect(second.before!()).toMatchObject({ about: "Seen by the network", text: "At home" });
  });
  it("guesses the kind from the records of a day", () => expect([kindOf(7.7), kindOf(66)]).toEqual(["CDR", "MPD"]));
});
