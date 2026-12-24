import { chainage, lerp, pointAlong, toPlane, type LngLat } from "../geo/coords";
import type { Network, Path, Snap } from "./network";
import { median } from "./stats";

export const METHODS = ["LINEAR", "NEAREST", "ACGI", "MAP_MATCH", "ACGI2"] as const;
export type Method = (typeof METHODS)[number];

/** Where someone was, and when (seconds). */
export type Fix = { t: number; at: LngLat };
/** Height in metres at a place, if known. */
export type Heights = (p: LngLat) => number | null;

/** A place on the network has to be this close to a fix, or the fix is taken to be off the network. */
const SNAP_M = 60;

/**
 * Settings of ACGI-2. They were chosen on 91 people of the Geolife data, written down, and then tried once on 91 others
 * (`research/acgi2`). Do not change them because of a result on the simulated trajectories.
 */
export const ACGI2 = {
  /** A speed next to the gap is measured over at least this many seconds, */
  spanS: 10,
  /** and from fixes at most this old, or four times the length of the gap if that is less (but a minute is always allowed). */
  windowS: 600,
  /** Faster than this is a glitch. */
  fastMs: 60,
  /** Slower than this is standing. */
  stillMs: 0.5,
  /** Heading and speed next to a gap are forgotten with this time constant. */
  memoryS: 120,
  /** Below this distance between the two ends, the streets are not asked. */
  streetsM: 100,
  /** A way that is this much longer than the straight line, plus 100 m, is not believed. */
  detour: 2.5,
} as const;

/** Tobler's hiking function: walking speed in m/s on a slope (rise over run). */
export const tobler = (slope: number) => (6 * Math.exp(-3.5 * Math.abs(slope + 0.05))) / 3.6;

/** The threshold of ACGI: the median of the gaps between the fixes that are left. */
export const threshold = (seen: readonly Fix[]) => (seen.length < 2 ? 0 : median(seen.slice(1).map((f, i) => f.t - seen[i]!.t)));

/**
 * Positions at the hidden times, from the visible fixes alone. Null where a method has no answer: that lowers its coverage.
 * `seen` is in order of time, and every hidden time lies between two of its fixes.
 */
export function reconstruct(method: Method, seen: readonly Fix[], hidden: readonly number[], network: Network): (LngLat | null)[] {
  const out: (LngLat | null)[] = [];
  const tau = method === "ACGI" ? threshold(seen) : 0;
  let gap = 0;
  let fill: ((t: number) => LngLat | null) | undefined;
  for (const t of hidden) {
    while (gap < seen.length - 2 && seen[gap + 1]!.t < t) {
      gap++;
      fill = undefined;
    }
    fill ??= filler(method, seen, gap, tau, network);
    out.push(fill(t));
  }
  return out;
}

/** What a method does with the gap after fix `i`, as a function of time. */
function filler(method: Method, seen: readonly Fix[], i: number, tau: number, network: Network): (t: number) => LngLat | null {
  const [a, b] = [seen[i]!, seen[i + 1]!];
  const share = (t: number) => (b.t === a.t ? 0 : (t - a.t) / (b.t - a.t));
  const linear = (t: number) => lerp(a.at, b.at, share(t));
  const nearest = (t: number) => (t - a.t <= b.t - t ? a.at : b.at);
  switch (method) {
    case "LINEAR":
      return linear;
    case "NEAREST":
      return nearest;
    case "ACGI":
      return b.t - a.t <= tau ? linear : nearest;
    case "MAP_MATCH": {
      const path = between(network, a.at, b.at);
      if (!path) return () => null;
      const along = chainage(path.line);
      return (t) => pointAlong(path.line, along, share(t) * along.at(-1)!);
    }
    case "ACGI2":
      return journeys(seen, i, network);
  }
}

function between(network: Network, a: LngLat, b: LngLat, limit?: number): Path | null {
  const [from, to]: (Snap | null)[] = [network.snap(a, SNAP_M), network.snap(b, SNAP_M)];
  return from && to ? network.path(from, to, limit) : null;
}

type XY = [x: number, y: number];

/**
 * ACGI-2 thinks of up to four journeys that fit what was seen: on the straight line and on the streets, each at an even
 * speed and at the speeds seen on both sides of the gap. The answer is their geometric median, the place with the least
 * mean distance to all of them. If each journey is equally likely, no other place has a smaller expected error in metres.
 */
function journeys(seen: readonly Fix[], i: number, network: Network): (t: number) => LngLat {
  const [a, b] = [seen[i]!, seen[i + 1]!];
  const seconds = b.t - a.t;
  if (seconds <= 0) return () => a.at;
  const plane = toPlane(a.at);
  const [kx, ky] = [plane([a.at[0] + 1, a.at[1]])[0], plane([a.at[0], a.at[1] + 1])[1]];
  const end = plane(b.at);
  const straight = Math.hypot(...end);
  const before = speedBeside(seen, i, -1, seconds, plane);
  const after = speedBeside(seen, i + 1, 1, seconds, plane);
  const [v1, v2] = [before && Math.hypot(...before), after && Math.hypot(...after)];

  // Speed and heading that the way at hand does not explain. They fade, and are gone at the other end.
  const fade = (s: number) => ACGI2.memoryS * (1 - Math.exp(-s / ACGI2.memoryS)) * (1 - s / seconds) ** 2;
  const bend = ([x, y]: XY, s: number, pace: Pace, leave: XY, arrive: XY): XY => {
    if (before) [x, y] = [x + fade(s) * (before[0] - pace.start * leave[0]), y + fade(s) * (before[1] - pace.start * leave[1])];
    if (after) [x, y] = [x - fade(seconds - s) * (after[0] - pace.end * arrive[0]), y - fade(seconds - s) * (after[1] - pace.end * arrive[1])];
    return [x, y];
  };

  const ahead: XY = straight > 0 ? [end[0] / straight, end[1] / straight] : [0, 0];
  const linePace = paceOf(seconds, straight, v1, v2);
  const makers: ((s: number) => XY)[] = [
    (s) => [(s / seconds) * end[0], (s / seconds) * end[1]],
    (s) => bend([linePace.at(s) * end[0], linePace.at(s) * end[1]], s, linePace, ahead, ahead),
  ];
  const path = straight >= ACGI2.streetsM ? between(network, a.at, b.at, straight * ACGI2.detour + 100) : null;
  if (path) {
    // From the fix to the street and back to the next fix.
    const line = [a.at, ...path.line, b.at];
    const along = chainage(line);
    const metres = along.at(-1)!;
    const pace = paceOf(seconds, metres, v1, v2);
    const on = (m: number) => plane(pointAlong(line, along, m));
    const heading = (from: XY, to: XY): XY => {
      const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
      return d > 0 ? [(to[0] - from[0]) / d, (to[1] - from[1]) / d] : ahead;
    };
    const [leave, arrive] = [heading([0, 0], on(Math.min(30, metres))), heading(on(Math.max(0, metres - 30)), end)];
    makers.push((s) => on((s / seconds) * metres), (s) => bend(on(pace.at(s) * metres), s, pace, leave, arrive));
  }
  return (t) => {
    const [x, y] = geometricMedian(makers.map((at) => at(t - a.t)));
    return [a.at[0] + x / kx, a.at[1] + y / ky];
  };
}

/** Velocity (m/s, east and north) next to a gap, from the fixes on one side of it. Null when they are too old or not believable. */
function speedBeside(seen: readonly Fix[], from: number, step: 1 | -1, seconds: number, plane: (p: LngLat) => XY): XY | null {
  const oldest = Math.min(ACGI2.windowS, Math.max(60, 4 * seconds));
  const [here, start] = [plane(seen[from]!.at), seen[from]!.t];
  for (let j = from + step; j >= 0 && j < seen.length; j += step) {
    const dt = seen[j]!.t - start;
    if (Math.abs(dt) > oldest) return null;
    if (Math.abs(dt) < ACGI2.spanS) continue;
    const there = plane(seen[j]!.at);
    const v: XY = [(there[0] - here[0]) / dt, (there[1] - here[1]) / dt];
    return Math.hypot(...v) > ACGI2.fastMs ? null : v;
  }
  return null;
}

/** Share of the way done after s seconds, and the speeds along it at both ends. */
type Pace = { at: (s: number) => number; start: number; end: number };

/**
 * When the spare time was spent. Someone who drives before the gap and stands after it arrived early and waited. The other
 * way round, they left late. When both sides move, one faster than the mean and one slower, the speed changes once.
 */
function paceOf(seconds: number, metres: number, v1: number | null, v2: number | null): Pace {
  const mean = metres / seconds;
  const even = { at: (s: number) => s / seconds, start: mean, end: mean };
  if (metres <= 0 || v1 === null || v2 === null) return even;
  const [moved, moves] = [v1 >= ACGI2.stillMs, v2 >= ACGI2.stillMs];
  if (moved && !moves && v1 > mean) return { at: (s) => Math.min(1, (s * v1) / metres), start: v1, end: 0 };
  if (!moved && moves && v2 > mean) return { at: (s) => Math.max(0, 1 - ((seconds - s) * v2) / metres), start: 0, end: v2 };
  if (moved && moves && (v1 - mean) * (v2 - mean) < 0) {
    const change = (metres - v2 * seconds) / (v1 - v2);
    return { at: (s) => (s < change ? (s * v1) / metres : 1 - ((seconds - s) * v2) / metres), start: v1, end: v2 };
  }
  return even;
}

/** The place with the least sum of distances to all of them (Weiszfeld's iteration, 30 steps from the mean). */
export function geometricMedian(places: readonly XY[]): XY {
  let [x, y] = [0, 1].map((k) => places.reduce((sum, p) => sum + p[k]!, 0) / places.length) as XY;
  for (let step = 0; step < 30; step++) {
    let [sx, sy, sum] = [0, 0, 0];
    for (const [px, py] of places) {
      const weight = 1 / Math.max(1, Math.hypot(px - x, py - y));
      [sx, sy, sum] = [sx + weight * px, sy + weight * py, sum + weight];
    }
    [x, y] = [sx / sum, sy / sum];
  }
  return [x, y];
}
