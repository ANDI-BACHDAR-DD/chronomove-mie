import { haversine, type LngLat } from "../geo/coords";

/**
 * Stays in a track, after Hariharan and Toyama (2004): stretches of at least `seconds` in which no two points are further
 * apart than `metres`. Points have to be in order of time.
 */
export function findStays(points: readonly { t: number; at: LngLat }[], { metres = 150, seconds = 600 } = {}): { from: number; to: number }[] {
  const stays: { from: number; to: number }[] = [];
  /** Whether point j is close to every point from i on. The oldest are looked at first: someone on the move is far from them. */
  const fits = (i: number, j: number) => {
    for (let k = i; k < j; k++) if (haversine(points[k]!.at, points[j]!.at) > metres) return false;
    return true;
  };
  for (let i = 0; i < points.length; ) {
    let j = i;
    while (j + 1 < points.length && fits(i, j + 1)) j++;
    if (points[j]!.t - points[i]!.t >= seconds) {
      stays.push({ from: i, to: j });
      i = j + 1;
    } else i++;
  }
  return stays;
}
