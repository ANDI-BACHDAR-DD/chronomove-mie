/** Longitude first, as in GeoJSON and PostGIS. */
export type LngLat = readonly [lng: number, lat: number];

const EARTH_M = 6_371_008.8;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in metres on a sphere. Within 0.5% of the ellipsoid, far less than what is measured with it here. */
export function haversine(a: LngLat, b: LngLat): number {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const lerp = (a: LngLat, b: LngLat, f: number): LngLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/** Moves a point by metres to the east and north. Good for the few metres and kilometres it is used for. */
export const shift = (p: LngLat, east: number, north: number): LngLat => [
  p[0] + east / (111_195 * Math.cos(rad(p[1]))),
  p[1] + north / 111_195,
];

/** Metres east and north of an origin. Turns "closest point on a line" into plane geometry. */
export const toPlane = (origin: LngLat) => {
  const kx = 111_195 * Math.cos(rad(origin[1]));
  return (p: LngLat): [number, number] => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * 111_195];
};

/** The closest point of the segment a–b: how far along (0 to 1), and how far away in metres. */
export function closestOnSegment(p: LngLat, a: LngLat, b: LngLat): { f: number; distance: number } {
  const plane = toPlane(p);
  const [ax, ay] = plane(a);
  const [bx, by] = plane(b);
  const [dx, dy] = [bx - ax, by - ay];
  const length2 = dx * dx + dy * dy;
  const f = length2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
  return { f, distance: Math.hypot(ax + f * dx, ay + f * dy) };
}

/** Distance from the start at every vertex. */
export function chainage(line: readonly LngLat[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1]! + haversine(line[i - 1]!, line[i]!));
  return out;
}

/** Index of the last entry that is not above the value, in an ascending list. */
export function floorIndex(sorted: readonly number[], value: number): number {
  let [low, high] = [0, sorted.length - 1];
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (sorted[middle]! <= value) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The point at a distance from the start of a line. */
export function pointAlong(line: readonly LngLat[], along: readonly number[], metres: number): LngLat {
  const i = Math.min(floorIndex(along, metres), line.length - 2);
  if (i < 0) return line[0]!;
  const span = along[i + 1]! - along[i]!;
  return lerp(line[i]!, line[i + 1]!, span === 0 ? 0 : Math.max(0, Math.min(1, (metres - along[i]!) / span)));
}

/** Google's encoded polyline format. */
export function decodePolyline(text: string, precision: number): LngLat[] {
  const factor = 10 ** precision;
  const out: LngLat[] = [];
  let [i, lat, lng] = [0, 0, 0];
  const next = () => {
    let [result, bits, byte] = [0, 0, 0];
    do {
      byte = text.charCodeAt(i++) - 63;
      result |= (byte & 31) << bits;
      bits += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    lat += next();
    lng += next();
    out.push([lng / factor, lat / factor]);
  }
  return out;
}

export function insidePolygon(p: LngLat, ring: readonly LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
