import { chainage, haversine, toPlane, type LngLat } from "../geo/coords";

/** A flat drawing of a corridor: metres to pixels, north up. */
export type Frame = { width: number; height: number; at: (p: LngLat) => [number, number]; metresPerPixel: number };

export function frame(points: readonly LngLat[], { width, maxHeight, margin = 14 }: { width: number; maxHeight: number; margin?: number }): Frame {
  const [lngs, lats] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [west, east, south, north] = [lngs.reduce((a, b) => Math.min(a, b)), lngs.reduce((a, b) => Math.max(a, b)), lats.reduce((a, b) => Math.min(a, b)), lats.reduce((a, b) => Math.max(a, b))];
  const plane = toPlane([west, north]);
  const [w, h] = [plane([east, north])[0], -plane([west, south])[1]];
  const scale = Math.min((width - 2 * margin) / Math.max(w, 1), (maxHeight - 2 * margin) / Math.max(h, 1));
  const height = Math.round(h * scale + 2 * margin);
  const left = (width - w * scale) / 2;
  return { width, height, metresPerPixel: 1 / scale, at: (p) => {
    const [x, y] = plane(p);
    return [left + x * scale, margin - y * scale];
  } };
}

export const pathOf = (f: Frame, line: readonly LngLat[]) => (line.length ? `M${line.map((p) => f.at(p).map((v) => v.toFixed(1)).join(" ")).join("L")}` : "");

/** A round length for the scale bar, about a fifth of the drawing. */
export function scaleBar(f: Frame): { metres: number; pixels: number } {
  const wanted = f.width * 0.2 * f.metresPerPixel;
  const power = 10 ** Math.floor(Math.log10(wanted));
  const metres = [5, 2, 1].map((n) => n * power).find((m) => m <= wanted) ?? power;
  return { metres, pixels: metres / f.metresPerPixel };
}

/** Leaves out points closer than some metres to the last one kept, for lines that are only drawn. */
export function thin(line: readonly LngLat[], metres: number): LngLat[] {
  const out: LngLat[] = [];
  for (const [i, p] of line.entries()) if (i === 0 || i === line.length - 1 || haversine(out.at(-1)!, p) >= metres) out.push(p);
  return out;
}

/** Height over distance, as points of a drawing. */
export function profile(points: readonly { lng: number; lat: number; ele: number }[], width: number, height: number) {
  const along = chainage(points.map((p): LngLat => [p.lng, p.lat]));
  const total = along.at(-1)! || 1;
  const [low, high] = points.reduce(([a, b], p) => [Math.min(a, p.ele), Math.max(b, p.ele)] as [number, number], [Infinity, -Infinity] as [number, number]);
  // At least 100 m of height, or a flat ride through town would look like a mountain stage.
  const span = Math.max(100, high - low);
  const at = (i: number): [number, number] => [(along[i]! / total) * width, height - ((points[i]!.ele - low) / span) * height];
  return { at, low, high, total };
}

/** The parts of lines that pass near some points: within their box, widened by a fifth. */
export function nearby(lines: readonly (readonly LngLat[])[], points: readonly LngLat[]): LngLat[][] {
  const range = (k: 0 | 1) => {
    const [low, high] = points.reduce(([a, b], p) => [Math.min(a, p[k]), Math.max(b, p[k])] as [number, number], [Infinity, -Infinity] as [number, number]);
    const more = Math.max((high - low) * 0.2, 0.001);
    return [low - more, high + more] as const;
  };
  const [[west, east], [south, north]] = [range(0), range(1)];
  const out: LngLat[][] = [];
  for (const line of lines) {
    let run: LngLat[] = [];
    for (const p of line) {
      if (p[0] >= west && p[0] <= east && p[1] >= south && p[1] <= north) run.push(p);
      else if (run.length) { out.push(run); run = []; }
    }
    if (run.length) out.push(run);
  }
  return out.filter((run) => run.length > 1);
}
