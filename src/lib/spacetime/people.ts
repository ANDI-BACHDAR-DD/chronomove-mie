import { secondsOfDay, type CubePath } from "../charts/cube";
import { toTrack } from "../dataset/build";
import type { City, PointMode } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import { offsetOf } from "../format";
import { chainage, haversine, type LngLat } from "../geo/coords";
import { worldOf } from "../semantics/check";
import { traceOfDay } from "../traces/build";
import type { Trace } from "../traces/trace";
import { inferDay, type FoundMode, type Leg, type Stay } from "../semantics/infer";

export type Spot = { key: string; name: string; at: LngLat };
/** One trip between two stays, as it was found from positions alone. */
export type Trip = { label: string; from: Spot; to: Spot; mode: FoundMode; leaves: number; arrives: number; metres: number };
export type Person = { id: string; label: string; title: string; simulated: boolean; /** In degrees, and seconds of the day. */ path: CubePath; trace: Trace; trips: Trip[] };
type Source = { id: string; label: string; title: string; simulated: boolean; points: readonly Point[] };

/** Someone's day, ready for the cube. Who has no mode of their own, as in an uploaded track, gets the one that was found. */
export function personOf(city: City, { id, label, title, simulated, points }: Source): Person {
  const track = toTrack(points);
  const day = inferDay(track, worldOf(city));
  const starts = secondsOfDay(points[0]!.timestamp, offsetOf(city, new Date(points[0]!.timestamp)));
  const at = (i: number) => starts + track[i]!.t - track[0]!.t;
  const modes: PointMode[] = points.map((p, i) => (simulated ? p.mode : day.modes[i]!));
  return {
    id, label, title, simulated,
    trace: traceOfDay(city, { id, label, title, simulated, points }, simulated ? {} : { modes, stays: placesOfStays(day.events) }),
    trips: tripsOf(label, day.events, track.map((p) => p.at), at),
    path: { label, title, points: points.flatMap((p, i) => {
      const turn = i === 0 || i === points.length - 1 || modes[i] !== modes[i - 1] || modes[i] !== modes[i + 1];
      return turn || (modes[i] !== "STAY" && i % 3 === 0) ? [[p.lng, p.lat, Math.round(at(i)), modes[i]!] as [number, number, number, PointMode]] : [];
    }) },
  };
}

/** What the stays of a day were found to be, for its card. */
export const placesOfStays = (events: readonly (Stay | Leg)[]) => events.flatMap((e) => (e.kind === "STAY" ? [{ from: e.from, to: e.to, place: e.activity === "HOME" ? "Home" : (e.place?.place.name ?? null) }] : []));

function tripsOf(label: string, events: readonly (Stay | Leg)[], line: readonly LngLat[], at: (i: number) => number): Trip[] {
  const spot = (stay: Stay | undefined, i: number): Spot => {
    if (!stay) return { key: `${label}-${i}`, name: `${i === 0 ? "Start" : "End"} of ${label}`, at: line[i]! };
    if (stay.activity === "HOME") return { key: `${label}-home`, name: `Home of ${label}`, at: stay.at };
    return stay.place ? { key: stay.place.place.key, name: stay.place.place.name, at: stay.place.place.at } : { key: `${label}-${stay.from}`, name: "Unknown place", at: stay.at };
  };
  const trips: Trip[] = [];
  for (let i = 0; i < events.length; i++) {
    const legs: Leg[] = [];
    const before = events[i - 1];
    while (events[i]?.kind === "LEG") legs.push(events[i++] as Leg);
    if (legs.length === 0) continue;
    const after = events[i];
    const [first, last] = [legs[0]!, legs.at(-1)!];
    const [a, b] = [Math.max(0, first.from - 1), Math.min(line.length - 1, last.to + 1)];
    const metres = chainage(line.slice(a, b + 1)).at(-1)!;
    if (metres < 200) continue;
    const longest = legs.reduce((x, y) => (y.metres > x.metres ? y : x));
    trips.push({ label, from: spot(before?.kind === "STAY" ? before : undefined, 0), to: spot(after?.kind === "STAY" ? after : undefined, line.length - 1), mode: longest.mode, leaves: at(a), arrives: at(b), metres });
  }
  return trips;
}

export type FlowArc = { from: Spot; to: Spot; mode: FoundMode; trips: Trip[] };
/** Trips between the same two places in the same direction and by the same mode, as one arc. Round trips have no arc. */
export function flowsOf(trips: readonly Trip[]): FlowArc[] {
  const flows = new Map<string, FlowArc>();
  for (const trip of trips) {
    if (haversine(trip.from.at, trip.to.at) < 100) continue;
    const key = [trip.from.key, trip.to.key, trip.mode].join("|");
    const flow = flows.get(key);
    if (flow) flow.trips.push(trip);
    else flows.set(key, { from: trip.from, to: trip.to, mode: trip.mode, trips: [trip] });
  }
  return [...flows.values()].sort((a, b) => b.trips.length - a.trips.length || a.trips[0]!.leaves - b.trips[0]!.leaves);
}
