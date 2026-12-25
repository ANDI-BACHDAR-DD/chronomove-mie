import { cache } from "react";
import { benchmarkTracks } from "../charts/samples";
import type { City, PointMode } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import { dayIn, offsetOf } from "../format";
import { trueStay } from "../semantics/check";
import { traceOf, type Trace } from "./trace";

type Day = { id?: string | null; label: string; title: string; simulated: boolean; points: readonly Point[]; metres?: number };
type StayOfDay = { from: number; to: number; place: string | null };

/** A day as the pages get it from the database, with the places that PostGIS found for its stays. */
export function traceOfDay(city: City, { id = null, label, title, simulated, points, metres }: Day, { stays, modes, every }: { stays?: readonly StayOfDay[]; /** Ways of travelling that were worked out. */ modes?: readonly PointMode[]; every?: number } = {}): Trace {
  const first = new Date(points[0]!.timestamp);
  const marked = points.map((p) => ({ at: [p.lng, p.lat] as const, mode: p.mode }));
  return traceOf({
    id, label, title, simulated, points, day: dayIn(city, first), utcOffset: offsetOf(city, first),
    ...(modes && { modes, found: true }), ...(metres !== undefined && { length: metres }),
    placeOf: (from, to) => (stays ? (stays.find((s) => s.from <= to && s.to >= from)?.place ?? null) : simulated ? (trueStay({ from, to }, marked, label)?.name ?? null) : null),
  }, every);
}

/** The ten days of the benchmark, straight from the committed dataset, for the drawings that need no database. */
export const benchmarkTraces = cache((every = 6): Trace[] => benchmarkTracks().map((t) => traceOfDay(t.city, { ...t, simulated: true }, { every })));
