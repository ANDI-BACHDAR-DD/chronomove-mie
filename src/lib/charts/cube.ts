import type { PointMode } from "../dataset/modes";
import type { Point } from "../dataset/simulate";
import { toPlane, type LngLat } from "../geo/coords";

/**
 * A space-time cube, as Hägerstrand drew it: the ground is a map, and height is the time of day. Someone who stays draws a
 * vertical line, someone who travels a sloping one, and the flatter the line, the faster they are.
 */
export type CubePath = { label: string; title: string; /** [metres east, metres north, seconds since midnight of the first day, mode] */ points: [number, number, number, PointMode][] };
export type Cube = { name: string; /** Half the width and depth of the ground, in metres. */ half: [number, number]; streets: [number, number][][]; paths: CubePath[] };

type Track = { label: string; title: string; utcOffset: string; points: readonly Pick<Point, "lat" | "lng" | "timestamp" | "mode">[] };

/** Puts a city's trajectories and streets into metres around the middle of the ground. */
export function buildCube(name: string, tracks: readonly Track[], streets: readonly (readonly LngLat[])[], every = 4): Cube {
  const all: LngLat[] = [...tracks.flatMap((t) => t.points.map((p): LngLat => [p.lng, p.lat])), ...streets.flat()];
  const [lngs, lats] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const range = (values: number[]) => values.reduce(([low, high], v) => [Math.min(low, v), Math.max(high, v)] as [number, number], [Infinity, -Infinity] as [number, number]);
  const [west, east] = range(lngs);
  const [south, north] = range(lats);
  const plane = toPlane([(west + east) / 2, (south + north) / 2]);
  const flat = (p: LngLat): [number, number] => {
    const [x, y] = plane(p);
    return [Math.round(x), Math.round(y)];
  };
  const [halfWidth, halfDepth] = plane([east, north]);
  return {
    name, half: [Math.ceil(halfWidth * 1.06), Math.ceil(halfDepth * 1.06)],
    streets: streets.map((line) => line.filter((_, i) => i % 4 === 0 || i === line.length - 1).map(flat)),
    paths: tracks.map((t) => ({
      label: t.label, title: t.title,
      // Counted on from the first point, so that a day that goes past midnight does not start again at zero.
      // The ends of every stay and of every change of mode have to be there. In between, a part of the points is enough.
      points: t.points.flatMap((p, i) => {
        const turn = i === 0 || i === t.points.length - 1 || p.mode !== t.points[i - 1]!.mode || p.mode !== t.points[i + 1]!.mode;
        if (!turn && (p.mode === "STAY" || i % every !== 0)) return [];
        return [[...flat([p.lng, p.lat]), secondsOfDay(t.points[0]!.timestamp, t.utcOffset) + (Date.parse(p.timestamp) - Date.parse(t.points[0]!.timestamp)) / 1000, p.mode] as [number, number, number, PointMode]];
      }),
    })),
  };
}

export function secondsOfDay(timestamp: string, utcOffset: string): number {
  const [, sign, hours, minutes] = /^([+-])(\d\d):(\d\d)$/.exec(utcOffset)!;
  const offset = (sign === "-" ? -1 : 1) * (Number(hours) * 3600 + Number(minutes) * 60);
  return (((Date.parse(timestamp) / 1000 + offset) % 86400) + 86400) % 86400;
}

/** Past midnight, how many days later: "01:30 +1". */
export const clock = (seconds: number) => {
  const [hours, minutes, days] = [Math.floor(seconds / 3600) % 24, Math.floor((seconds % 3600) / 60), Math.floor(seconds / 86_400)];
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}${days ? ` +${days}` : ""}`;
};

/** Up to six round times between two others, for the axis. */
export function hourMarks(from: number, to: number): number[] {
  const step = [0.25, 0.5, 1, 2, 3, 6, 12, 24].map((h) => h * 3600).find((s) => Math.floor(to / s) - Math.ceil(from / s) < 6) ?? 172_800;
  const first = Math.ceil(from / step) * step;
  return Array.from({ length: Math.floor((to - first) / step) + 1 }, (_, i) => first + i * step);
}

export type View = { turn: number; from: number; to: number; size: [width: number, height: number] };

/** The view from above and the side: 27° over the horizon, as in an isometric drawing. */
const TILT = (27 * Math.PI) / 180;

/** From metres and seconds to a place on the drawing. Straight lines stay straight, and equal times lie equally far apart. */
export function projector(cube: Cube, { turn, from, to, size: [width, height] }: View) {
  const radius = Math.hypot(...cube.half);
  const angle = (turn * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const scale = (width * 0.46) / radius;
  const ground = height - radius * Math.sin(TILT) * scale - 10;
  const tall = ground - radius * Math.sin(TILT) * scale - 10;
  return (x: number, y: number, t: number): [number, number] => [
    width / 2 + (x * cos - y * sin) * scale,
    ground - (x * sin + y * cos) * Math.sin(TILT) * scale - ((t - from) / (to - from)) * tall,
  ];
}

/** Where someone is at a time of day, or null when their day has not begun or is over. */
export function whereAt(path: CubePath, t: number): [number, number, PointMode] | null {
  const points = path.points;
  if (t < points[0]![2] || t > points.at(-1)![2]) return null;
  let i = 0;
  while (i < points.length - 2 && points[i + 1]![2] < t) i++;
  const [a, b] = [points[i]!, points[i + 1]!];
  const f = b[2] === a[2] ? 0 : (t - a[2]) / (b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, b[3]];
}

type Run = { mode: PointMode; points: [number, number, number][] };
/** The path between two times, cut into runs of one mode. Each run begins where the one before ended. */
export function runsBetween(path: CubePath, from: number, to: number): Run[] {
  const runs: Run[] = [];
  let before: [number, number, number] | undefined;
  const add = (mode: PointMode, at: [number, number, number]) => {
    const run = runs.at(-1);
    if (run?.mode === mode) run.points.push(at);
    else runs.push({ mode, points: before ? [before, at] : [at] });
    before = at;
  };
  const start = whereAt(path, from);
  if (start) add(start[2], [start[0], start[1], from]);
  for (const [x, y, s, mode] of path.points) {
    if (s > to) break;
    if (s > from || (s === from && !start)) add(mode, [x, y, s]);
  }
  const here = whereAt(path, to);
  if (here) add(here[2], [here[0], here[1], to]);
  return runs.filter((r) => r.points.length > 1);
}
export const runsUntil = (path: CubePath, t: number) => runsBetween(path, -Infinity, t);
