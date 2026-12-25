import type { City } from "../dataset/modes";
import { haversine, shift, toPlane, type LngLat } from "../geo/coords";
import { seeded } from "../lab/random";
import { placeAt, type KnownPlace } from "../semantics/places";
import { findStays } from "../semantics/stays";
import { draw, report, within, type Noise } from "./laplace";

export const EPSILON = { min: 0.001, max: 0.05 } as const;
export const REPORTING = ["EACH_POINT", "ONE_PER_PLACE"] as const;
export type Reporting = (typeof REPORTING)[number];
export type PrivacySetup = { /** Privacy budget per metre. */ epsilon: number; adaptive: boolean; reporting: Reporting };
export const PRIVACY_START: PrivacySetup = { epsilon: 0.01, adaptive: false, reporting: "EACH_POINT" };

/** With adaptive noise: how ε changes with the surroundings. Twice the noise where people live, half of it where many come together. */
export const LEVEL = { RESIDENTIAL: 0.5, BUSY: 2, OTHER: 1 } as const;
export type Surroundings = keyof typeof LEVEL;

export type Person = { label: string; points: { t: number; at: LngLat; moving: boolean }[] };
/** The attacker's guess counts as a hit when it is this close to the home, about one block of houses. */
export const HIT_M = 100;
/** The attacker takes the reports of the first and the last ten minutes of the day, because most days begin and end at home. */
const HABIT_S = 600;
/** Travelling reports are useful when they still lie in the right square of this size. */
export const CELL_M = 500;
export const DRAWS = 100;

/** What the surroundings of a position are, from the known places. */
export function surroundingsOf(places: readonly KnownPlace[], p: LngLat): Surroundings {
  const found = placeAt(places, p);
  const category = found?.place.category;
  return category === "HOME" ? "RESIDENTIAL" : category === "TRANSIT_HUB" || category === "WORK_EDU" ? "BUSY" : "OTHER";
}

type Prepared = {
  person: Person; surroundings: Surroundings[];
  /** Which place a point belongs to while someone stays, counted per person. The same number when they come back. −1 on the move. */
  place: number[]; stays: { from: number; to: number }[]; home: LngLat | null; habit: number[];
};

/** The place with the least total distance to all points (Weiszfeld), to within half a metre. One wild report hardly moves it. */
export function middleOf(points: readonly LngLat[]): LngLat {
  const origin = points[0]!;
  if (points.every((p) => p === origin)) return origin;
  const flat = points.map(toPlane(origin));
  let [x, y] = [0, 1].map((k) => flat.reduce((sum, p) => sum + p[k]!, 0) / flat.length) as [number, number];
  for (let step = 0; step < 60; step++) {
    let [sx, sy, sum] = [0, 0, 0];
    for (const [px, py] of flat) {
      const weight = 1 / Math.max(0.5, Math.hypot(px - x, py - y));
      sx += weight * px;
      sy += weight * py;
      sum += weight;
    }
    const moved = Math.hypot(sx / sum - x, sy / sum - y);
    [x, y] = [sx / sum, sy / sum];
    if (moved < 0.05) break;
  }
  return shift(origin, x, y);
}

export function prepare(person: Person, places: readonly KnownPlace[]): Prepared {
  const { points } = person;
  const stays = findStays(points);
  const spots: LngLat[] = [];
  const place = new Array<number>(points.length).fill(-1);
  for (const s of stays) {
    const at = middleOf(points.slice(s.from, s.to + 1).map((p) => p.at));
    let k = spots.findIndex((q) => haversine(q, at) <= 150);
    if (k < 0) k = spots.push(at) - 1;
    place.fill(k, s.from, s.to + 1);
  }
  const [first, last] = [points[0]!, points.at(-1)!];
  const home = places.find((p) => p.category === "HOME" && haversine(p.at, first.at) <= 100 && haversine(p.at, last.at) <= 100)?.at ?? null;
  const habit = points.flatMap((p, i) => (p.t - first.t <= HABIT_S || last.t - p.t <= HABIT_S ? [i] : []));
  return { person, surroundings: points.map((p) => surroundingsOf(places, p.at)), place, stays, home, habit };
}

const levelAt = (p: Prepared, i: number, { epsilon, adaptive }: PrivacySetup) => epsilon * (adaptive ? LEVEL[p.surroundings[i]!] : 1);

/** The noise of one day. Drawn once and scaled for every ε, so that curves compare settings and not luck. */
export function noiseFor(p: Prepared, seed: string): { each: Noise[]; stay: Noise[] } {
  const random = seeded(seed);
  return { each: p.person.points.map(() => draw(random)), stay: Array.from({ length: Math.max(0, ...p.place) + 1 }, () => draw(random)) };
}

/** What a phone would send for every point of the day. */
export function reportsOf(p: Prepared, noise: ReturnType<typeof noiseFor>, setup: PrivacySetup): LngLat[] {
  const first = new Map<number, number>();
  return p.person.points.map((point, i) => {
    const k = p.place[i]!;
    if (setup.reporting === "EACH_POINT" || k < 0) return report(point.at, noise.each[i]!, levelAt(p, i, setup));
    // One answer for a place: worked out at the first point of the first stay there, and given again ever after.
    if (!first.has(k)) first.set(k, i);
    const j = first.get(k)!;
    return report(p.person.points[j]!.at, noise.stay[k]!, levelAt(p, j, setup));
  });
}

export type Outcome = {
  /** Share of the draws in which the attacker's guess lies within 100 m of the home, over the people who have one. Percent. */
  riskPct: number;
  /** How far the guess is from the home in half of the draws, in metres. */
  guessM: number;
  /** Trips whose two ends are still given to the right place, percent. */
  tripsPct: number;
  /** Travelling reports that still lie in the right square of 500 m, percent. */
  cellsPct: number;
  /** The mean of the two above. */
  utilityPct: number;
};

const cellOf = (origin: LngLat) => {
  const [kx, ky] = [111_195 * Math.cos((origin[1] * Math.PI) / 180), 111_195];
  return (p: LngLat) => `${Math.floor(((p[0] - origin[0]) * kx) / CELL_M)},${Math.floor(((p[1] - origin[1]) * ky) / CELL_M)}`;
};
const closest = (places: readonly KnownPlace[], p: LngLat) => places.reduce((best, q) => (haversine(q.at, p) < haversine(best.at, p) ? q : best)).key;

/**
 * Risk and usefulness of one setting, over everyone in a city and many draws of the noise.
 *
 * The attacker knows the habit of beginning and ending the day at home and nothing else, and takes the point closest to all
 * reports of these minutes. Whoever counts trips is assumed to know when each stay was, and takes the same kind of middle.
 */
export function evaluate(city: City, people: readonly Prepared[], places: readonly KnownPlace[], setups: readonly PrivacySetup[], draws = DRAWS): Outcome[] {
  const cell = cellOf(places[0]!.at);
  const known = people.map((p) => ({
    cells: p.person.points.map((q) => (q.moving ? cell(q.at) : "")),
    ends: p.stays.map((s) => closest(places, middleOf(p.person.points.slice(s.from, s.to + 1).map((q) => q.at)))),
  }));
  const tally = setups.map(() => ({ hits: 0, homes: 0, guesses: [] as number[], trips: 0, right: 0, cells: 0, kept: 0 }));
  for (let d = 0; d < draws; d++) {
    people.forEach((p, who) => {
      const noise = noiseFor(p, `${city}:${p.person.label}:${d}`);
      setups.forEach((setup, k) => {
        const t = tally[k]!;
        const sent = reportsOf(p, noise, setup);
        if (p.home) {
          const guess = middleOf(p.habit.map((i) => sent[i]!));
          const off = haversine(guess, p.home);
          t.homes++;
          t.guesses.push(off);
          if (off <= HIT_M) t.hits++;
        }
        const ends = p.stays.map((s) => closest(places, middleOf(sent.slice(s.from, s.to + 1))));
        for (let i = 1; i < ends.length; i++) {
          t.trips++;
          if (ends[i] === known[who]!.ends[i] && ends[i - 1] === known[who]!.ends[i - 1]) t.right++;
        }
        sent.forEach((q, i) => {
          const right = known[who]!.cells[i]!;
          if (!right) return;
          t.cells++;
          if (cell(q) === right) t.kept++;
        });
      });
    });
  }
  const share = (part: number, all: number) => (all ? (100 * part) / all : 0);
  return tally.map((t) => {
    const [tripsPct, cellsPct] = [share(t.right, t.trips), share(t.kept, t.cells)];
    return { riskPct: share(t.hits, t.homes), guessM: t.guesses.sort((a, b) => a - b)[Math.floor(t.guesses.length / 2)] ?? 0, tripsPct, cellsPct, utilityPct: (tripsPct + cellsPct) / 2 };
  });
}

/** Thirteen values of ε from one end of the slider to the other, equally far apart on a logarithmic scale. */
export const GRID = Array.from({ length: 13 }, (_, i) => Number((EPSILON.min * (EPSILON.max / EPSILON.min) ** (i / 12)).toPrecision(3)));
/** The chance that a single report, and not an average, lies within 100 m of the home. */
export const singleRisk = (epsilon: number) => 100 * within(HIT_M, epsilon);
/** Reports that carry fresh noise: each of them spends the budget once more. */
export const freshReports = (p: Prepared, reporting: Reporting) => (reporting === "EACH_POINT" ? p.place.length : p.place.filter((k) => k < 0).length + Math.max(0, ...p.place.map((k) => k + 1)));
export type { Prepared };
