import { XMLParser } from "fast-xml-parser";
import type { City, Mode } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import { haversine, type LngLat } from "../geo/coords";
import { findStays } from "../semantics/stays";
import { fail, ImportError } from "./error";

export { ImportError };


/** A position with its time in seconds since 1970. */
export type Fix = { t: number; lng: number; lat: number; ele: number };
export type Reading = { name: string; fixes: Fix[]; /** Points of the file that were left out, and why. */ left: { withoutTime: number; sameSecond: number; thinned: number } };

export const LIMITS = {
  fileBytes: 20_000_000,
  /** The measure for the shape compares every point with every other one, so a long track is thinned. */
  points: 2000,
  fewest: 30, shortestM: 300, longestS: 7 * 86_400, furthestM: 60_000,
} as const;

export const CENTRE: Record<City, LngLat> = { ZRH: [8.5203, 47.3612], JOG: [110.4005, -7.7002] };

/** Reads a GPX or GeoJSON file. Runs in the browser, so the file itself is never sent anywhere. */
export function readTrack(text: string, fileName: string): Reading {
  const start = text.replace(/^\uFEFF/, "").trimStart();
  const { name, fixes, withoutTime } = start.startsWith("<") ? fromGpx(start) : start.startsWith("{") ? fromGeoJson(start) : fail("This is neither a GPX nor a GeoJSON file.");
  return readingOf(name || fileName.replace(/\.(gpx|geojson|json|xml)$/i, ""), fixes, withoutTime);
}

/** Puts points in order, one a second at most, and not more than the lab can compare. */
export function readingOf(name: string, fixes: readonly Fix[], withoutTime = 0): Reading {
  if (fixes.length === 0) fail(withoutTime > 0 ? "The points in this file have no time. Without it, nobody can say how far off a position is. Export the track again as a recorded activity, not as a planned route." : "No track was found in this file.");

  const sorted = fixes.map((f) => ({ ...f, t: Math.round(f.t) })).sort((a, b) => a.t - b.t);
  const distinct = sorted.filter((f, i) => i === 0 || f.t > sorted[i - 1]!.t);
  const kept = thin(distinct, LIMITS.points);
  const title = name.replace(/\s+/g, " ").trim().slice(0, 120);
  return { name: title || "My track", fixes: kept, left: { withoutTime, sameSecond: sorted.length - distinct.length, thinned: distinct.length - kept.length } };
}

/** Every so many points, with the first and the last. */
function thin<T>(items: readonly T[], most: number): T[] {
  if (items.length <= most) return [...items];
  return Array.from({ length: most }, (_, i) => items[Math.round((i * (items.length - 1)) / (most - 1))]!);
}

type Found = { name: string; fixes: Fix[]; withoutTime: number };

const list = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };

function collect(found: Found, position: { lng: unknown; lat: unknown; ele: unknown }, time: number | null) {
  const [lng, lat] = [Number(position.lng), Number(position.lat)];
  if (position.lng === undefined || position.lat === undefined || !(Math.abs(lng) <= 180 && Math.abs(lat) <= 90)) fail("A point in this file has no valid latitude and longitude.");
  if (time === null) return void found.withoutTime++;
  const ele = Number(position.ele);
  found.fixes.push({ t: time, lng, lat, ele: Number.isFinite(ele) && Math.abs(ele) < 10_000 ? ele : 0 });
}

function fromGpx(xml: string): Found {
  type Pt = { "@lat"?: string; "@lon"?: string; ele?: string; time?: string };
  type Gpx = { gpx?: { metadata?: { name?: string }; trk?: Trk | Trk[] } };
  type Trk = { name?: string; trkseg?: { trkpt?: Pt | Pt[] } | { trkpt?: Pt | Pt[] }[] };
  let data: Gpx;
  try {
    // Entities stay as they are written: a file could define ones that grow to gigabytes.
    data = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false, parseAttributeValue: false, removeNSPrefix: true, processEntities: false }).parse(xml, true) as Gpx;
  } catch {
    fail("This file is damaged: its XML does not end where it should.");
  }
  if (!("gpx" in data)) fail("This XML file is not a GPX file.");
  const tracks = list(data.gpx?.trk);
  const found: Found = { name: (text(tracks[0]?.name) || text(data.gpx?.metadata?.name)).replace(/&(amp|lt|gt|quot|apos);/g, (e) => ENTITY[e]!), fixes: [], withoutTime: 0 };
  for (const track of tracks) for (const segment of list(track.trkseg)) for (const p of list(segment.trkpt)) collect(found, { lng: p["@lon"], lat: p["@lat"], ele: p.ele }, timeOf(p.time));
  return found;
}

/** An ISO text, or a number of seconds or milliseconds since 1970. */
function timeOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? (value > 1e11 ? value / 1000 : value) : null;
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isNaN(parsed) ? null : parsed / 1000;
}

type Feature = { type?: string; properties?: Record<string, unknown> | null; geometry?: { type?: string; coordinates?: unknown } | null; coordinates?: unknown; features?: Feature[] };

/** Lines with a list of times beside them (as Strava, togeojson and this site write them), or points with a time each. */
function fromGeoJson(json: string): Found {
  let data: Feature;
  try {
    data = JSON.parse(json) as Feature;
  } catch {
    fail("This file is damaged: its JSON does not end where it should.");
  }
  let features = data.type === "FeatureCollection" ? list(data.features) : data.type === "Feature" ? [data] : data.type ? [{ type: "Feature", geometry: data as Feature["geometry"], properties: {} }] : [];
  // A file from the lab holds the recorded line next to the reconstructed ones.
  const recorded = features.filter((f) => f.properties?.role === "recorded");
  if (recorded.length) features = recorded;
  const found: Found = { name: text(features.find((f) => f.properties?.name)?.properties?.name), fixes: [], withoutTime: 0 };
  const add = (position: unknown, time: unknown) => {
    if (!Array.isArray(position)) fail("A point in this file has no valid latitude and longitude.");
    collect(found, { lng: position[0], lat: position[1], ele: position[2] }, timeOf(time));
  };
  for (const { geometry, properties } of features) {
    const nested = properties?.coordinateProperties as { times?: unknown } | undefined;
    const times = properties?.coordTimes ?? properties?.times ?? nested?.times;
    const at = (from: unknown, i: number) => (Array.isArray(from) ? (from as unknown[])[i] : undefined);
    const coordinates = Array.isArray(geometry?.coordinates) ? (geometry.coordinates as unknown[]) : [];
    if (geometry?.type === "Point") add(coordinates, properties?.time ?? properties?.timestamp);
    else if (geometry?.type === "LineString") coordinates.forEach((p, i) => add(p, at(times, i)));
    else if (geometry?.type === "MultiLineString") coordinates.forEach((line, k) => (Array.isArray(line) ? line : []).forEach((p, i) => add(p, at(at(times, k), i))));
  }
  return found;
}

/** The city a track belongs to, or the reason why it cannot be used. */
export function cityFor(fixes: readonly Fix[]): City {
  if (fixes.length < LIMITS.fewest) fail(`This track has ${fixes.length} points with a time. The lab needs at least ${LIMITS.fewest}.`);
  if (fixes.at(-1)!.t - fixes[0]!.t > LIMITS.longestS) fail("This track is longer than seven days. Cut it into shorter ones.");
  const metres = fixes.reduce((sum, f, i) => sum + (i ? haversine([fixes[i - 1]!.lng, fixes[i - 1]!.lat], [f.lng, f.lat]) : 0), 0);
  if (metres < LIMITS.shortestM) fail(`This track is only ${Math.round(metres)} m long. The lab needs at least ${LIMITS.shortestM} m.`);
  const furthest = (city: City) => fixes.reduce((most, f) => Math.max(most, haversine(CENTRE[city], [f.lng, f.lat])), 0);
  const [zurich, yogyakarta] = [furthest("ZRH"), furthest("JOG")];
  const [city, distance] = zurich < yogyakarta ? (["ZRH", zurich] as const) : (["JOG", yogyakarta] as const);
  if (distance > LIMITS.furthestM) fail(`This track is too far away. The site knows the streets of Zurich and Yogyakarta, and the track goes ${Math.round(distance / 1000).toLocaleString("en-US")} km from the closer of the two.`);
  return city;
}

/** The points as they are stored. Which of them are stays, and the speeds, follow from the positions and times. */
export function toPoints(fixes: readonly Fix[], mode: Mode): Point[] {
  const track = fixes.map((f) => ({ t: f.t, at: [f.lng, f.lat] as LngLat }));
  const stays = findStays(track);
  let next = 0;
  return fixes.map((f, seq) => {
    while (next < stays.length && stays[next]!.to < seq) next++;
    const staying = next < stays.length && stays[next]!.from <= seq;
    const speed = seq === 0 ? 0 : haversine(track[seq - 1]!.at, track[seq]!.at) / (f.t - fixes[seq - 1]!.t);
    return { seq, lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)), ele: Math.round(f.ele), timestamp: new Date(f.t * 1000).toISOString(), speed_ms: Number(speed.toFixed(2)), mode: staying ? "STAY" : mode };
  });
}

/**
 * Leaves out every point near the first or the last one. Most tracks start or end at somebody's home, and a line that stops
 * 200 m short of it gives the address away less easily.
 */
export function withoutEnds(fixes: readonly Fix[], metres = 200): Fix[] {
  if (fixes.length === 0) return [];
  const ends = [fixes[0]!, fixes.at(-1)!].map((f): LngLat => [f.lng, f.lat]);
  return fixes.filter((f) => ends.every((end) => haversine(end, [f.lng, f.lat]) > metres));
}
