import { clock, secondsOfDay } from "../charts/cube";
import { CATEGORY_NAME, MODE_NAME, type PlaceCategory, type PointMode } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import { duration, kilometres } from "../format";
import { closestOnSegment, floorIndex, haversine, type LngLat } from "../geo/coords";
import { formatCount } from "../utils";
import { position, type Detail, type Pick } from "./detail";

/** A point as the pages get it: seconds since midnight of the first day, place, height, metres since the start, and its number in the track. */
export type TracePoint = [t: number, lng: number, lat: number, ele: number, metres: number, index: number];
/** One stay, or one stretch with the same way of travelling. It lasts until the next one begins. */
export type TraceLeg = { mode: PointMode; from: number; to: number; metres: number; points: number; place: string | null };
/** A track with all that its card has to say, small enough to send to the browser. */
export type Trace = { id: string | null; label: string; title: string; simulated: boolean; /** The ways of travelling were worked out from positions, and nobody said what they were. */ found?: boolean; day: string; /** Seconds between two points on the move. */ every: number; count: number; metres: number; points: TracePoint[]; legs: TraceLeg[] };

type Source = {
  id?: string | null; label: string; title: string; simulated: boolean; day: string; utcOffset: string; points: readonly Point[];
  /** The way of travelling at each point, where it is not the one in the data. */ modes?: readonly PointMode[];
  found?: boolean;
  /** The length that PostGIS measured. Without it, that of a sphere. */ length?: number;
  /** What is known about the stay that these points make. */ placeOf?: (from: number, to: number) => string | null;
};

export function traceOf({ id = null, label, title, simulated, day, utcOffset, points, modes = points.map((p) => p.mode), length, placeOf, found = false }: Source, every = 3): Trace {
  const start = secondsOfDay(points[0]!.timestamp, utcOffset) - Date.parse(points[0]!.timestamp) / 1000;
  const t = points.map((p) => Math.round(start + Date.parse(p.timestamp) / 1000));
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1]! + haversine([points[i - 1]!.lng, points[i - 1]!.lat], [points[i]!.lng, points[i]!.lat]));
  const scale = length && along.at(-1)! > 0 ? length / along.at(-1)! : 1;
  const far = (i: number) => Math.round(along[i]! * scale);

  const legs: TraceLeg[] = [];
  for (let from = 0; from < points.length;) {
    let last = from;
    while (last + 1 < points.length && modes[last + 1] === modes[from]) last++;
    const next = Math.min(points.length - 1, last + 1);
    legs.push({ mode: modes[from]!, from: t[from]!, to: t[next]!, metres: far(next) - far(from), points: last - from + 1, place: modes[from] === "STAY" ? (placeOf?.(from, last) ?? null) : null });
    from = last + 1;
  }
  const steps = t.slice(1).flatMap((s, i) => (modes[i] !== "STAY" ? [s - t[i]!] : [])).sort((a, b) => a - b);
  return {
    id, label, title, simulated, ...(found && { found }), day, count: points.length, metres: far(points.length - 1), legs,
    every: steps.length ? steps[steps.length >> 1]! : t.length > 1 ? t[1]! - t[0]! : 0,
    points: points.flatMap((p, i) => {
      const turn = i === 0 || i === points.length - 1 || modes[i] !== modes[i - 1] || modes[i] !== modes[i + 1];
      if (!turn && (modes[i] === "STAY" || i % every !== 0)) return [];
      return [[t[i]!, Number(p.lng.toFixed(5)), Number(p.lat.toFixed(5)), Math.round(p.ele), far(i), i] as TracePoint];
    }),
  };
}

const placeOfPoint = (p: TracePoint): LngLat => [p[1], p[2]];
export const legAt = (trace: Trace, t: number) => Math.max(0, trace.legs.findLastIndex((l) => l.from <= t));
/** The points of a leg, up to the first one of the next, so that there is no hole between two. */
export const legLine = (trace: Trace, leg: TraceLeg): LngLat[] => trace.points.filter((p) => p[0] >= leg.from && p[0] <= leg.to).map(placeOfPoint);

/** The point that is closest in time. A card only shows what is in the data, so it never stands between two points. */
function nearestPoint(trace: Trace, t: number): number {
  const i = floorIndex(trace.points.map((p) => p[0]), t);
  const after = trace.points[i + 1];
  return after && after[0] - t < t - trace.points[i]![0] ? i + 1 : i;
}

/** km/h around a point, never across the end of its leg. */
function speedAt(trace: Trace, i: number, leg: TraceLeg): number | null {
  const near = [i - 1, i, i + 1].map((k) => trace.points[k]).filter((p): p is TracePoint => p !== undefined && p[0] >= leg.from && p[0] <= leg.to);
  const [a, b] = [near[0], near.at(-1)];
  return a && b && b[0] > a[0] ? (3.6 * (b[4] - a[4])) / (b[0] - a[0]) : null;
}

/** Positions alone do not tell a car from a motorcycle. */
export const nameOf = (trace: Trace, mode: PointMode) => (trace.found && (mode === "CAR" || mode === "MOTORCYCLE") ? "Car or motorcycle" : MODE_NAME[mode]);
const kmh = (speed: number) => `${speed < 10 ? speed.toFixed(1) : Math.round(speed)} km/h`;
/** With seconds: two points of a track are often only ten apart. */
export const exactClock = (t: number) => clock(t).replace(/^\d\d:\d\d/, (hm) => `${hm}:${String(Math.floor(t % 60)).padStart(2, "0")}`);
const sourceOf = (trace: Trace): Detail["source"] => ({
  kind: "GPS",
  text: (trace.simulated ? `Simulated on real streets, no real person. A point every ${trace.every} s.` : `Track from your file. A point every ${trace.every} s.`) + (trace.found ? " The way of travelling was worked out." : ""),
});

/** What every card of a track says, whether it is about a point or about a whole part. */
const common = (trace: Trace, index: number, point: TracePoint) => {
  const leg = trace.legs[index]!;
  return {
    at: placeOfPoint(point), title: trace.label, about: trace.title, note: trace.day, mark: { mode: leg.mode }, moment: { label: trace.label, t: point[0] },
    source: sourceOf(trace), line: legLine(trace, leg), step: `Part ${index + 1} of ${trace.legs.length}`,
    ...(index > 0 && { before: () => legDetail(trace, index - 1) }), ...(index < trace.legs.length - 1 && { after: () => legDetail(trace, index + 1) }),
    ...(trace.id && { href: `/dashboard/trajectories/${trace.id}` }),
  };
};

/** The card of a whole part of a day: a stay, or a stretch in one way of travelling. */
export function legDetail(trace: Trace, index: number): Detail {
  const leg = trace.legs[index]!;
  const point = trace.points[nearestPoint(trace, leg.from)]!;
  const seconds = leg.to - leg.from;
  const stays = leg.mode === "STAY";
  return {
    ...common(trace, index, point), head: `${clock(leg.from)} to ${clock(leg.to)}`, text: stays ? (leg.place ?? "Stays in one place") : nameOf(trace, leg.mode),
    facts: [
      ...(stays ? [["Stayed for", duration(seconds)] as const] : [["Distance", kilometres(leg.metres)] as const, ["Time", duration(seconds)] as const, ...(seconds > 0 ? [["On average", kmh((3.6 * leg.metres) / seconds)] as const] : [])]),
      ["Since the start", `${kilometres(point[4])} of ${kilometres(trace.metres)}`], ["Data", `${formatCount(leg.points)} of ${formatCount(trace.count)} points`], ["Position", position(placeOfPoint(point))],
    ],
  };
}

/** The card of one moment of a track. `t` in seconds since midnight of its first day. */
export function momentOf(trace: Trace, t: number, also?: Detail["also"]): Detail {
  const i = nearestPoint(trace, t);
  const point = trace.points[i]!;
  // The first point of a part is the last one of the part before. It belongs to the one that begins.
  const index = legAt(trace, point[0]);
  const leg = trace.legs[index]!;
  const more = also?.length ? { also } : {};
  if (leg.mode === "STAY") return { ...legDetail(trace, index), ...more };
  const speed = speedAt(trace, i, leg);
  return {
    ...common(trace, index, point), ...more, head: exactClock(point[0]), text: `${nameOf(trace, leg.mode)}, from ${clock(leg.from)} to ${clock(leg.to)}`,
    facts: [
      ["This stretch", `${kilometres(leg.metres)} in ${duration(leg.to - leg.from)}`], ...(speed === null ? [] : [["Speed here", kmh(speed)] as const]),
      ["Since the start", `${kilometres(point[4])} of ${kilometres(trace.metres)}`], ["Height", `${point[3]} m`],
      ["Data", `Point ${formatCount(point[5] + 1)} of ${formatCount(trace.count)}`], ["Position", position(placeOfPoint(point))],
    ],
  };
}

export type Pass = { trace: Trace; t: number; distance: number };
/** Every time that somebody came within some metres of a place. The way there and the way back are two. */
export function passesAt(traces: readonly Trace[], at: LngLat, within: number): Pass[] {
  return traces.flatMap((trace) => {
    const found: (Pass & { leg: number; last: number })[] = [];
    for (let i = 1; i < trace.points.length; i++) {
      const [a, b] = [trace.points[i - 1]!, trace.points[i]!];
      const { f, distance } = closestOnSegment(at, placeOfPoint(a), placeOfPoint(b));
      if (distance > within) continue;
      const leg = legAt(trace, a[0]);
      const stays = trace.legs[leg]!.mode === "STAY";
      const t = stays ? trace.legs[leg]!.from : a[0] + f * (b[0] - a[0]);
      const open = found.at(-1);
      if (open && open.leg === leg && open.last === i - 1) {
        open.last = i;
        if (distance < open.distance) Object.assign(open, { t, distance });
      } else found.push({ trace, t, distance, leg, last: i });
    }
    return found.map(({ trace, t, distance }) => ({ trace, t, distance }));
  }).sort((a, b) => a.distance - b.distance || a.t - b.t);
}

export type TracePlace = { name: string; category: PlaceCategory; at: LngLat; salience: number; osm?: string | null };
const MOST_ALSO = 4;
/** Two passes of one person within a few minutes are one: the end of a part and the start of the next. */
const ONE_PASS = 300;
const distinct = (passes: readonly Pass[]) => passes.reduce<Pass[]>((kept, p) => (kept.some((k) => k.trace === p.trace && Math.abs(k.t - p.t) < ONE_PASS) ? kept : [...kept, p]), []);
const alsoFrom = (passes: readonly Pass[]): NonNullable<Detail["also"]> => passes.slice(0, MOST_ALSO).map((p) => ({ text: `${p.trace.label} at ${clock(p.t)}`, open: () => momentOf(p.trace, p.t) }));

/** A place on the map, and who stayed there. */
export function placeDetail(place: TracePlace, traces: readonly Trace[]): Detail {
  const guests = traces.flatMap((trace) => trace.legs.flatMap((leg) => (leg.place === place.name ? [{ trace, leg }] : [])));
  return {
    at: place.at, title: CATEGORY_NAME[place.category], head: place.name, mark: { color: "var(--color-ink)" },
    facts: [["How well known", `${place.salience.toFixed(2)} of 1`], ...(traces.length ? [["Stays here", guests.length ? String(guests.length) : "None of these travellers"] as const] : []), ["Position", position(place.at)]],
    source: { kind: "MAP", text: "OpenStreetMap. How well known: Nominatim." },
    ...(place.osm && { href: `https://www.openstreetmap.org/${place.osm}` }),
    ...(guests.length && { alsoName: "Who stayed", also: guests.slice(0, MOST_ALSO).map(({ trace, leg }) => ({ text: `${trace.label}, ${clock(leg.from)} to ${clock(leg.to)}`, open: () => momentOf(trace, leg.from) })) }),
  };
}

/** What lies under a click: a place when it was hit, else the closest line, with everyone else who passed here. */
export function pickTrace(traces: readonly Trace[], places: readonly TracePlace[] = []): Pick {
  return (at, within) => {
    const place = places.map((p) => ({ p, d: haversine(p.at, at) })).filter(({ d }) => d <= within * 0.8).sort((a, b) => a.d - b.d)[0];
    if (place) return placeDetail(place.p, traces);
    const [first, ...rest] = distinct(passesAt(traces, at, within));
    return first ? momentOf(first.trace, first.t, alsoFrom(rest)) : null;
  };
}

/** The moment of a path in a drawing that lies closest to a click. Points and click in the same units. */
export function closestMoment(paths: readonly { label: string; points: readonly (readonly [x: number, y: number, t: number])[] }[], [x, y]: readonly [number, number], within: number): { label: string; t: number } | null {
  let best: { label: string; t: number; d: number } | null = null;
  for (const { label, points } of paths) for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = dx * dx + dy * dy;
    const f = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length));
    const d = Math.hypot(a[0] + f * dx - x, a[1] + f * dy - y);
    if (d <= within && (!best || d < best.d)) best = { label, t: a[2] + f * (b[2] - a[2]), d };
  }
  return best && { label: best.label, t: best.t };
}
