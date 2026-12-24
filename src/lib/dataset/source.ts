import elevation from "../../../data/elevation.source.json";
import places from "../../../data/places.source.json";
import routes from "../../../data/routes.source.json";
import { decodePolyline, haversine, type LngLat } from "../geo/coords";
import { Network } from "../lab/network";
import type { Heights } from "../lab/reconstruct";
import type { City, PlaceCategory } from "./modes";

export type Route = { id: string; city: City; profile: string; line: LngLat[]; source: string };
export type Place = { key: string; name: string; category: PlaceCategory; at: LngLat; osm: string; zone: string | null; polygon: LngLat[] | null; salience: number };

const ROUTES: Route[] = routes.routes.map((r) => ({ id: r.id, city: r.city as City, profile: r.profile, source: r.source, line: decodePolyline(r.polyline, r.precision) }));
export const routesOf = (city: City) => ROUTES.filter((r) => r.city === city);

/**
 * How well known a place is, 0 to 1, from Nominatim's importance. Its values span several orders of magnitude, so the scale is
 * logarithmic: 0.0001 (nobody links to it) becomes 0, 1 (a capital) becomes 1. Homes have none.
 */
const salience = (importance: number | undefined) => (importance ? Number(Math.max(0, 1 + Math.log10(importance) / 4).toFixed(2)) : 0);

type RawPlace = { key: string; name: string; category: string; at: number[]; osm: string; zone?: string; polygon?: number[][]; importance?: number };
export const placesOf = (city: City): Place[] =>
  (places[city] as RawPlace[]).map((p) => ({
    key: p.key, name: p.name, category: p.category as PlaceCategory, at: p.at as unknown as LngLat, osm: p.osm, zone: p.zone ?? null,
    polygon: (p.polygon as unknown as LngLat[] | undefined) ?? null, salience: salience(p.importance),
  }));

/** Height at a place, weighted by distance over the four closest samples. Null further than 1.5 km from all of them. */
export function heightsOf(city: City): Heights {
  const samples = (elevation[city] as number[][]).map(([lng, lat, metres]) => ({ at: [lng, lat] as unknown as LngLat, metres: metres! }));
  const known = new Map<string, number | null>();
  return (p) => {
    const key = `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
    const cached = known.get(key);
    if (cached !== undefined) return cached;
    const near = samples.map((s) => ({ d: haversine(p, s.at), metres: s.metres })).sort((a, b) => a.d - b.d).slice(0, 4);
    let height: number | null = null;
    if (near[0]!.d < 1) height = near[0]!.metres;
    else if (near[0]!.d < 1500) {
      const weights = near.map((s) => 1 / s.d ** 2);
      height = near.reduce((sum, s, i) => sum + s.metres * weights[i]!, 0) / weights.reduce((a, b) => a + b, 0);
    }
    known.set(key, height);
    return height;
  };
}

export const networkOf = (city: City) => new Network(routesOf(city).map((r) => r.line));
