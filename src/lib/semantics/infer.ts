import type { Mode, PlaceCategory, PointMode } from "../dataset/modes";
import { closestOnSegment, haversine, type LngLat } from "../geo/coords";
import { findMoves, MOVES, type Fix, type Move } from "./modes";
import { placeAt, type Found, type KnownPlace } from "./places";
import { findStays } from "./stays";

/** What a stay was for. RESIDENTIAL is a quarter where people live, HOME somebody's own place in it. */
export type Activity = "HOME" | "RESIDENTIAL" | "WORK_EDU" | "TRANSIT_HUB" | "RECREATION" | "SIGHT" | "UNKNOWN";
export const ACTIVITY_NAME: Record<Activity, string> = { HOME: "Home", RESIDENTIAL: "In a residential quarter", WORK_EDU: "Work or study", TRANSIT_HUB: "Station or stop", RECREATION: "Leisure", SIGHT: "At a landmark", UNKNOWN: "Unknown" };
const ACTIVITY_OF: Record<PlaceCategory, Activity> = { HOME: "RESIDENTIAL", WORK_EDU: "WORK_EDU", TRANSIT_HUB: "TRANSIT_HUB", RECREATION: "RECREATION", LANDMARK: "SIGHT" };

/** The modes this can tell apart. A motorcycle counts as a car: positions alone do not show the difference. */
export type FoundMode = Extract<Mode, "WALK" | "BIKE" | "RAIL_TRANSIT" | "CAR">;
export const FOUND_MODES = ["WALK", "BIKE", "RAIL_TRANSIT", "CAR"] as const satisfies readonly FoundMode[];
export const FOUND_NAME: Record<FoundMode, string> = { WALK: "On foot", BIKE: "Bicycle", RAIL_TRANSIT: "Rail or tram", CAR: "Car or motorcycle" };
/** The answer that would be right for a true mode. */
export const rightFor = (mode: Mode): FoundMode => (mode === "MOTORCYCLE" ? "CAR" : mode === "TRAIL_RUN" ? "WALK" : mode);

export type Stay = { kind: "STAY"; from: number; to: number; at: LngLat; activity: Activity; place: Found | null; why: string };
export type Leg = {
  kind: "LEG"; from: number; to: number; mode: FoundMode; metres: number; seconds: number;
  /** Medians over the leg of what was measured around every tick. */
  speed: number; top: number; change: number; straight: number;
  /** Share of a ride within 25 m of a railway line. Null on foot and by bicycle, where it is not looked at. */
  onRails: number | null;
};
export type Day = { events: (Stay | Leg)[]; /** The answer for every point. */ modes: (FoundMode | "STAY")[] };

/** A ride is by rail when this share of its points lies this close to a line. */
export const RAILS = { share: 0.8, metres: 25, least: 400 } as const;
/** Two stays this close to each other are at the same place, as within one stay. */
const SAME_M = 150;

const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const centre = (points: readonly LngLat[]): LngLat => [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];

/** Stays, what they were for, and how someone travelled between them, from positions and times alone. */
export function inferDay(fixes: readonly Fix[], world: { places: readonly KnownPlace[]; rails: readonly (readonly LngLat[])[] }): Day {
  // Homes are points that the simulation made up. Knowing them would be cheating, so only their quarters are used.
  const places = world.places.map((p) => (p.category === "HOME" ? { ...p, at: [0, 0] as LngLat, name: p.zone ?? p.name } : p));
  const spans = findStays(fixes);
  const spots = spans.map((s) => centre(fixes.slice(s.from, s.to + 1).map((p) => p.at)));
  const [first, last] = [spots[0], spots.at(-1)];
  const roundTrip = spots.length > 1 && haversine(first!, last!) <= SAME_M;
  const modes = new Array<FoundMode | "STAY">(fixes.length).fill("WALK");
  const events: Day["events"] = [];

  const stay = (i: number): Stay => {
    const at = spots[i]!;
    const place = placeAt(places, at);
    const base = { kind: "STAY" as const, ...spans[i]!, at, place };
    const known = place ? ACTIVITY_OF[place.place.category] : null;
    // A known place says more than a habit: whoever starts and ends at a station does not live there.
    if (roundTrip && haversine(at, first!) <= SAME_M && (known === null || known === "RESIDENTIAL")) return { ...base, activity: "HOME", why: `The day begins and ends here${known ? `, in the residential quarter ${place!.place.name}` : ""}.` };
    if (place) return { ...base, activity: ACTIVITY_OF[place.place.category], why: place.how === "AT" ? `${Math.round(place.metres)} m from ${place.place.name}.` : place.how === "INSIDE" ? `Inside the zone ${place.place.zone}.` : `The closest known place, ${Math.round(place.metres)} m away.` };
    return { ...base, activity: "UNKNOWN", why: "No known place within 400 m." };
  };

  const travel = (from: number, to: number) => {
    if (from > to) return;
    const own = fixes.slice(from, to + 1);
    const pieces = findMoves(own);
    const ticks = pieces.flatMap((p) => p.ticks.map((tick, i) => ({ t: tick.t, move: p.moves[i]!, features: p.features[i]! })));
    // Too short or too thin to measure: whatever lies closest in time decides, and walking when there is nothing.
    let k = 0;
    const moves: Move[] = own.map((p) => {
      while (k + 1 < ticks.length && Math.abs(ticks[k + 1]!.t - p.t) <= Math.abs(ticks[k]!.t - p.t)) k++;
      return ticks[k]?.move ?? MOVES[0];
    });
    for (let i = 0; i < own.length; ) {
      let j = i;
      while (j + 1 < own.length && moves[j + 1] === moves[i]) j++;
      const leg = describe(from + i, from + j, moves[i]!, ticks.filter((x) => x.t >= own[i]!.t && x.t <= own[j]!.t).map((x) => x.features));
      events.push(leg);
      modes.fill(leg.mode, leg.from, leg.to + 1);
      i = j + 1;
    }
  };

  const describe = (from: number, to: number, move: Move, features: { speed: number; top: number; change: number; straight: number }[]): Leg => {
    const line = fixes.slice(Math.max(0, from - 1), to + 1);
    const metres = line.reduce((s, p, i) => s + (i ? haversine(line[i - 1]!.at, p.at) : 0), 0);
    const near = (p: LngLat) => world.rails.some((rail) => rail.some((a, i) => i > 0 && Math.abs(a[0] - p[0]) < 0.01 && closestOnSegment(p, rail[i - 1]!, a).distance <= RAILS.metres));
    const onRails = move === "MOTOR" ? line.filter((p) => near(p.at)).length / line.length : null;
    const mode: FoundMode = move !== "MOTOR" ? move : onRails! >= RAILS.share && metres >= RAILS.least ? "RAIL_TRANSIT" : "CAR";
    const of = (f: "speed" | "top" | "change" | "straight") => middle(features.map((x) => x[f]));
    return { kind: "LEG", from, to, mode, metres, seconds: fixes[to]!.t - line[0]!.t, speed: of("speed"), top: of("top"), change: of("change"), straight: of("straight"), onRails };
  };

  let next = 0;
  spans.forEach((s, i) => {
    travel(next, s.from - 1);
    events.push(stay(i));
    modes.fill("STAY", s.from, s.to + 1);
    next = s.to + 1;
  });
  travel(next, fixes.length - 1);
  return { events, modes };
}

/** Seconds on the move by true mode and answer. Points that either side calls a stay are left out: they are judged on their own. */
export function compareModes(truth: readonly PointMode[], found: Day["modes"], times: readonly number[]): Record<string, Record<FoundMode, number>> {
  const table: Record<string, Record<FoundMode, number>> = {};
  truth.forEach((mode, i) => {
    const answer = found[i]!;
    if (i === 0 || mode === "STAY" || answer === "STAY") return;
    table[mode] ??= { WALK: 0, BIKE: 0, RAIL_TRANSIT: 0, CAR: 0 };
    table[mode][answer] += times[i]! - times[i - 1]!;
  });
  return table;
}
