import { chainage, closestOnSegment, haversine, toPlane, type LngLat } from "../geo/coords";
import { FOUND_NAME, type Day, type FoundMode, type Leg, type Stay } from "../semantics/infer";
import type { KnownPlace } from "../semantics/places";

export type Side = "left" | "right";
export const HEADINGS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
export type Heading = (typeof HEADINGS)[number];
/** The compass direction from one place to another. */
export function headingOf(a: LngLat, b: LngLat): Heading {
  const [east, north] = toPlane(a)(b);
  return HEADINGS[(Math.round((Math.atan2(east, north) * 4) / Math.PI) + 8) % 8]!;
}
/**
 * Why a landmark is worth naming, after Raubal and Winter (2002). They ask how much a building stands out to the eye (visual), how
 * well known it is (semantic) and whether it stands where one has to decide (structural). The data here has no pictures, so the
 * visual part is only how close the way passes. Each is between 0 and 1.
 */
export type Salience = { semantic: number; structural: number; nearness: number; total: number };
export type Landmark = { key: string; name: string; at: LngLat; metres: number; along: number; side: Side | null; turn: Side | null; salience: Salience };
export type Step =
  | { kind: "START"; place: string | null; mode: FoundMode; heading: Heading }
  /** `metres` is the way since the step before, as everywhere. `next` is how far and how long it goes on in the new mode. */
  | { kind: "CHANGE"; place: string | null; mode: FoundMode; metres: number; next: { metres: number; minutes: number } }
  | { kind: "PASS"; place: string; mode: FoundMode; side: Side | null; turn: Side | null; metres: number }
  | { kind: "END"; place: string | null; mode: FoundMode; metres: number };
/** A way between two stays, as what someone could tell another person about it. */
export type Way = { legs: Leg[]; line: LngLat[]; metres: number; minutes: number; turns: number; landmarks: Landmark[]; steps: Step[] };

const REACH = 150;
const MOST = 5;
const BEND = 50;
/** A landmark counts as standing at a turn when the turn is this close along the way. */
const AT_TURN = 70;

/** Leaves out every bend smaller than some metres (Douglas and Peucker). */
function simplify(line: readonly LngLat[], tolerance: number): number[] {
  const keep = (from: number, to: number): number[] => {
    let [far, at] = [0, -1];
    for (let i = from + 1; i < to; i++) {
      const { distance } = closestOnSegment(line[i]!, line[from]!, line[to]!);
      if (distance > far) [far, at] = [distance, i];
    }
    return far <= tolerance ? [from] : [...keep(from, at), ...keep(at, to)];
  };
  return line.length < 2 ? line.map((_, i) => i) : [...keep(0, line.length - 1), line.length - 1];
}

/** Where the way bends by more than 50°, and to which side. Positions scatter by some metres, so small bends mean nothing. */
export function findTurns(line: readonly LngLat[], along: readonly number[]): { along: number; side: Side }[] {
  const corners = simplify(line, 20);
  const turns: { along: number; side: Side }[] = [];
  for (let k = 1; k < corners.length - 1; k++) {
    const plane = toPlane(line[corners[k]!]!);
    const [a, b] = [plane(line[corners[k - 1]!]!), plane(line[corners[k + 1]!]!)];
    if (Math.hypot(...a) < 25 || Math.hypot(...b) < 25) continue;
    // Clockwise from north, so a positive change is a turn to the right.
    const [before, after] = [Math.atan2(-a[0], -a[1]), Math.atan2(b[0], b[1])];
    const bend = (((((after - before) * 180) / Math.PI + 540) % 360) + 360) % 360 - 180;
    if (Math.abs(bend) >= BEND) turns.push({ along: along[corners[k]!]!, side: bend > 0 ? "right" : "left" });
  }
  return turns;
}

function passes(place: KnownPlace, line: readonly LngLat[], along: readonly number[]): { metres: number; along: number; side: Side | null } {
  let best = { metres: Infinity, along: 0, i: 0 };
  for (let i = 1; i < line.length; i++) {
    const { f, distance } = closestOnSegment(place.at, line[i - 1]!, line[i]!);
    if (distance < best.metres) best = { metres: distance, along: along[i - 1]! + f * (along[i]! - along[i - 1]!), i };
  }
  // The heading over some forty metres to each side, because single points scatter.
  let [a, b] = [best.i - 1, best.i];
  while (a > 0 && best.along - along[a]! < 40) a--;
  while (b < line.length - 1 && along[b]! - best.along < 40) b++;
  const plane = toPlane(line[a]!);
  const [way, to] = [plane(line[b]!), plane(place.at)];
  const cross = way[0] * to[1] - way[1] * to[0];
  return { metres: best.metres, along: best.along, side: best.metres < 20 ? null : cross > 0 ? "left" : "right" };
}

const nameOf = (stay: Stay | undefined) => (!stay ? null : stay.activity === "HOME" ? "home" : (stay.place?.place.name ?? null));

/** The ways of a day: everything between two stays, with the landmarks worth naming on each. */
export function waysOf(day: Day, points: readonly { at: LngLat }[], places: readonly KnownPlace[]): Way[] {
  const ways: Way[] = [];
  const known = places.filter((p) => p.category !== "HOME");
  for (let i = 0; i < day.events.length; i++) {
    const legs: Leg[] = [];
    const before = day.events[i - 1];
    while (day.events[i]?.kind === "LEG") legs.push(day.events[i++] as Leg);
    if (legs.length === 0) continue;
    const after = day.events[i];
    const [from, to] = [Math.max(0, legs[0]!.from - 1), Math.min(points.length - 1, legs.at(-1)!.to + 1)];
    const line = points.slice(from, to + 1).map((p) => p.at);
    const along = chainage(line);
    const total = along.at(-1)!;
    if (total < 200) continue;
    const turns = findTurns(line, along);
    const [start, end] = [before, after].map((e) => (e?.kind === "STAY" ? e : undefined));
    const ends = [start, end].flatMap((s) => (s?.place ? [s.place.place.key] : []));
    const changes = legs.slice(1).map((leg) => ({ leg, along: along[leg.from - from]! }));

    const landmarks = known.flatMap((place): Landmark[] => {
      if (ends.includes(place.key)) return [];
      const pass = passes(place, line, along);
      if (pass.metres > REACH) return [];
      const turn = turns.find((t) => Math.abs(t.along - pass.along) <= AT_TURN)?.side ?? null;
      const structural = turn || changes.some((c) => Math.abs(c.along - pass.along) <= REACH) ? 1 : 0;
      const nearness = 1 - pass.metres / REACH;
      return [{ key: place.key, name: place.name, at: place.at, ...pass, turn, salience: { semantic: place.salience, structural, nearness, total: (place.salience + structural + nearness) / 3 } }];
    }).sort((a, b) => b.salience.total - a.salience.total).slice(0, MOST).sort((a, b) => a.along - b.along);

    const modeAt = (at: number) => changes.findLast((c) => c.along <= at)?.leg.mode ?? legs[0]!.mode;
    const middle: { along: number; step: (since: number) => Step }[] = [
      ...landmarks.map((l) => ({ along: l.along, step: (since: number): Step => ({ kind: "PASS", place: l.name, mode: modeAt(l.along), side: l.side, turn: l.turn, metres: since }) })),
      ...changes.map(({ leg, along: at }) => {
        const near = known.map((p) => ({ p, d: haversine(p.at, points[leg.from]!.at) })).sort((a, b) => a.d - b.d)[0];
        return { along: at, step: (since: number): Step => ({ kind: "CHANGE", place: near && near.d <= REACH ? near.p.name : null, mode: leg.mode, metres: since, next: { metres: leg.metres, minutes: Math.max(1, Math.round(leg.seconds / 60)) } }) };
      }),
    ].sort((a, b) => a.along - b.along);
    // The first direction is the one to the next thing that is named, not the one of the first few metres.
    const next = middle.find((m) => m.along > 100)?.along ?? total;
    const steps: Step[] = [{ kind: "START", place: nameOf(start), mode: legs[0]!.mode, heading: headingOf(line[0]!, line[Math.max(1, along.findIndex((m) => m >= next))] ?? line.at(-1)!) }];
    let last = 0;
    for (const m of middle) {
      steps.push(m.step(Math.round(m.along - last)));
      last = m.along;
    }
    steps.push({ kind: "END", place: nameOf(end), mode: legs.at(-1)!.mode, metres: Math.round(total - last) });
    ways.push({ legs, line, metres: total, minutes: Math.round(legs.reduce((s, l) => s + l.seconds, 0) / 60), turns: turns.length, landmarks, steps });
  }
  return ways;
}

/** "350 m", "1.2 km": as exact as anyone would say it. */
export const spoken = (metres: number) => (metres < 975 ? `${Math.max(1, Math.round(metres / 50)) * 50} m` : `${(metres / 1000).toFixed(1)} km`);
const GO: Record<FoundMode, string> = { WALK: "walk", BIKE: "ride", RAIL_TRANSIT: "take the tram or train", CAR: "drive" };
const ON: Record<FoundMode, string> = { WALK: "go on foot", BIKE: "go by bicycle", RAIL_TRANSIT: "take the tram or train", CAR: "drive on" };
export const modeName = (mode: FoundMode) => FOUND_NAME[mode].toLowerCase();

/** A plain sentence for every step, from the facts alone. */
export function sentence(step: Step): string {
  switch (step.kind) {
    case "START": return `${step.place ? `Start at ${step.place}` : "Start"} and ${GO[step.mode]}, heading ${step.heading}.`;
    case "CHANGE": return `${step.place ? `Near ${step.place}` : `After ${spoken(step.metres)}`}, ${ON[step.mode]} for ${spoken(step.next.metres)}, about ${step.next.minutes} min.`;
    case "PASS": return `After ${spoken(step.metres)} ${step.turn ? `turn ${step.turn} at ${step.place}` : `you pass ${step.place}`}${step.side ? `, ${step.turn ? "which is " : ""}on your ${step.side}` : ""}.`;
    case "END": return `${spoken(step.metres)} further, you are ${step.place ? (step.place === "home" ? "home" : `at ${step.place}`) : "there"}.`;
  }
}
