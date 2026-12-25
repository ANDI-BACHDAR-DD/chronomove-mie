import { describe, expect, it } from "vitest";
import { runsBetween, runsUntil, whereAt, type CubePath } from "@/lib/charts/cube";
import { unpack, type PackedTrajectory } from "@/lib/dataset/build";
import trajectoriesJson from "@/lib/dataset/generated/trajectories.json";
import type { City } from "@/lib/dataset/modes";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import { findMeetings } from "@/lib/spacetime/meetings";
import { flowsOf, personOf } from "@/lib/spacetime/people";

const all = trajectoriesJson as unknown as PackedTrajectory[];
const peopleOf = (city: City, simulated = true) => all.filter((t) => t.city === city).map((t) => personOf(city, { id: t.label, label: t.label, title: t.title, simulated, points: unpack(t) }));
const HERE: LngLat = [8.54, 47.37];
/** Someone who is some metres east of a spot at some times, and walks evenly in between. */
const path = (label: string, ...points: [seconds: number, east: number][]): CubePath => ({ label, title: label, points: points.map(([t, east]) => { const p = shift(HERE, east, 0); return [p[0], p[1], t, "WALK"]; }) });

describe("people at one place at one time", () => {
  it("are found to the minute", () => {
    // B comes from 1,000 m away at 1 m a second: within 110 m after 890 s, so at the 15th minute.
    const [m, ...more] = findMeetings([path("B", [0, 1000], [1000, 0], [4000, 0], [5000, 1000]), path("A", [0, 0], [6000, 0])], { metres: 110, least: 300 });
    expect(more).toEqual([]);
    expect(m!.who).toEqual(["A", "B"]);
    expect(m!.from).toBe(900);
    expect(m!.to).toBe(4080);
    expect(haversine([m!.path.at(-1)![0], m!.path.at(-1)![1]], HERE)).toBeLessThan(60);
    expect(m!.path.at(-1)![2]).toBe(m!.to);
  });
  it("belong together through a third person, and begin anew when one leaves", () => {
    const row = [path("A", [0, 0], [7200, 0]), path("B", [0, 80], [3600, 80], [3700, 5000], [7200, 5000]), path("C", [0, 160], [7200, 160])];
    const found = findMeetings(row, { metres: 100, least: 300 });
    // Without B in the middle, A and C are 160 m apart.
    expect(found.map((m) => m.who.join(""))).toEqual(["ABC"]);
    expect(findMeetings(row, { metres: 200, least: 300 }).map((m) => m.who.join(""))).toEqual(["ABC", "AC"]);
  });
  it("are more than passing by, and more than one", () => {
    expect(findMeetings([path("A", [0, 0], [3600, 0]), path("B", [0, -1800], [3600, 1800])], { metres: 100, least: 300 })).toEqual([]);
    expect(findMeetings([path("A", [0, 0], [3600, 0])], { metres: 100, least: 0 })).toEqual([]);
    expect(findMeetings([], { metres: 100, least: 0 })).toEqual([]);
    // The same place on the same day, but never at the same time.
    expect(findMeetings([path("A", [0, 0], [3600, 0]), path("B", [4000, 0], [7200, 0])], { metres: 100, least: 0 })).toEqual([]);
  });
  it("of the simulated days meet at ETH and nowhere in Yogyakarta", () => {
    const zurich = findMeetings(peopleOf("ZRH").map((p) => p.path), { metres: 100, least: 300 });
    expect(zurich.map((m) => m.who.join("+"))).toEqual(["ZRH-01+ZRH-02", "ZRH-01+ZRH-02+ZRH-05", "ZRH-01+ZRH-02"]);
    for (const [i, m] of zurich.entries()) if (i) expect(m.from).toBeGreaterThan(zurich[i - 1]!.to);
    expect(findMeetings(peopleOf("JOG").map((p) => p.path), { metres: 100, least: 300 })).toEqual([]);
  });
  it("really are that close, at every minute", () => {
    const people = peopleOf("ZRH");
    for (const m of findMeetings(people.map((p) => p.path), { metres: 250, least: 300 }))
      for (let t = m.from; t <= m.to; t += 60) {
        const at = m.who.map((w) => whereAt(people.find((p) => p.label === w)!.path, t)!);
        for (const a of at) expect(Math.min(...at.filter((b) => b !== a).map((b) => haversine([a[0], a[1]], [b[0], b[1]])))).toBeLessThanOrEqual(250);
      }
  });
});

describe("a slice of a day", () => {
  const day = peopleOf("ZRH")[0]!.path;
  it("begins and ends at the times asked for", () => {
    const runs = runsBetween(day, 9 * 3600, 18 * 3600);
    expect(runs[0]!.points[0]![2]).toBe(9 * 3600);
    expect(runs.at(-1)!.points.at(-1)![2]).toBe(18 * 3600);
    runs.forEach((r, i) => i && expect(r.points[0]).toEqual(runs[i - 1]!.points.at(-1)));
  });
  it("put together with the one before it is the day so far", () => {
    const seconds = (runs: ReturnType<typeof runsBetween>) => runs.reduce((s, r) => s + r.points.at(-1)![2] - r.points[0]![2], 0);
    expect(seconds(runsUntil(day, 18 * 3600))).toBeCloseTo(seconds(runsUntil(day, 9 * 3600)) + seconds(runsBetween(day, 9 * 3600, 18 * 3600)), 6);
    expect(runsBetween(day, 0, 3600)).toEqual([]);
  });
});

describe("trips between places", () => {
  it("begin where the one before ended", () => {
    for (const city of ["ZRH", "JOG"] as const) for (const { trips } of peopleOf(city)) {
      trips.forEach((t, i) => {
        expect(t.arrives).toBeGreaterThan(t.leaves);
        if (i) {
          expect(t.from.key).toBe(trips[i - 1]!.to.key);
          expect(t.leaves).toBeGreaterThanOrEqual(trips[i - 1]!.arrives);
        }
      });
    }
  });
  it("become one arc when they go the same way by the same mode", () => {
    const trips = peopleOf("ZRH").flatMap((p) => p.trips);
    const flows = flowsOf(trips);
    expect(flows[0]!.trips.map((t) => t.label).sort()).toEqual(["ZRH-01", "ZRH-05"]);
    expect([flows[0]!.from.key, flows[0]!.to.key]).toEqual(["eth", "hb"]);
    expect(flows.reduce((s, f) => s + f.trips.length, 0)).toBe(trips.length);
  });
  it("give an uploaded track the modes that were found, and never a name of a simulated home", () => {
    const own = peopleOf("JOG", false)[0]!;
    expect(new Set(own.path.points.map((p) => p[3]))).toEqual(new Set(["STAY", "CAR"]));
    expect(own.trips[0]!.from.name).toBe("Home of JOG-01");
    expect(JSON.stringify(own.trips)).not.toContain("simulated");
  });
});
