import { chainage, haversine, lerp, pointAlong, type LngLat } from "../geo/coords";
import type { Network, Path, Snap } from "./network";

export const METHODS = ["LINEAR", "NEAREST", "MAP_MATCH", "ACGI"] as const;
export type Method = (typeof METHODS)[number];

/** Where someone was, and when (seconds). */
export type Fix = { t: number; at: LngLat };
/** Height in metres at a place, if known. */
export type Heights = (p: LngLat) => number | null;

/** A place on the network has to be this close to a fix, or the fix is taken to be off the network. */
const SNAP_M = 60;

/**
 * Thresholds of ACGI. The values were set from what they mean, before the first benchmark ran, and have not been tuned on its
 * results. One thing did change after that run: short gaps are now looked at first. Before, twenty seconds of walking were
 * less than 50 m and passed for a stay. A search for better values has to use other trajectories than the ones it is judged on.
 */
export const ACGI = {
  /** Someone who moved less than this during a gap most likely stayed. The position is held instead of drawn as a slow walk. */
  stayM: 50,
  /** A gap this short leaves no room for a detour. */
  shortS: 60,
  /** A path along the network that is this much longer than the straight line is not believed. */
  detour: 2.5,
  /** Nor is one that would need more than this speed (162 km/h). */
  maxMs: 45,
  /** Below this mean speed the traveller is on foot, and slope decides where the time goes. */
  onFootMs: 2.2,
} as const;

/** Tobler's hiking function: walking speed in m/s on a slope (rise over run). */
export const tobler = (slope: number) => (6 * Math.exp(-3.5 * Math.abs(slope + 0.05))) / 3.6;

/**
 * Positions at the hidden times, from the visible fixes alone. Null where a method has no answer: that lowers its coverage.
 * `seen` is in order of time, and every hidden time lies between two of its fixes.
 */
export function reconstruct(method: Method, seen: readonly Fix[], hidden: readonly number[], network: Network, heights: Heights = () => null): (LngLat | null)[] {
  const out: (LngLat | null)[] = [];
  let gap = 0;
  let fill: ((t: number) => LngLat | null) | undefined;
  for (const t of hidden) {
    while (gap < seen.length - 2 && seen[gap + 1]!.t < t) {
      gap++;
      fill = undefined;
    }
    fill ??= filler(method, seen[gap]!, seen[gap + 1]!, network, heights);
    out.push(fill(t));
  }
  return out;
}

/** What a method does with one gap, as a function of time. */
function filler(method: Method, a: Fix, b: Fix, network: Network, heights: Heights): (t: number) => LngLat | null {
  const share = (t: number) => (b.t === a.t ? 0 : (t - a.t) / (b.t - a.t));
  const linear = (t: number) => lerp(a.at, b.at, share(t));
  const nearest = (t: number) => (t - a.t <= b.t - t ? a.at : b.at);
  switch (method) {
    case "LINEAR":
      return linear;
    case "NEAREST":
      return nearest;
    case "MAP_MATCH": {
      const path = between(network, a.at, b.at);
      if (!path) return () => null;
      const along = chainage(path.line);
      return (t) => pointAlong(path.line, along, share(t) * along.at(-1)!);
    }
    case "ACGI": {
      const metres = haversine(a.at, b.at);
      const seconds = b.t - a.t;
      if (seconds <= ACGI.shortS) return linear;
      if (metres <= ACGI.stayM) return nearest;
      const path = between(network, a.at, b.at, metres * ACGI.detour);
      if (!path || path.metres / seconds > ACGI.maxMs) return linear;
      const along = chainage(path.line);
      const clock = path.metres / seconds < ACGI.onFootMs ? slopeClock(path.line, along, heights) : along;
      return (t) => {
        const at = share(t) * clock.at(-1)!;
        // From the share of the time to the share of the way.
        let i = 0;
        while (i < clock.length - 2 && clock[i + 1]! < at) i++;
        const span = clock[i + 1]! - clock[i]!;
        return pointAlong(path.line, along, along[i]! + (span === 0 ? 0 : (at - clock[i]!) / span) * (along[i + 1]! - along[i]!));
      };
    }
  }
}

function between(network: Network, a: LngLat, b: LngLat, limit?: number): Path | null {
  const [from, to]: (Snap | null)[] = [network.snap(a, SNAP_M), network.snap(b, SNAP_M)];
  return from && to ? network.path(from, to, limit) : null;
}

/** Walking time from the start at every vertex. Without heights, all of it is taken as flat. */
function slopeClock(line: readonly LngLat[], along: readonly number[], heights: Heights): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) {
    const metres = along[i]! - along[i - 1]!;
    const [low, high] = [heights(line[i - 1]!), heights(line[i]!)];
    const slope = metres < 1 || low === null || high === null ? 0 : (high - low) / metres;
    out.push(out[i - 1]! + metres / tobler(Math.max(-0.6, Math.min(0.6, slope))));
  }
  return out;
}
