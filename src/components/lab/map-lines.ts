import type { Feature, FeatureCollection, Position } from "geojson";
import type { LngLat } from "@/lib/geo/coords";
import type { Track } from "@/lib/lab/benchmark";
import type { Method } from "@/lib/lab/reconstruct";
import type { LabView } from "@/lib/lab/view";

const at = (p: LngLat): Position => [p[0], p[1]];
const collection = (features: Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
const line = (coordinates: Position[], properties: Record<string, unknown> = {}): Feature => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });

export const truthLine = (track: Track) => collection([line(track.map((p) => at(p.at)))]);
export const seenPoints = (track: Track, view: LabView) => collection(track.flatMap((p, i): Feature[] => (view.visible[i] ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at(p.at) } }] : [])));
/** The way really taken in every gap, from the last point seen to the next one, so that a gap can be clicked. */
export const gapLines = (track: Track, view: LabView) => collection(view.gaps.flatMap((g, i) => (g.moving ? [line(track.slice(g.from - 1, g.to + 2).map((p) => at(p.at)), { gap: i })] : [])));

/** What a method drew in every gap, joined to the visible points on both sides. */
export function methodLines(track: Track, view: LabView, method: Method): FeatureCollection {
  let next = 0;
  return collection(view.gaps.flatMap((g, i) => {
    const guesses = view.guesses[method].slice(next, (next += g.to - g.from + 1));
    if (!g.moving) return [];
    const points = [track[g.from - 1]?.at, ...guesses, track[g.to + 1]?.at].filter((p) => p != null);
    return points.length > 1 ? [line(points.map(at), { gap: i })] : [];
  }));
}

export type Box = [west: number, south: number, east: number, north: number];
export const boxOf = (points: readonly LngLat[]): Box => points.reduce<Box>(([w, s, e, n], [x, y]) => [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [180, 90, -180, -90]);
export function boxOfGap(track: Track, view: LabView, gap: number, methods: readonly Method[]): Box {
  const { from, to } = view.gaps[gap]!;
  const skipped = view.gaps.slice(0, gap).reduce((sum, g) => sum + g.to - g.from + 1, 0);
  const guesses = methods.flatMap((m) => view.guesses[m].slice(skipped, skipped + to - from + 1)).filter((p) => p !== null);
  return boxOf([...track.slice(Math.max(0, from - 1), to + 2).map((p) => p.at), ...guesses]);
}
