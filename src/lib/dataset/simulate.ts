import { chainage, closestOnSegment, haversine, lerp, pointAlong, shift, toPlane, type LngLat } from "../geo/coords";
import { normal, seeded } from "../lab/random";
import { tobler, type Heights } from "../lab/reconstruct";
import type { Mode, PointMode } from "./modes";
import { TRAM_14, UTC_OFFSET, type Plan } from "./plan";

export type Point = { seq: number; lat: number; lng: number; ele: number; timestamp: string; speed_ms: number; mode: PointMode };

/** A position every ten seconds on the way, and every minute during a stay. */
export const MOVING_S = 10;
export const STAY_S = 60;

/**
 * How each mode moves. `ms` is the usual speed on the flat, `light` the chance to stop for a traffic light or a crossing
 * every 250 m, `side` how far (standard deviation, metres) someone keeps from the middle of the way.
 * These are plausible settings, not measurements.
 */
const PACE: Record<Exclude<Mode, "RAIL_TRANSIT">, { ms: number; light: number; side: number; slope: (s: number) => number }> = {
  WALK: { ms: 1.35, light: 0.12, side: 2.5, slope: (s) => tobler(s) / tobler(0) },
  TRAIL_RUN: { ms: 2.5, light: 0, side: 3, slope: (s) => tobler(s) / tobler(0) },
  BIKE: { ms: 4.6, light: 0.18, side: 2, slope: (s) => Math.max(0.35, Math.min(1.5, 1 - 7 * s)) },
  CAR: { ms: 11, light: 0.22, side: 2, slope: (s) => Math.max(0.7, 1 - 1.5 * Math.abs(s)) },
  MOTORCYCLE: { ms: 10, light: 0.18, side: 2, slope: (s) => Math.max(0.7, 1 - 1.5 * Math.abs(s)) },
};

export type World = {
  route: (id: string) => LngLat[];
  place: (key: string) => LngLat;
  heights: Heights;
};

type Moment = { t: number; at: LngLat; mode: PointMode };

/** One traveller's day, second by second true, sampled as a phone would. The same plan always gives the same points. */
export function simulate(plan: Plan, world: World): Point[] {
  const random = seeded(`agent:${plan.label}`);
  const clock = (time: string) => Date.parse(`${plan.date}T${time}:00${UTC_OFFSET[plan.city]}`) / 1000;
  const out: Moment[] = [];
  let t = clock(plan.starts);
  let here: LngLat | null = null;
  const add = (moment: Moment) => out.push(moment);

  for (const step of plan.steps) {
    if ("stay" in step) {
      // The stay is where the way ended, or where the first one will begin: a place on the map can be a whole campus.
      const place: LngLat = here ?? firstDoor(plan, world);
      world.place(step.stay);
      const end = "until" in step ? clock(step.until) : t + step.minutes * 60;
      if (end <= t) throw new Error(`${plan.label} reaches ${step.stay} after ${"until" in step ? step.until : "it leaves"}`);
      let [east, north] = [0, 0];
      for (; t < end; t += STAY_S) {
        [east, north] = [east * 0.9 + normal(random) * 0.4, north * 0.9 + normal(random) * 0.4];
        add({ t, at: shift(place, east, north), mode: "STAY" });
      }
      t = end;
      here = place;
      continue;
    }
    const line = step.back ? [...world.route(step.go)].reverse() : world.route(step.go);
    if (here && haversine(here, line[0]!) > 15) t = walkTo(here, line[0]!, t, random, add);
    if (step.mode === "RAIL_TRANSIT") {
      const leaves = clock(step.tram!.leaves);
      if (leaves < t) throw new Error(`${plan.label} misses the tram at ${step.tram!.leaves}`);
      for (; t < leaves; t += MOVING_S) add({ t, at: line[0]!, mode: "STAY" });
      t = ride(line, !!step.back, leaves, random, add);
    } else t = travel(line, step.mode, t, world.heights, random, add);
    here = line.at(-1)!;
  }

  let before: Moment | undefined;
  return out.map((moment, seq) => {
    const speed = before && moment.mode !== "STAY" ? haversine(before.at, moment.at) / (moment.t - before.t) : 0;
    before = moment;
    return {
      seq, lat: round(moment.at[1], 6), lng: round(moment.at[0], 6), ele: Math.round(world.heights(moment.at) ?? 0),
      timestamp: new Date(moment.t * 1000).toISOString(), speed_ms: round(speed, 2), mode: moment.mode,
    };
  });
}

function firstDoor(plan: Plan, world: World): LngLat {
  const step = plan.steps.find((s) => "go" in s);
  if (!step || !("go" in step)) throw new Error(`${plan.label} goes nowhere`);
  return world.route(step.go).at(step.back ? -1 : 0)!;
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** The last metres between the end of one route and the start of the next, such as from the street to a platform. */
function walkTo(from: LngLat, to: LngLat, t: number, random: () => number, add: (m: Moment) => void): number {
  const metres = haversine(from, to);
  const seconds = metres / PACE.WALK.ms;
  for (let s = MOVING_S; s < seconds; s += MOVING_S) add({ t: t + s, at: shift(lerp(from, to, s / seconds), normal(random) * 0.8, normal(random) * 0.8), mode: "WALK" });
  return t + Math.ceil(seconds / MOVING_S) * MOVING_S;
}

/** Along a line at a speed that follows the slope, drifts a little, and stops now and then. */
function travel(line: LngLat[], mode: Exclude<Mode, "RAIL_TRANSIT">, start: number, heights: Heights, random: () => number, add: (m: Moment) => void): number {
  const pace = PACE[mode];
  const along = chainage(line);
  const length = along.at(-1)!;
  // The slope over 120 m, because heights on a 25 m grid are too rough for single steps.
  const slope = (m: number) => {
    const [a, b] = [Math.max(0, m - 60), Math.min(length, m + 60)];
    const [low, high] = [heights(pointAlong(line, along, a)), heights(pointAlong(line, along, b))];
    return low === null || high === null ? 0 : (high - low) / (b - a);
  };
  let [metres, drift, side, wait, nextLight, t] = [0, 0, 0, 0, 250, start];
  while (metres < length) {
    add({ t, at: beside(line, along, metres, side), mode });
    t += MOVING_S;
    drift = drift * 0.92 + normal(random) * 0.045;
    side = side * 0.94 + normal(random) * pace.side * Math.sqrt(1 - 0.94 ** 2);
    if (wait > 0) {
      wait -= MOVING_S;
      continue;
    }
    metres += pace.ms * pace.slope(slope(metres)) * Math.max(0.5, 1 + drift) * MOVING_S;
    if (metres >= nextLight) {
      nextLight += 250;
      if (random() < pace.light) wait = 10 + Math.floor(random() * 4) * 10;
    }
  }
  return t;
}

/** By the timetable: a smooth start and stop between the stops, and a wait at each. */
function ride(line: LngLat[], back: boolean, leaves: number, random: () => number, add: (m: Moment) => void): number {
  const along = chainage(line);
  const last = TRAM_14.at(-1)!.arrives;
  const stops = (back ? [...TRAM_14].reverse().map((s) => ({ at: s.at, arrives: last - s.leaves, leaves: last - s.arrives })) : TRAM_14)
    .map((s) => ({ metres: locate(line, along, s.at), arrives: s.arrives * 60, leaves: Math.max(s.leaves * 60, s.arrives * 60 + 15) }));
  let side = 0;
  for (let s = 0; s < last * 60; s += MOVING_S) {
    let i = 0;
    while (i < stops.length - 2 && stops[i + 1]!.arrives <= s) i++;
    const [from, to] = [stops[i]!, stops[i + 1]!];
    const f = Math.max(0, Math.min(1, (s - from.leaves) / (to.arrives - from.leaves)));
    side = side * 0.95 + normal(random) * 0.2;
    add({ t: leaves + s, at: beside(line, along, from.metres + (to.metres - from.metres) * f * f * (3 - 2 * f), side), mode: "RAIL_TRANSIT" });
  }
  return leaves + last * 60;
}

/** Distance from the start of the place on a line that is closest to a point. */
export function locate(line: readonly LngLat[], along: readonly number[], p: LngLat): number {
  let [best, metres] = [Infinity, 0];
  for (let i = 1; i < line.length; i++) {
    const { f, distance } = closestOnSegment(p, line[i - 1]!, line[i]!);
    if (distance < best) [best, metres] = [distance, along[i - 1]! + f * (along[i]! - along[i - 1]!)];
  }
  return metres;
}

/** A point some metres to the left (or right, if negative) of the way. */
function beside(line: LngLat[], along: number[], metres: number, side: number): LngLat {
  const [here, ahead] = [pointAlong(line, along, metres), pointAlong(line, along, Math.min(along.at(-1)!, metres + 5))];
  const [x, y] = toPlane(here)(ahead);
  const length = Math.hypot(x, y);
  return length < 0.5 ? here : shift(here, (-y / length) * side, (x / length) * side);
}
