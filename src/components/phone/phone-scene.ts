import type { LngLat } from "@/lib/geo/coords";

/** What the map of phone records shows, whether MapLibre draws it or a flat plan. */
export type PhoneScene = {
  towers: { at: LngLat; /** 0 to 1 */ size: number; records: number; people: number }[]; squares: { ring: LngLat[]; at: LngLat; share: number; people: number }[]; flows: { line: LngLat[]; share: number; metres: number; trips: number; people: number }[];
  way: { t: number; at: LngLat; seen: boolean }[]; home: LngLat | null; work: LngLat | null;
};
export const FLOW = "#1c55c4";
export const SQUARE = "#6223b8";
/** The colours of the hours, the same on the map and in the table of days. */
export const HOUR_COLOR = { HOME: "#131b33", WORK: "#1c55c4", ELSEWHERE: "#cf7d00" } as const;
export const boxOfTowers = (scene: PhoneScene): [number, number, number, number] => {
  const [lngs, lats] = [scene.towers.map((t) => t.at[0]), scene.towers.map((t) => t.at[1])];
  const [w, s, e, n] = [lngs.reduce((a, b) => Math.min(a, b)), lats.reduce((a, b) => Math.min(a, b)), lngs.reduce((a, b) => Math.max(a, b)), lats.reduce((a, b) => Math.max(a, b))];
  // A single tower still needs some ground around it.
  const room = Math.max(0.005, 0.03 * Math.max(e - w, n - s));
  return [w - room, s - room, e + room, n + room];
};
