import { isCity, type City } from "../dataset/modes";
import { MEASURES, type Horizon, type Measure, type Setup } from "./model";

/** The setup as an address, so that a scenario can be shared. Whatever does not fit is replaced by the value of the start. */

/** Not beyond half the fare: elasticities come from small changes, and for a free ride the formula has no answer at all. */
export const LIMITS = { fare: [0, 50, 5], service: [0, 100, 5], trips: [1000, 100_000, 1000], km: [1, 20, 0.1], days: [1, 365, 1] } as const satisfies Record<string, readonly [min: number, max: number, step: number]>;
export type Amount = keyof typeof LIMITS;

/** The lengths are those of the corridors on the map. */
export const START: Record<City, Setup> = {
  ZRH: { city: "ZRH", on: { ZONE: false, TRANSIT: true, BIKE: true }, fare: 30, service: 20, horizon: "LONG_RUN", trips: 10_000, km: 3.6, days: 220 },
  JOG: { city: "JOG", on: { ZONE: false, TRANSIT: true, BIKE: true }, fare: 30, service: 20, horizon: "LONG_RUN", trips: 10_000, km: 3.2, days: 220 },
};
const HORIZON: Record<string, Horizon> = { first: "FIRST_YEAR", long: "LONG_RUN" };

type Query = Record<string, string | string[] | undefined>;
export function readSetup(query: Query): Setup {
  const text = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const city = text("city")?.toUpperCase();
  const start = START[isCity(city) ? city : "ZRH"];
  const amount = (key: Amount) => {
    const [min, max] = LIMITS[key];
    const value = Number(text(key)?.trim() || NaN);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, key === "km" ? Math.round(value * 10) / 10 : Math.round(value))) : start[key];
  };
  const chosen = text("measures")?.toUpperCase().split(".");
  return {
    city: start.city, on: chosen ? (Object.fromEntries(MEASURES.map((m) => [m, chosen.includes(m)])) as Record<Measure, boolean>) : start.on,
    fare: amount("fare"), service: amount("service"), trips: amount("trips"), km: amount("km"), days: amount("days"), horizon: HORIZON[text("horizon") ?? ""] ?? start.horizon,
  };
}

export const writeSetup = (s: Setup): string =>
  new URLSearchParams({ city: s.city.toLowerCase(), measures: MEASURES.filter((m) => s.on[m]).join(".").toLowerCase() || "none", fare: String(s.fare), service: String(s.service), horizon: s.horizon === "FIRST_YEAR" ? "first" : "long", trips: String(s.trips), km: String(s.km), days: String(s.days) }).toString();
