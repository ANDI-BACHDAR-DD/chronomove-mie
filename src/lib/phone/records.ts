import { haversine, type LngLat } from "../geo/coords";
import { eachRow, type Left, type Matching } from "../import/columns";
import { fail } from "../import/error";
import type { Table } from "../import/table";

/** Records of a mobile network: who was seen by which tower, and when. Everything here stays in the browser of whoever opened the file. */
export type Site = { name: string; at: LngLat };
/** Times are what the clock on the wall showed, in seconds counted as if it were UTC, so that night is night. In order, one per moment. */
export type Person = { name: string; t: number[]; site: number[] };
export type Records = { sites: Site[]; people: Person[] };
export type Loaded = Records & { left: Left; /** Records of the same person, tower and second. */ repeated: number; unknownTowers: number };

export const DAY = 86_400;
export const HOUR = 3600;
export const dayOf = (t: number) => Math.floor(t / DAY);
export const hourOf = (t: number) => Math.floor((((t % DAY) + DAY) % DAY) / HOUR);
/** 1970 began on a Thursday. */
export const isWeekend = (day: number) => [2, 3].includes(((day % 7) + 7) % 7);

export function towersOf(table: Table, { columns }: Matching): Map<string, readonly [number, number]> {
  const towers = new Map<string, readonly [number, number]>();
  for (const row of table.rows) {
    const [name, lng, lat] = [row[columns.cell!] ?? "", ...[columns.lng!, columns.lat!].map((c) => Number((row[c] ?? "").replace(",", ".") || NaN))] as [string, number, number];
    if (name && Math.abs(lng) <= 180 && Math.abs(lat) <= 90) towers.set(name, [lng, lat]);
  }
  if (towers.size === 0) fail("No tower in this file has a name and a valid place. Check which columns hold them.");
  return towers;
}

export function loadRecords(table: Table, matching: Matching, towers: Map<string, readonly [number, number]> | null): Loaded {
  const siteOf = new Map<string, number>();
  const sites: Site[] = [];
  const people = new Map<string, [t: number, site: number][]>();
  const byTower = towers && matching.columns.lat === undefined ? towers : null;
  const left = eachRow(table, matching, byTower && ((cell) => byTower.get(cell)), ({ person, local, lng, lat, cell }) => {
    // Several antennas often share a mast: what counts is the place, to about ten metres.
    const key = `${lng.toFixed(4)},${lat.toFixed(4)}`;
    let site = siteOf.get(key);
    if (site === undefined) {
      siteOf.set(key, (site = sites.length));
      sites.push({ name: cell || `Site ${site + 1}`, at: [lng, lat] });
    }
    const events = people.get(person);
    if (events) events.push([Math.round(local), site]);
    else people.set(person, [[Math.round(local), site]]);
  });
  if (people.size === 0) fail(byTower && left.withoutPlace > 0 ? "None of the towers in this file is in the list of towers. Do both files name them in the same way?" : left.withoutTime > left.withoutPlace ? "No row has a time that could be read. Check which column holds it." : "No row has a valid place. Check which columns hold it.");
  let repeated = 0;
  const sorted = [...people].map(([name, events]): Person => {
    events.sort((a, b) => a[0] - b[0]);
    const kept = events.filter(([t], i) => i === 0 || t > events[i - 1]![0]);
    repeated += events.length - kept.length;
    return { name: name || "One person", t: kept.map((e) => e[0]), site: kept.map((e) => e[1]) };
  }).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  return { sites, people: sorted, left, repeated, unknownTowers: byTower ? left.withoutPlace : 0 };
}

const median = (values: number[]) => {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2;
};

export type Quality = {
  people: number; events: number; sites: number; days: number; first: number; last: number;
  /** For the person in the middle. */ eventsPerDay: number; gapMinutes: number; hoursSeen: number;
  /** Metres from a tower to the next one: about how exact a position can be. Half of the towers have a closer neighbour. */ spacing: number;
  byHour: number[];
};

export function qualityOf({ sites, people }: Records): Quality {
  const byHour = Array<number>(24).fill(0);
  const [perDay, gaps, seen] = [[], [], []] as [number[], number[], number[]];
  let [first, last, events] = [Infinity, -Infinity, 0];
  for (const { t } of people) {
    for (const x of t) byHour[hourOf(x)]!++;
    events += t.length;
    first = Math.min(first, t[0]!);
    last = Math.max(last, t.at(-1)!);
    const days = new Set(t.map(dayOf)).size;
    perDay.push(t.length / days);
    seen.push(new Set(t.map((x) => Math.floor(x / HOUR))).size / Math.max(1, days * 24));
    if (t.length > 1) gaps.push(median(t.slice(1).map((x, i) => (x - t[i]!) / 60)));
  }
  return { people: people.length, events, sites: sites.length, days: dayOf(last) - dayOf(first) + 1, first, last, eventsPerDay: median(perDay), gapMinutes: median(gaps), hoursSeen: median(seen), spacing: spacingOf(sites), byHour };
}

/** Distance to the nearest other tower, for the one in the middle. With thousands of towers a sample is enough. */
export function spacingOf(sites: readonly Site[]): number {
  if (sites.length < 2) return NaN;
  const step = Math.max(1, Math.floor(sites.length / 800));
  const out: number[] = [];
  for (let i = 0; i < sites.length; i += step) {
    let near = Infinity;
    for (let j = 0; j < sites.length; j++) if (j !== i) near = Math.min(near, haversine(sites[i]!.at, sites[j]!.at));
    out.push(near);
  }
  return median(out);
}

/** A phone at the edge of two cells jumps to and fro without moving. A visit that ends where it began within five minutes is taken out. */
export const JUMP_S = 300;
export function withoutJumps(person: Person): { person: Person; jumps: number } {
  const [t, site]: [number[], number[]] = [[], []];
  let jumps = 0;
  for (let i = 0; i < person.t.length; i++) {
    const [now, here] = [person.t[i]!, person.site[i]!];
    let back = t.length - 1;
    const away = site[back];
    if (away !== undefined && away !== here) {
      while (back >= 0 && site[back] === away) back--;
      if (back >= 0 && site[back] === here && now - t[back]! <= JUMP_S) {
        jumps += t.length - 1 - back;
        t.length = site.length = back + 1;
      }
    }
    t.push(now);
    site.push(here);
  }
  return { person: { name: person.name, t, site }, jumps };
}
