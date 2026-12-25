import { shift, toPlane, type LngLat } from "../geo/coords";

/** A bow from one place to another, always bent to the left, so that the way there and the way back lie apart. */
export function arc(from: LngLat, to: LngLat, bend = 0.18, steps = 20): LngLat[] {
  const [x, y] = toPlane(from)(to);
  const [cx, cy] = [x / 2 - y * bend * 2, y / 2 + x * bend * 2];
  return Array.from({ length: steps + 1 }, (_, i) => { const f = i / steps; return shift(from, 2 * f * (1 - f) * cx + f * f * x, 2 * f * (1 - f) * cy + f * f * y); });
}
