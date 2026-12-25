import type { City } from "./dataset/modes";

const group = (digits: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const metres = (m: number) => (m < 100 ? `${group(1).format(m)} m` : `${group(0).format(m)} m`);
export const kilometres = (m: number) => `${group(1).format(m / 1000)} km`;
export const percent = (value: number) => `${group(0).format(value)}%`;
export const duration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
};
/** Like `duration`, but short gaps are given in seconds. */
export const shortly = (seconds: number) => (seconds < 120 ? `${Math.round(seconds)} s` : duration(seconds));
/** As APA writes it: no zero before the point, and never "p = .000". */
export const pValue = (p: number) => (p < 0.001 ? "p < .001" : p > 0.999 ? "p > .999" : `p = ${p.toFixed(3).replace(/^0/, "")}`);

/** Two digits with a real minus sign, and no minus before a zero. */
export const signed = (value: number) => (Math.abs(value) < 0.005 ? "0.00" : value.toFixed(2).replace("-", "−"));

const ZONE: Record<City, string> = { ZRH: "Europe/Zurich", JOG: "Asia/Jakarta" };
export const timeIn = (city: City, date: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: ZONE[city] }).format(date);
export const dayIn = (city: City, date: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONE[city] }).format(date);
export const exactTimeIn = (city: City, date: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: ZONE[city] }).format(date);
/** Hours from UTC on that day, as "+01:00": Zurich changes its clocks. */
export const offsetOf = (city: City, date: Date) => /[+-]\d\d:\d\d/.exec(new Intl.DateTimeFormat("en-GB", { timeZone: ZONE[city], timeZoneName: "longOffset" }).format(date))?.[0] ?? "+00:00";

export const CITY_SLUG = { ZRH: "zurich", JOG: "yogyakarta" } as const satisfies Record<City, string>;
export const CITY_NAME = { ZRH: "Zurich", JOG: "Yogyakarta" } as const satisfies Record<City, string>;
export const cityOf = (slug: string): City | null => (slug === "zurich" ? "ZRH" : slug === "yogyakarta" ? "JOG" : null);
