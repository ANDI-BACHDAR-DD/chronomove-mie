import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { arc } from "@/lib/charts/arc";
import { skyAt, skyColours, skyGradient } from "@/lib/charts/sky";
import { buildTrajectories, buildTableExample } from "@/lib/dataset/build";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import { createDesk, type Desk, type PhoneView, type Truth } from "@/lib/phone/desk";
import { buildPhoneExample, whereabouts, type Example } from "@/lib/phone/example";
import { filler, FILLS, hourlyPlaces } from "@/lib/phone/fill";
import { anchorsOf, flowsOf, homesByZone, visitsOf } from "@/lib/phone/places";
import { DAY, dayOf, HOUR, hourOf, isWeekend, withoutJumps, type Person, type Site } from "@/lib/phone/records";
import { uniquenessOf } from "@/lib/phone/unique";

const HERE: LngLat = [110.37, -7.79];
const sites: Site[] = [0, 400, 5000, 9000].map((east, i) => ({ name: `S${i}`, at: shift(HERE, east, 0) }));
const MONDAY = Date.UTC(2026, 2, 2) / 1000;
/** Records as [day, hour, site]. */
const person = (...records: [day: number, hour: number, site: number][]): Person => ({ name: "P", t: records.map(([d, h]) => MONDAY + d * DAY + h * HOUR), site: records.map((r) => r[2]) });
const file = (name: string) => new Uint8Array(readFileSync(`public/examples/phone/${name}`));

let example: Example;
beforeAll(() => { example = buildPhoneExample(); });

describe("the simulated files", () => {
  it("are what the script makes", () => {
    const text = (name: string) => readFileSync(`public/examples/phone/${name}`, "utf8");
    expect(text("cdr-simulated.csv") === example.cdr).toBe(true);
    expect(text("towers-simulated.csv") === example.towerFile).toBe(true);
    expect(text("mpd-simulated.csv") === example.mpd).toBe(true);
    expect(JSON.parse(text("truth.json"))).toEqual(example.truth);
    expect(readFileSync("public/examples/yogyakarta-simulated.csv", "utf8") === buildTableExample(buildTrajectories())).toBe(true);
  });
  it("follow people who are never in two places and never jump", () => {
    for (const someone of example.people.slice(0, 40)) {
      someone.days.forEach((s, i) => { expect(s.to).toBeGreaterThanOrEqual(s.from); if (i) expect(s.from).toBeGreaterThan(someone.days[i - 1]!.to); });
      for (let t = MONDAY; t < MONDAY + 3 * DAY; t += 600) expect(haversine(whereabouts(someone, t), whereabouts(someone, t + 60))).toBeLessThan(60 * 12);
    }
  });
});

describe("time on the wall", () => {
  it("knows its hours, days and weekends", () => {
    expect([hourOf(MONDAY + 5.5 * HOUR), hourOf(MONDAY + DAY - 1), dayOf(MONDAY + DAY) - dayOf(MONDAY)]).toEqual([5, 23, 1]);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((d) => isWeekend(dayOf(MONDAY) + d))).toEqual([false, false, false, false, false, true, true, false]);
  });
});

describe("a phone between two towers", () => {
  const at = (...steps: [minute: number, site: number][]): Person => ({ name: "P", t: steps.map((s) => MONDAY + s[0] * 60), site: steps.map((s) => s[1]) });
  it("that comes back within five minutes has not moved", () => {
    const { person: p, jumps } = withoutJumps(at([0, 0], [2, 1], [3, 1], [4, 0], [30, 0]));
    expect([p.site, jumps]).toEqual([[0, 0, 0], 2]);
  });
  it("that stays away longer has", () => {
    expect(withoutJumps(at([0, 0], [2, 1], [6, 0])).jumps).toBe(0);
    expect(withoutJumps(at([0, 0], [1, 1], [2, 2], [3, 0])).jumps).toBe(0);
  });
});

describe("home, work and visits", () => {
  const week = person(...[0, 1, 2, 3].flatMap((d): [number, number, number][] => [[d, 6.5, 0], [d, 10, 2], [d, 11, 2], [d, 15, 2], [d, 19, 0], [d, 22.5, d === 2 ? 1 : 0], [d, 23.5, 0]]));
  it("are where the nights and the working days are spent", () => {
    expect(anchorsOf(week, sites)).toEqual({ home: 0, work: 2, nights: 4, workdays: 4 });
  });
  it("need three days, and work is never next door", () => {
    expect(anchorsOf(person([0, 23, 0], [1, 23, 0], [0, 10, 2], [1, 10, 2], [2, 10, 2]), sites)).toMatchObject({ home: null, work: null });
    // Tower 1 stands 400 m from home.
    const near = person(...[0, 1, 2, 3].flatMap((d): [number, number, number][] => [[d, 10, 1], [d, 23, 0]]));
    expect(anchorsOf(near, sites)).toMatchObject({ home: 0, work: null });
    // One in the morning still belongs to the night before.
    expect(anchorsOf(person([0, 23, 0], [1, 1, 0], [1, 23, 0]), sites).nights).toBe(2);
  });
  it("become trips between squares, and small flows are held back", () => {
    expect(visitsOf(week, sites).map((v) => v.site)).toEqual([2, 0, 2, 0, 2, 0, 2, 0]);
    const people = [week, { ...week, name: "Q" }];
    const all = flowsOf({ sites, people }, { km: 2, least: 1 });
    expect(all.trips).toBe(14);
    expect(all.flows.map((f) => [f.trips, f.people])).toEqual([[8, 2], [6, 2]]);
    expect(flowsOf({ sites, people }, { km: 2, least: 3 })).toMatchObject({ flows: [], trips: 14, hiddenTrips: 14, hiddenFlows: 2 });
    expect(homesByZone(sites, [0, 0, 2, null], { km: 2, least: 2 })).toMatchObject({ hidden: 1, zones: [{ people: 2 }] });
  });
});

describe("filling the hours", () => {
  const plain = person([0, 8, 0], [0, 12, 2], [0, 12.5, 2], [0, 13, 2]);
  const where = filler(plain, sites);
  const t = (h: number) => MONDAY + h * HOUR;
  it("does what each method says", () => {
    expect(where(t(9), "LAST")).toEqual(sites[0]!.at);
    expect(where(t(11), "NEAREST")).toEqual(sites[2]!.at);
    expect(haversine(where(t(10), "LINEAR")!, shift(HERE, 2500, 0))).toBeLessThan(1);
    // The usual gap is half an hour, so four hours are a long one: the nearest record, as in the paper.
    expect(where(t(9), "ACGI")).toEqual(sites[0]!.at);
    expect(where(t(7), "MIX")).toBeNull();
    expect(where(t(14), "MIX")).toBeNull();
  });
  it("gives the records themselves back, whatever the method", () => {
    for (const fill of FILLS) if (fill !== "HABIT") plain.t.forEach((x, i) => expect(haversine(where(x, fill)!, sites[plain.site[i]!]!.at)).toBeLessThan(1));
  });
  it("trusts habits more, the longer the gap", () => {
    // At work every weekday at eleven, except that on Friday nobody knows from one evening to the next.
    const habits = person(...[0, 1, 2, 3].flatMap((d): [number, number, number][] => [[d, 7, 0], [d, 10, 2], [d, 11, 2], [d, 12, 2], [d, 21, 0]]), [4, 21, 0]);
    const friday = filler(habits, sites);
    expect(haversine(friday(MONDAY + 4 * DAY + 11 * HOUR, "MIX")!, sites[2]!.at)).toBeLessThan(1);
    expect(friday(MONDAY + 4 * DAY + 11 * HOUR, "NEAREST")).toEqual(sites[0]!.at);
    // Between two records an hour apart, the records win.
    const short = person(...[0, 1, 2, 3].flatMap((d): [number, number, number][] => [[d, 11, 2]]), [4, 10.6, 0], [4, 11.4, 0]);
    expect(haversine(filler(short, sites)(MONDAY + 4 * DAY + 11 * HOUR, "MIX")!, sites[0]!.at)).toBeLessThan(1);
  });
  it("says of every hour whether the network saw it", () => {
    const hours = hourlyPlaces(plain, sites, "MIX");
    expect(hours.map((h) => [hourOf(h.t), h.seen])).toEqual([[8, true], [9, false], [10, false], [11, false], [12, true], [13, true]]);
  });
});

describe("how many records give someone away", () => {
  it("is all of them when two people are always together, and one when they never are", () => {
    const a = person([0, 8, 0], [0, 12, 2], [0, 18, 3]);
    expect(uniquenessOf({ sites, people: [a, { ...a, name: "Q" }] }, 3).map((u) => u.share)).toEqual([0, 0, 0]);
    expect(uniquenessOf({ sites, people: [a, person([1, 8, 0], [1, 12, 2], [1, 18, 3])] }, 2).map((u) => u.share)).toEqual([1, 1]);
    // Nobody can be asked for five records who has three.
    expect(uniquenessOf({ sites, people: [a] }, 5)).toHaveLength(3);
  });
});

describe.each(["cdr", "mpd"] as const)("the desk with the simulated %s", (kind) => {
  let desk: Desk;
  let view: PhoneView;
  let truth: Truth;
  beforeAll(() => {
    desk = createDesk();
    if (kind === "cdr") desk.towers(desk.open("TOWERS", "towers.csv", file("towers-simulated.csv")).guess);
    view = desk.phone(desk.open("PHONE", `${kind}.csv`, file(`${kind}-simulated.csv`)).guess);
    truth = JSON.parse(readFileSync("public/examples/phone/truth.json", "utf8")) as Truth;
  });
  it("reads every row", () => {
    expect(view.left).toEqual({ withoutTime: 0, withoutPlace: 0 });
    expect(view.people).toHaveLength(kind === "cdr" ? 180 : 60);
    expect(view.people.reduce((s, p) => s + p.records, 0)).toBe(view.quality.events);
    expect(view.sites.reduce((s, p) => s + p.records, 0)).toBe(view.quality.events);
  });
  it("finds nearly every home that it names", () => {
    const { homes, works } = desk.check(truth);
    expect(homes.right / homes.found).toBeGreaterThan(0.95);
    expect(works.right / works.found).toBeGreaterThan(0.95);
    // With a few records a day, many people cannot be placed at all.
    expect(homes.found / homes.all).toBeGreaterThan(kind === "cdr" ? 0.6 : 0.99);
  });
  it("shows no flow and no square of fewer people than asked for, and loses none", () => {
    for (const least of [1, 5, 10]) {
      const flows = desk.flows(5, least);
      for (const f of flows.flows) expect(f.people).toBeGreaterThanOrEqual(least);
      expect(flows.flows.reduce((s, f) => s + f.trips, 0) + flows.hiddenTrips).toBe(flows.trips);
      const homes = desk.homes(5, least);
      for (const z of homes.zones) expect(z.people).toBeGreaterThanOrEqual(least);
      expect(homes.zones.reduce((s, z) => s + z.people, 0) + homes.hidden).toBe(view.people.filter((p) => p.home).length);
    }
    const written = JSON.parse(desk.flowsGeoJson(5, 5)) as GeoJSON.FeatureCollection;
    expect(written.features).toHaveLength(desk.flows(5, 5).flows.length);
  });
  it("tries the methods on what it hid, the same way each time", () => {
    const test = desk.test(4)!;
    expect(desk.test(4)).toEqual(test);
    expect(test.results.MIX.error).toBeLessThan(test.results.NEAREST.error);
    expect(test.results.LAST.error).toBeGreaterThan(test.results.NEAREST.error);
  });
  it("puts a person's hours in order, and writes them all down", () => {
    const one = desk.person(view.people.findIndex((p) => p.home && p.work), "MIX");
    expect(new Set(one.hours.map((h) => h.kind)).has("HOME")).toBe(true);
    expect(one.hours.length).toBe(one.way.length);
    const lines = desk.hoursCsv("MIX").trim().split("\n");
    expect(lines[0]).toBe("person,local_time,longitude,latitude,origin");
    expect(lines[1]).toMatch(/^P001,2026-03-0\d \d\d:00,110\.\d{5},-7\.\d{5},(record|worked out)$/);
    expect(lines.length).toBeGreaterThan(view.people.length * 24);
  });
});

describe("the desk", () => {
  const text = (s: string) => new TextEncoder().encode(s);
  it("asks for towers that are missing or have other names", () => {
    const desk = createDesk();
    const { guess } = desk.open("PHONE", "x.csv", text("user,time,cell_id\nu,2026-03-02 07:00,T1\nu,2026-03-02 08:00,T1"));
    expect(() => desk.phone(guess)).toThrow(/where they stand/);
    desk.towers(desk.open("TOWERS", "t.csv", text("cell_id,lat,lng\nA,-7.79,110.36")).guess);
    expect(() => desk.phone(guess)).toThrow(/None of the towers/);
    desk.towers(desk.open("TOWERS", "t.csv", text("cell_id,lat,lng\nT1,-7.79,110.36")).guess);
    expect(desk.phone(guess).quality).toMatchObject({ people: 1, events: 2, sites: 1 });
    expect(desk.test(1)).toBeNull();
    expect(desk.flows(2, 1).trips).toBe(0);
  });
  it("does not let a name become a formula in Excel", () => {
    const desk = createDesk();
    desk.phone(desk.open("PHONE", "x.csv", text('user,time,lat,lng\n=1+1,2026-03-02 07:00,-7.79,110.36\n=1+1,2026-03-02 08:00,-7.79,110.36')).guess);
    expect(desk.hoursCsv("MIX").split("\n")[1]).toMatch(/^"'=1\+1",/);
  });
  it("answers no question before a file is open", () => expect(() => createDesk().flows(2, 1)).toThrow(/Open a file/));
});

describe("the sky behind it all", () => {
  const light = (rgb: readonly number[]) => { const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  it("is light enough for dark letters at every minute", () => {
    const ink = light([0x13, 0x1b, 0x33]);
    for (let t = 0; t <= DAY; t += 300) for (const c of skyColours(t)) expect((light(c) + 0.05) / (ink + 0.05)).toBeGreaterThan(5);
    expect(skyGradient(skyAt(12.5 * HOUR))).toBe("linear-gradient(rgb(156 203 255), rgb(212 233 255) 58%, rgb(246 251 255))");
  });
  it("and arcs go from one place to the other, apart from the way back", () => {
    const [a, b]: LngLat[] = [HERE, shift(HERE, 3000, 1000)] as [LngLat, LngLat];
    const [there, back] = [arc(a!, b!), arc(b!, a!)];
    expect(haversine(there[0]!, a!)).toBeLessThan(1);
    expect(haversine(there.at(-1)!, b!)).toBeLessThan(2);
    expect(haversine(there[10]!, back[10]!)).toBeGreaterThan(500);
  });
});
