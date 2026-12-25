import type { City } from "../dataset/modes";
import { seeded } from "../lab/random";
import { FACTS, TRAVEL, type Flow, type Range, type SourceKey, type Split, type Travel } from "./sources";

/**
 * What a measure does to how people travel, and what that does to the CO2. Published effects are applied to a city's own mode
 * shares: a pivot-point model, which starts from what is observed and only calculates the change.
 */

export const MEASURES = ["ZONE", "TRANSIT", "BIKE"] as const;
export type Measure = (typeof MEASURES)[number];
export const HORIZONS = ["FIRST_YEAR", "LONG_RUN"] as const;
export type Horizon = (typeof HORIZONS)[number];
export type Setup = {
  city: City; on: Record<Measure, boolean>; /** Percent off the fare, and percent more departures. */ fare: number; service: number;
  horizon: Horizon; /** Trips on a day in the corridor, their length in km, and days in a year. */ trips: number; km: number; days: number;
};

/** What is not known exactly. Every draw picks one value for each, evenly between low and high. */
type Unknown = { key: string; name: string; range: (s: Setup) => Range; unit: "percent" | "elasticity" | "grams" | "mix"; measure: Measure | "ALL"; evidence: "strong" | "fair" | "weak"; sources: readonly SourceKey[]; note: string };
const FARE: Record<Horizon, Range> = { FIRST_YEAR: [-0.26, -0.4], LONG_RUN: [-0.65, -0.85] };
const SERVICE: Record<Horizon, Range> = { FIRST_YEAR: [0.38, 0.55], LONG_RUN: [0.66, 0.75] };
export const UNKNOWNS = [
  { key: "zone", name: "Motor trips that the zone ends", range: () => [0.1, 0.2], unit: "percent", measure: "ZONE", evidence: "fair", sources: ["kuss"], note: "Traffic into the centres of Rome and Oslo before and after. Other things changed at the same time." },
  { key: "elsewhere", name: "Lost trips that drive somewhere else", range: () => [0, 1], unit: "percent", measure: "ZONE", evidence: "weak", sources: [], note: "Not known. A driver who no longer comes may stay at home or drive to another place." },
  { key: "fare", name: "Fare elasticity", range: (s) => FARE[s.horizon], unit: "elasticity", measure: "TRANSIT", evidence: "strong", sources: ["paulley", "dunkerley"], note: "Reviews of many studies, most of them British. The values are for the rush hour and for commuters." },
  { key: "service", name: "Service elasticity", range: (s) => SERVICE[s.horizon], unit: "elasticity", measure: "TRANSIT", evidence: "strong", sources: ["paulley", "holmgren"], note: "Riders gained for more vehicle kilometres." },
  { key: "toPt", name: "Where new riders come from", range: () => [0, 1], unit: "mix", measure: "TRANSIT", evidence: "fair", sources: ["dunkerley", "munawar"], note: "From a survey of riders (0) to the city's own mode shares (1)." },
  { key: "bike", name: "Growth of cycling", range: () => [0.11, 0.48], unit: "percent", measure: "BIKE", evidence: "strong", sources: ["kraus"], note: "Pop-up lanes in 106 European cities, compared with cities that built fewer. In a pandemic." },
  { key: "toBike", name: "Where new cyclists come from", range: () => [0, 1], unit: "mix", measure: "BIKE", evidence: "fair", sources: ["dunkerley", "bigazzi"], note: "From bicycles in British cities (0) to e-bikes in 24 studies (1)." },
  { key: "pt", name: "CO2 of public transport", range: (s) => FACTS[s.city].grams.PT, unit: "grams", measure: "ALL", evidence: "fair", sources: ["zhaw2023", "zhaw2026", "wri", "risdiyanto"], note: "Two editions of one Swiss list, or a medium and a big bus in Indonesia." },
  { key: "newBike", name: "CO2 of a new bicycle trip", range: (s) => FACTS[s.city].grams.NEW_BIKE, unit: "grams", measure: "BIKE", evidence: "fair", sources: ["zhaw2023"], note: "From a bicycle to an e-bike. Zero in Yogyakarta, where only fuel burnt on the road is counted." },
] as const satisfies readonly Unknown[];
export type UnknownKey = (typeof UNKNOWNS)[number]["key"];
/** A position between low and high for each: 0 is low, 1 is high. */
export type Draw = Record<UnknownKey, number>;
export const MIDDLE = Object.fromEntries(UNKNOWNS.map((u) => [u.key, 0.5])) as Draw;

const between = ([low, high]: Range, f: number) => low + (high - low) * f;
const blend = ([a, b]: readonly [Flow, Flow], f: number): Flow => Object.fromEntries([...TRAVEL, "NEW" as const].map((k) => [k, between([a[k] ?? 0, b[k] ?? 0], f)]));

export type Outcome = {
  /** Trips by mode, as a share of today's trips. */ trips: Split; /** Trips that are no longer made here, and trips nobody made before. */ lost: number; gained: number;
  /** Kilograms of CO2 a day. */ kg: number; /** Vehicle kilometres of public transport, 1 is today. */ service: number; /** Riders, 1 is today. */ riders: number;
};

/** One answer: a set of measures, and one value for everything that is not known exactly. */
export function outcome(s: Setup, on: Record<Measure, boolean>, draw: Draw): Outcome {
  const facts = FACTS[s.city];
  const value = (key: UnknownKey) => between(UNKNOWNS.find((u) => u.key === key)!.range(s), draw[key]);
  const trips: Split = { ...facts.split };
  let [lost, gained, driven] = [0, 0, 0];

  /** Moves trips to one mode. What the others do not have cannot come from them, so it counts as new. */
  const shift = (to: Travel, amount: number, from: Flow) => {
    const motor = trips.CAR + trips.MOTO;
    let moved = 0;
    const take = (mode: Travel, wanted: number) => {
      const got = Math.min(trips[mode], wanted);
      trips[mode] -= got;
      moved += got;
    };
    for (const mode of TRAVEL) {
      const wanted = amount * (from[mode] ?? 0);
      // Where the source knows no motorcycles, "car" means whatever people drive here.
      if (mode === "CAR" && from.MOTO === undefined && motor > 0) for (const m of ["CAR", "MOTO"] as const) take(m, (wanted * facts.split[m]) / (facts.split.CAR + facts.split.MOTO));
      else if (mode !== to) take(mode, wanted);
    }
    trips[to] += amount;
    gained += amount - moved;
  };
  /** A mode's odds against all others grow by a factor. While its share is small, so does the share. A big share cannot pass one. */
  const extra = (mode: Travel, factor: number) => {
    const all = TRAVEL.reduce((sum, m) => sum + trips[m], 0);
    const share = trips[mode] / all;
    return all * ((share * factor) / (1 - share + share * factor) - share);
  };

  if (on.ZONE) {
    const elsewhere = value("elsewhere");
    for (const mode of ["CAR", "MOTO"] as const) {
      const off = facts.split[mode] * value("zone");
      trips[mode] -= off;
      for (const m of ["PT", "BIKE", "WALK"] as const) trips[m] += off * facts.fromCar[m]!;
      trips.CAR += off * facts.fromCar.CAR!;
      lost += off * facts.fromCar.NEW!;
      driven += off * facts.fromCar.NEW! * elsewhere * (mode === "CAR" ? facts.grams.CAR : facts.grams.MOTO);
    }
  }
  if (on.TRANSIT) {
    const factor = (1 - s.fare / 100) ** value("fare") * (1 + s.service / 100) ** value("service");
    shift("PT", extra("PT", factor), blend(facts.toPt, draw.toPt));
  }
  const before = trips.BIKE;
  if (on.BIKE) shift("BIKE", extra("BIKE", 1 + value("bike")), withoutEmpty(blend(facts.toBike, draw.toBike)));
  const newBikes = Math.max(0, trips.BIKE - before);

  const riders = trips.PT / facts.split.PT;
  // A bus or tram makes its CO2 whether someone gets on or not. More of it comes from more vehicles, planned or needed.
  const service = Math.max(1 + (on.TRANSIT ? s.service / 100 : 0), riders / facts.room);
  const grams = trips.CAR * facts.grams.CAR + trips.MOTO * facts.grams.MOTO + driven + facts.split.PT * service * value("pt") + (trips.BIKE - newBikes) * facts.grams.BIKE + newBikes * value("newBike");
  return { trips, lost, gained, kg: (s.trips * s.km * grams) / 1000, service, riders };
}
/** The published lists name no motorcycles, which is not the same as zero. */
const withoutEmpty = ({ MOTO, ...flow }: Flow): Flow => (MOTO ? { MOTO, ...flow } : flow);

const NONE: Record<Measure, boolean> = { ZONE: false, TRANSIT: false, BIKE: false };
const ORDERS: Measure[][] = [["ZONE", "TRANSIT", "BIKE"], ["ZONE", "BIKE", "TRANSIT"], ["TRANSIT", "ZONE", "BIKE"], ["TRANSIT", "BIKE", "ZONE"], ["BIKE", "ZONE", "TRANSIT"], ["BIKE", "TRANSIT", "ZONE"]];

/** What each measure adds, as the mean over all six orders of adding them (Shapley value). It sums to the whole change. */
export function contributions(s: Setup, draw: Draw): Record<Measure, number> {
  const known = new Map<string, number>();
  const kg = (on: Record<Measure, boolean>) => {
    const key = MEASURES.map((m) => Number(on[m])).join("");
    if (!known.has(key)) known.set(key, outcome(s, on, draw).kg);
    return known.get(key)!;
  };
  const sum: Record<Measure, number> = { ZONE: 0, TRANSIT: 0, BIKE: 0 };
  for (const order of ORDERS) {
    const on = { ...NONE };
    for (const m of order) {
      if (!s.on[m]) continue;
      const before = kg(on);
      on[m] = true;
      sum[m] += (kg(on) - before) / ORDERS.length;
    }
  }
  return sum;
}

export type Estimate = { mean: number; low: number; high: number };
const estimate = (values: number[]): Estimate => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
  return { mean: values.reduce((a, b) => a + b, 0) / values.length, low: at(0.05), high: at(0.95) };
};

export const DRAWS = 2000;
export type Result = {
  today: { trips: Split; kg: Estimate }; after: { trips: Record<Travel, Estimate>; kg: Estimate; lost: Estimate; gained: Estimate; service: Estimate; riders: Estimate };
  /** Kilograms a day. Negative means less CO2. */ change: Estimate; percent: Estimate; /** Tonnes a year. */ tonnes: Estimate; parts: Record<Measure, Estimate>;
  /** Share of the draws in which there is less CO2 than today. */ better: number;
};

/** The same setup always gives the same numbers: the draws come from a fixed seed. */
export function simulate(s: Setup): Result {
  const random = seeded("what-if");
  const rows = Array.from({ length: DRAWS }, () => {
    const draw = Object.fromEntries(UNKNOWNS.map((u) => [u.key, random()])) as Draw;
    const [today, after] = [outcome(s, NONE, draw), outcome(s, s.on, draw)];
    return { today: today.kg, after, parts: contributions(s, draw) };
  });
  const of = (f: (r: (typeof rows)[number]) => number) => estimate(rows.map(f));
  const each = <K extends string>(keys: readonly K[], f: (r: (typeof rows)[number], k: K) => number) => Object.fromEntries(keys.map((k) => [k, of((r) => f(r, k))])) as Record<K, Estimate>;
  return {
    today: { trips: FACTS[s.city].split, kg: of((r) => r.today) },
    after: { trips: each(TRAVEL, (r, k) => r.after.trips[k]), kg: of((r) => r.after.kg), lost: of((r) => r.after.lost), gained: of((r) => r.after.gained), service: of((r) => r.after.service), riders: of((r) => r.after.riders) },
    change: of((r) => r.after.kg - r.today), percent: of((r) => (100 * (r.after.kg - r.today)) / r.today), tonnes: of((r) => ((r.after.kg - r.today) * s.days) / 1000),
    parts: each(MEASURES, (r, m) => r.parts[m]), better: rows.filter((r) => r.after.kg < r.today - 1e-9).length / rows.length,
  };
}

export type Swing = { key: UnknownKey; low: number; high: number };
/** How far the change moves when one unknown goes from low to high and all others stay in the middle. The widest first. */
export function swings(s: Setup): Swing[] {
  const change = (draw: Draw) => outcome(s, s.on, draw).kg - outcome(s, NONE, draw).kg;
  return UNKNOWNS.filter((u) => u.measure === "ALL" || s.on[u.measure])
    .map((u) => ({ key: u.key, low: change({ ...MIDDLE, [u.key]: 0 }), high: change({ ...MIDDLE, [u.key]: 1 }) }))
    .filter((w) => Math.abs(w.high - w.low) > 1e-9)
    .sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low));
}
