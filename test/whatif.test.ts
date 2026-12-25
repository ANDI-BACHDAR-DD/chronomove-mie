import { describe, expect, it } from "vitest";
import { briefNumbers } from "@/lib/brief";
import { CITIES } from "@/lib/dataset/modes";
import { contributions, DRAWS, MEASURES, MIDDLE, outcome, simulate, swings, UNKNOWNS, type Draw, type Measure, type Setup } from "@/lib/whatif/model";
import { change, readings, toCsv } from "@/lib/whatif/report";
import { LIMITS, readSetup, START, writeSetup } from "@/lib/whatif/setup";
import { FACTS, SOURCES, TRAVEL, type Flow } from "@/lib/whatif/sources";

const only = (...on: Measure[]) => Object.fromEntries(MEASURES.map((m) => [m, on.includes(m)])) as Record<Measure, boolean>;
const scene = (city: Setup["city"], on: Measure[], part: Partial<Setup> = {}): Setup => ({ ...START[city], on: only(...on), ...part });
const sum = (flow: Flow) => Object.values(flow).reduce((a, b) => a + b, 0);
const corners: Draw[] = [MIDDLE, ...[0, 1].map((v) => Object.fromEntries(UNKNOWNS.map((u) => [u.key, v])) as Draw), ...UNKNOWNS.map((u) => ({ ...MIDDLE, [u.key]: 1 }))];
const subsets: Measure[][] = [[], ["ZONE"], ["TRANSIT"], ["BIKE"], ["ZONE", "BIKE"], ["TRANSIT", "BIKE"], ["ZONE", "TRANSIT"], ["ZONE", "TRANSIT", "BIKE"]];

describe("what the simulator starts from", () => {
  it.each(CITIES)("is whole in %s: shares and flows sum to one, and every range runs upwards", (city) => {
    const facts = FACTS[city];
    expect(sum(facts.split)).toBeCloseTo(1, 12);
    for (const flow of [...facts.toPt, ...facts.toBike, facts.fromCar]) expect(sum(flow)).toBeCloseTo(1, 12);
    for (const u of UNKNOWNS) expect(Math.abs(u.range(START[city])[1])).toBeGreaterThanOrEqual(Math.abs(u.range(START[city])[0]));
  });
  it("matches the published factors", () => {
    // 2.41 kg a litre, 28 km a litre and 1.27 persons, worked out by hand.
    expect(FACTS.JOG.grams.MOTO).toBeCloseTo(67.77, 2);
    expect(FACTS.JOG.grams.CAR).toBeCloseTo(161.79, 2);
    expect(FACTS.JOG.grams.PT[0]).toBeCloseTo(129.59, 2);
    for (const u of UNKNOWNS) for (const key of u.sources) expect(SOURCES[key].url).toMatch(/^https:\/\//);
  });
});

describe("a measure", () => {
  it.each(CITIES)("never makes or loses a trip without saying so, in %s", (city) => {
    for (const on of subsets) for (const horizon of ["FIRST_YEAR", "LONG_RUN"] as const) for (const draw of corners) {
      const o = outcome(scene(city, on, { horizon, fare: LIMITS.fare[1], service: LIMITS.service[1] }), only(...on), draw);
      expect(sum(o.trips) + o.lost - o.gained).toBeCloseTo(1, 10);
      for (const m of TRAVEL) expect(o.trips[m]).toBeGreaterThanOrEqual(-1e-12);
      expect(Math.min(o.lost, o.gained)).toBeGreaterThanOrEqual(-1e-12);
    }
  });
  it.each(CITIES)("that is not taken changes nothing, in %s", (city) => {
    const r = simulate(scene(city, []));
    expect([r.change.mean, r.change.low, r.change.high, r.better]).toEqual([0, 0, 0, 0]);
    expect(simulate(scene(city, ["TRANSIT"], { fare: 0, service: 0 })).change.mean).toBeCloseTo(0, 9);
  });
  it("gives riders the published elasticity while they are few, and less when they are many", () => {
    const riders = (city: Setup["city"]) => outcome(scene(city, ["TRANSIT"], { fare: 10, service: 0 }), only("TRANSIT"), { ...MIDDLE, fare: 0.5 }).riders;
    const full = 0.9 ** -0.75;
    expect(riders("JOG")).toBeCloseTo(full, 2);
    expect(riders("JOG")).toBeLessThan(full);
    expect(riders("ZRH") - 1).toBeLessThan(0.75 * (full - 1));
    expect(riders("ZRH")).toBeGreaterThan(1);
  });
  it("is split among the measures so that the parts add up, whatever the order", () => {
    for (const city of CITIES) for (const on of subsets) for (const draw of corners) {
      const s = scene(city, on);
      const parts = contributions(s, draw);
      expect(parts.ZONE + parts.TRANSIT + parts.BIKE).toBeCloseTo(outcome(s, s.on, draw).kg - outcome(s, only(), draw).kg, 6);
      for (const m of MEASURES) if (!on.includes(m)) expect(parts[m]).toBe(0);
    }
  });
  it("needs more buses once they are full, and their CO2 is counted", () => {
    const s = scene("JOG", ["ZONE"]);
    const o = outcome(s, s.on, MIDDLE);
    expect(o.riders / o.service).toBeCloseTo(0.7 / 0.3, 9);
    expect(o.service).toBeGreaterThan(5);
    const buses = (s.trips * s.km * FACTS.JOG.split.PT * (o.service - 1) * ((FACTS.JOG.grams.PT[0] + FACTS.JOG.grams.PT[1]) / 2)) / 1000;
    const rest = (s.trips * s.km * ((FACTS.JOG.split.CAR - o.trips.CAR) * FACTS.JOG.grams.CAR + (FACTS.JOG.split.MOTO - o.trips.MOTO) * FACTS.JOG.grams.MOTO)) / 1000;
    // What is left between the two is driven to other places instead.
    expect(o.kg - outcome(s, only(), MIDDLE).kg).toBeGreaterThan(buses - rest);
    expect(outcome(s, s.on, { ...MIDDLE, elsewhere: 0 }).kg - outcome(s, only(), MIDDLE).kg).toBeCloseTo(buses - rest, 6);
  });
  it("grows with the number of trips and their length, and with nothing else", () => {
    const one = simulate(scene("ZRH", ["TRANSIT", "BIKE"]));
    const two = simulate(scene("ZRH", ["TRANSIT", "BIKE"], { trips: 20_000, km: 7.2 }));
    expect(two.change.mean / one.change.mean).toBeCloseTo(4, 9);
    expect(two.percent.mean).toBeCloseTo(one.percent.mean, 9);
    expect(one.tonnes.mean).toBeCloseTo((one.change.mean * 220) / 1000, 9);
  });
});

describe("the answer of the simulator", () => {
  it("is the same for the same setup, and the mean lies between its bounds", () => {
    for (const city of CITIES) {
      const s = scene(city, ["ZONE", "TRANSIT", "BIKE"]);
      const [a, b] = [simulate(s), simulate(s)];
      expect(a).toEqual(b);
      for (const e of [a.change, a.percent, a.tonnes, a.after.kg, ...Object.values(a.parts), ...Object.values(a.after.trips)]) expect(e.mean >= e.low - 1e-12 && e.mean <= e.high + 1e-12).toBe(true);
      expect(MEASURES.reduce((x, m) => x + a.parts[m].mean, 0)).toBeCloseTo(a.change.mean, 6);
      expect(a.after.kg.mean - a.today.kg.mean).toBeCloseTo(a.change.mean, 6);
    }
    expect(DRAWS).toBe(2000);
  });
  it("ranks the unknowns by how far they move it, and leaves out those that play no part", () => {
    const all = swings(scene("ZRH", ["ZONE", "TRANSIT", "BIKE"]));
    const width = all.map((w) => Math.abs(w.high - w.low));
    expect(width).toEqual([...width].sort((a, b) => b - a));
    expect(swings(scene("ZRH", ["BIKE"])).map((w) => w.key).sort()).toEqual(["bike", "newBike", "toBike"]);
    // Bicycles make no CO2 on the road in Yogyakarta, so their factor cannot matter.
    expect(swings(scene("JOG", ["BIKE"])).some((w) => w.key === "newBike")).toBe(false);
  });
  it("is put into words that follow from the numbers", () => {
    const say = (s: Setup) => readings(s, simulate(s)).join(" ");
    expect(say(scene("ZRH", []))).toBe("No measure is chosen, so nothing changes.");
    expect(say(scene("JOG", ["ZONE"]))).toContain("do not fit");
    expect(say(scene("ZRH", ["ZONE"]))).not.toContain("do not fit");
    expect(say(scene("JOG", ["TRANSIT"], { horizon: "FIRST_YEAR" }))).toContain("more CO2 than it saves");
    expect(say(scene("JOG", ["TRANSIT"]))).toContain("only 0.7% used public transport");
    expect([change(-0.04), change(-3.26), change(12.4), change(-1234.5)]).toEqual(["0.0", "−3.3", "+12", "−1,235"]);
  });
  it("can be taken along as a table", () => {
    const s = scene("ZRH", ["TRANSIT"]);
    const lines = toCsv(s, simulate(s)).trim().split("\n");
    expect(lines[0]).toBe("quantity,unit,mean,p05,p95");
    expect(lines.filter((l) => /^"?Part of/.test(l))).toHaveLength(1);
    expect(lines.at(-1)).toContain("CO2 of a new bicycle trip");
  });
  it("gives the brief its numbers", () => {
    const n = briefNumbers();
    expect(n.transit.ZRH.change.high).toBeLessThan(0);
    expect(Math.abs(n.transit.JOG.percent.mean)).toBeLessThan(0.5);
    expect(n.zoneService).toBeGreaterThan(5);
    expect(n.privacy.epsilon).toBe(0.0098);
  });
});

describe("a scenario in an address", () => {
  it("comes back as it went", () => {
    for (const city of CITIES) for (const on of subsets) {
      const s = scene(city, on, { fare: 45, service: 0, horizon: "FIRST_YEAR", trips: 42_000, km: 7.3, days: 365 });
      expect(readSetup(Object.fromEntries(new URLSearchParams(writeSetup(s))))).toEqual(s);
    }
  });
  it("cannot carry anything that does not fit", () => {
    expect(readSetup({})).toEqual(START.ZRH);
    expect(readSetup({ city: "paris", fare: "abc", km: "", trips: ["1", "2"], horizon: "x" })).toEqual(START.ZRH);
    const wild = readSetup({ city: "jog", measures: "zone.rockets", fare: "-20", service: "1e9", trips: "Infinity", km: "0", days: "12.6" });
    expect(wild).toEqual({ ...START.JOG, on: only("ZONE"), fare: 0, service: LIMITS.service[1], km: 1, days: 13 });
  });
});
