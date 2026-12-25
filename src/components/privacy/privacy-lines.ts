import type { Feature, FeatureCollection, Position } from "geojson";
import { shift, type LngLat } from "@/lib/geo/coords";
import { boxOf } from "../lab/map-lines";

const at = (p: LngLat): Position => [p[0], p[1]];
export const collection = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const feature = (geometry: Feature["geometry"], properties: Record<string, unknown> = {}): Feature => ({ type: "Feature", properties, geometry });
export const pointsOf = (points: readonly LngLat[]) => collection(points.map((p) => feature({ type: "Point", coordinates: at(p) })));
export const lineOf = (points: readonly LngLat[]) => collection([feature({ type: "LineString", coordinates: points.map(at) })]);
/** From every true position to what was sent instead. */
export const linksOf = (truth: readonly LngLat[], sent: readonly LngLat[]) => collection([feature({ type: "MultiLineString", coordinates: truth.map((p, i) => [at(p), at(sent[i]!)]) })]);
/** Circles on the ground. */
export const circlesOf = (circles: readonly { at: LngLat; metres: number }[]) =>
  collection(circles.map((c) => feature({ type: "Polygon", coordinates: [Array.from({ length: 65 }, (_, i) => at(shift(c.at, c.metres * Math.cos((i / 32) * Math.PI), c.metres * Math.sin((i / 32) * Math.PI))))] })));

/** The way with some room around it, because the noise reaches further. */
export function roomAround(truth: readonly LngLat[]): [number, number, number, number] {
  const [w, s, e, n] = boxOf(truth);
  return [w - 0.006, s - 0.003, e + 0.006, n + 0.003];
}
