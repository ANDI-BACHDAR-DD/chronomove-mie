import type { PointMode } from "../dataset/modes";
import type { LngLat } from "../geo/coords";

/** Where a number comes from. The three kinds of data of this site, and the map below them. */
export type SourceKind = "GPS" | "CDR" | "MPD" | "MAP";

/**
 * What the card says about one point or line that was clicked. Every map, plan and cube makes these and nothing else, so they all
 * answer the same questions: what is it, when, how far, and from which data.
 */
export type Detail = {
  /** The place the card points to. A cube uses `moment` instead, because height is time there. */
  at: LngLat;
  title: string; about?: string;
  /** The largest line: a time, or a count. */
  head: string; /** Small, beside the head: the day. */ note?: string; text?: string;
  mark?: { mode: PointMode } | { color: string };
  facts: readonly (readonly [name: string, value: string])[];
  source: { kind: SourceKind; text: string };
  moment?: { label: string; t: number };
  /** The stretch to light up on the map. */
  line?: readonly LngLat[];
  href?: string;
  before?: () => Detail; after?: () => Detail; step?: string;
  /** Other things in the same place: a way that is taken twice, or another person. */
  also?: readonly { text: string; open: () => Detail }[]; alsoName?: string;
};

/** Looks for something within some metres of a place on the ground. */
export type Pick = (at: LngLat, within: number) => Detail | null;

export const position = (at: LngLat) => `${at[1].toFixed(5)}, ${at[0].toFixed(5)}`;
