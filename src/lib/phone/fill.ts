import { floorIndex, haversine, lerp, toPlane, type LngLat } from "../geo/coords";
import { seeded } from "../lab/random";
import { DAY, dayOf, HOUR, hourOf, isWeekend, type Person, type Records, type Site } from "./records";
import { NEAR_M } from "./places";

/** Where someone was between two records of the network. */
export const FILLS = ["LAST", "NEAREST", "LINEAR", "ACGI", "HABIT", "MIX"] as const;
export type Fill = (typeof FILLS)[number];
export const FILL_NAME: Record<Fill, string> = { LAST: "Last tower", NEAREST: "Nearest in time", LINEAR: "Straight line", ACGI: "ACGI, 2026 paper", HABIT: "Usual place at this hour", MIX: "ACGI-2 with habits" };

/** After a gap this long, habits and the two records around it count the same. A choice made before any test, and not tuned. */
const EVEN_AFTER = 6 * HOUR;
/** Metres in a second as the crow flies, with waiting and detours: 15 km/h. Also a choice. */
const DOOR_TO_DOOR = 15 / 3.6;

/** On weekdays and at weekends, how often each tower was used around each hour, in shares that sum to one. */
type Habits = (readonly (readonly [site: number, share: number])[])[];
function habitsOf(person: Person): Habits {
  const count = Array.from({ length: 48 }, () => new Map<number, Set<number>>());
  person.t.forEach((t, i) => {
    const day = dayOf(t);
    for (const step of [-1, 0, 1]) {
      const near = t + step * HOUR;
      // An hour either side counts too, but not across midnight into another kind of day.
      const slot = (isWeekend(dayOf(near)) ? 24 : 0) + hourOf(near);
      const site = person.site[i]!;
      if (!count[slot]!.has(site)) count[slot]!.set(site, new Set());
      count[slot]!.get(site)!.add(day);
    }
  });
  return count.map((sites) => {
    const top = [...sites].map(([site, days]) => [site, days.size] as const).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 8);
    const all = top.reduce((s, [, n]) => s + n, 0);
    return top.map(([site, n]) => [site, n / all] as const);
  });
}

/** The place with the least weighted sum of distances: the best answer when the weights are how likely each place is. */
function weightedMedian(places: readonly (readonly [at: LngLat, weight: number])[]): LngLat {
  const plane = toPlane(places[0]![0]);
  const points = places.map(([at, w]) => [...plane(at), w] as const);
  // One of the places is usually the answer itself: the one whose pull no other can overcome.
  let best = 0;
  let least = Infinity;
  points.forEach(([x, y], i) => {
    const sum = points.reduce((s, [px, py, w]) => s + w * Math.hypot(px - x, py - y), 0);
    if (sum < least) [least, best] = [sum, i];
  });
  let [x, y] = [points[best]![0], points[best]![1]];
  const pull = points.reduce(([sx, sy, own], [px, py, w]) => { const d = Math.hypot(px - x, py - y); return d < 1 ? [sx, sy, own + w] : [sx + (w * (px - x)) / d, sy + (w * (py - y)) / d, own]; }, [0, 0, 0] as [number, number, number]);
  if (Math.hypot(pull[0], pull[1]) <= pull[2]) return places[best]![0];
  [x, y] = [points.reduce((s, p) => s + p[0] * p[2], 0), points.reduce((s, p) => s + p[1] * p[2], 0)].map((v) => v / points.reduce((s, p) => s + p[2], 0)) as [number, number];
  for (let step = 0; step < 40; step++) {
    let [sx, sy, sum] = [0, 0, 0];
    for (const [px, py, w] of points) { const k = w / Math.max(1, Math.hypot(px - x, py - y)); sx += k * px; sy += k * py; sum += k; }
    [x, y] = [sx / sum, sy / sum];
  }
  const [origin, kx] = [places[0]![0], 111_195 * Math.cos((places[0]![0][1] * Math.PI) / 180)];
  return [origin[0] + x / kx, origin[1] + y / 111_195];
}

/** Knows a person's records and answers for any moment between the first and the last of them. */
export function filler(seen: Person, sites: readonly Site[]): (t: number, fill: Fill) => LngLat | null {
  const habits = habitsOf(seen);
  const gaps = seen.t.slice(1).map((t, i) => t - seen.t[i]!).sort((a, b) => a - b);
  const usual = gaps.length ? (gaps[(gaps.length - 1) >> 1]! + gaps[gaps.length >> 1]!) / 2 : 0;
  const at = (i: number) => sites[seen.site[i]!]!.at;
  return (t, fill) => {
    if (seen.t.length < 2 || t < seen.t[0]! || t > seen.t.at(-1)!) return null;
    const i = Math.min(floorIndex(seen.t, t), seen.t.length - 2);
    const [from, to] = [seen.t[i]!, seen.t[i + 1]!];
    const [a, b, s] = [at(i), at(i + 1), (t - from) / (to - from)];
    const nearest = s <= 0.5 ? a : b;
    const habit = habits[(isWeekend(dayOf(t)) ? 24 : 0) + hourOf(t)]!;
    switch (fill) {
      case "LAST": return a;
      case "NEAREST": return nearest;
      case "LINEAR": return lerp(a, b, s);
      case "ACGI": return to - from <= usual ? lerp(a, b, s) : nearest;
      case "HABIT": return habit.length ? sites[habit[0]![0]]!.at : nearest;
      case "MIX": {
        const trust = habit.length ? (to - from) / (to - from + EVEN_AFTER) : 0;
        // The longer the way for the time there is, the more likely someone was on it, and not still here or already there.
        const moving = Math.min(1, haversine(a, b) / DOOR_TO_DOOR / (to - from));
        return weightedMedian([[a, (1 - trust) * (1 - moving) * (1 - s)], [b, (1 - trust) * (1 - moving) * s], [lerp(a, b, s), (1 - trust) * moving], ...habit.map(([site, share]) => [sites[site]!.at, trust * share] as const)]);
      }
    }
  };
}

export type FillTest = { hours: number; people: number; hidden: number; /** Mean over people of their mean error, in metres. */ results: Record<Fill, { error: number; near: number }>; /** People for whom the mix is closer than this one. */ closer: Record<Exclude<Fill, "MIX">, number> };
const [MOST_PEOPLE, MOST_HIDDEN, LEAST_HIDDEN] = [300, 200, 5];

/** Hides half of all stretches of some hours, and looks how far each answer is from the tower that was really used there. */
export function testFills({ sites, people }: Records, hours: number, seed = "1"): FillTest | null {
  const random = seeded(`fill|${hours}|${seed}`);
  const pick = people.length <= MOST_PEOPLE ? people : [...people].map((p) => [random(), p] as const).sort((a, b) => a[0] - b[0]).slice(0, MOST_PEOPLE).map((x) => x[1]);
  const perPerson: Record<Fill, { error: number; near: number }>[] = [];
  let hidden = 0;
  for (const person of pick) {
    const lost = new Map<number, boolean>();
    const isLost = (t: number) => { const block = Math.floor(t / (hours * HOUR)); if (!lost.has(block)) lost.set(block, random() < 0.5); return lost.get(block)!; };
    const flags = person.t.map(isLost);
    const seen: Person = { name: person.name, t: person.t.filter((_, i) => !flags[i]), site: person.site.filter((_, i) => !flags[i]) };
    if (seen.t.length < 10) continue;
    let asked = person.t.map((t, i) => [t, person.site[i]!] as const).filter(([t], i) => flags[i] && t > seen.t[0]! && t < seen.t.at(-1)!);
    if (asked.length < LEAST_HIDDEN) continue;
    if (asked.length > MOST_HIDDEN) asked = Array.from({ length: MOST_HIDDEN }, (_, k) => asked[Math.floor(((k + 0.5) * asked.length) / MOST_HIDDEN)]!);
    hidden += asked.length;
    const answer = filler(seen, sites);
    perPerson.push(Object.fromEntries(FILLS.map((fill) => {
      const errors = asked.map(([t, site]) => haversine(answer(t, fill)!, sites[site]!.at));
      return [fill, { error: errors.reduce((x, y) => x + y, 0) / errors.length, near: errors.filter((e) => e <= NEAR_M).length / errors.length }];
    })) as Record<Fill, { error: number; near: number }>);
  }
  if (perPerson.length === 0) return null;
  const mean = (f: (p: (typeof perPerson)[number]) => number) => perPerson.reduce((s, p) => s + f(p), 0) / perPerson.length;
  return {
    hours, people: perPerson.length, hidden,
    results: Object.fromEntries(FILLS.map((f) => [f, { error: mean((p) => p[f].error), near: mean((p) => p[f].near) }])) as FillTest["results"],
    closer: Object.fromEntries(FILLS.filter((f) => f !== "MIX").map((f) => [f, perPerson.filter((p) => p.MIX.error < p[f].error - 1e-6).length])) as FillTest["closer"],
  };
}

export type HourlyPlace = { t: number; at: LngLat; seen: boolean };
/** One place for every full hour, from the first record to the last. `seen`: the network had a record within half an hour. */
export function hourlyPlaces(person: Person, sites: readonly Site[], fill: Fill): HourlyPlace[] {
  const answer = filler(person, sites);
  const out: HourlyPlace[] = [];
  for (let t = Math.ceil(person.t[0]! / HOUR) * HOUR; t <= person.t.at(-1)!; t += HOUR) {
    const i = floorIndex(person.t, t);
    const near = Math.min(t - person.t[i]!, (person.t[i + 1] ?? Infinity) - t);
    const at = answer(t, fill);
    if (at) out.push({ t, at, seen: near <= HOUR / 2 });
  }
  return out;
}
export const dayStart = (t: number) => dayOf(t) * DAY;
