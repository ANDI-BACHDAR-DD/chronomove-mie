import type { PlaceCategory } from "../dataset/modes";
import { closestOnSegment, haversine, insidePolygon, type LngLat } from "../geo/coords";

export type KnownPlace = { key: string; name: string; category: PlaceCategory; at: LngLat; zone: string | null; polygon: LngLat[] | null; salience: number };
export type Found = { place: KnownPlace; metres: number; /** On the spot, inside its zone, or only near it. */ how: "AT" | "INSIDE" | "NEAR" };

/** Distances for the rule below, in metres. */
export const AT_M = 60;
export const NEAR_M = 400;

const toZone = (p: LngLat, ring: readonly LngLat[]) => (insidePolygon(p, ring) ? 0 : ring.reduce((least, a, i) => Math.min(least, closestOnSegment(p, a, ring[(i + 1) % ring.length]!).distance), Infinity));

/** Which known place a position belongs to: one within 60 m, else the zone it lies in, else the closest within 400 m. The same rule as `place_at` in the database. */
export function placeAt(places: readonly KnownPlace[], p: LngLat): Found | null {
  const near = places.map((place) => ({ place, point: haversine(p, place.at), zone: place.polygon ? toZone(p, place.polygon) : Infinity })).filter((c) => Math.min(c.point, c.zone) <= NEAR_M);
  const pick = <T>(from: T[], by: (c: T) => number) => from.reduce<T | null>((best, c) => (best === null || by(c) < by(best) ? c : best), null);
  const at = pick(near.filter((c) => c.point <= AT_M), (c) => c.point);
  if (at) return { place: at.place, metres: at.point, how: "AT" };
  const inside = pick(near.filter((c) => c.zone === 0), (c) => c.point);
  if (inside) return { place: inside.place, metres: 0, how: "INSIDE" };
  const close = pick(near, (c) => Math.min(c.point, c.zone));
  return close && { place: close.place, metres: Math.min(close.point, close.zone), how: "NEAR" };
}
