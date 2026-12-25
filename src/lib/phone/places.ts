import { haversine, type LngLat } from "../geo/coords";
import { dayOf, HOUR, hourOf, isWeekend, type Person, type Records, type Site } from "./records";

/** Neighbouring towers take turns with the same phone. Within this distance they count as one place. */
export const NEAR_M = 1000;
export const LEAST_NIGHTS = 3;
export type Anchors = { home: number | null; work: number | null; nights: number; workdays: number };

/** On how many different days each site was used, looking only at some moments. The site with the most wins, then the one with more records. */
function mostUsed(person: Person, dayWhen: (t: number) => number | null, not: (site: number) => boolean): { site: number; days: number } | null {
  const days = new Map<number, Set<number>>();
  const count = new Map<number, number>();
  person.t.forEach((t, i) => {
    const day = dayWhen(t);
    const site = person.site[i]!;
    if (day === null || not(site)) return;
    if (!days.has(site)) days.set(site, new Set());
    days.get(site)!.add(day);
    count.set(site, (count.get(site) ?? 0) + 1);
  });
  let best: { site: number; days: number } | null = null;
  for (const [site, { size }] of days) if (!best || size > best.days || (size === best.days && count.get(site)! > count.get(best.site)!)) best = { site, days: size };
  return best;
}

/** Home is the tower of the most nights (22 to 6), work the one of the most weekdays (9 to 17) that is not near home. */
export function anchorsOf(person: Person, sites: readonly Site[]): Anchors {
  const night = mostUsed(person, (t) => { const h = hourOf(t); return h >= 22 || h < 6 ? dayOf(t - 6 * HOUR) : null; }, () => false);
  const home = night && night.days >= LEAST_NIGHTS ? night.site : null;
  const day = mostUsed(person, (t) => { const h = hourOf(t); return h >= 9 && h < 17 && !isWeekend(dayOf(t)) ? dayOf(t) : null; }, (s) => home !== null && haversine(sites[s]!.at, sites[home]!.at) <= NEAR_M);
  const work = home !== null && day && day.days >= LEAST_NIGHTS ? day.site : null;
  return { home, work, nights: night?.days ?? 0, workdays: day?.days ?? 0 };
}

export type Visit = { site: number; from: number; to: number };
/** Records in a row near one tower, at least ten minutes from the first to the last. */
export function visitsOf(person: Person, sites: readonly Site[], least = 600): Visit[] {
  const visits: Visit[] = [];
  let start = 0;
  for (let i = 1; i <= person.t.length; i++) {
    if (i < person.t.length && haversine(sites[person.site[i]!]!.at, sites[person.site[start]!]!.at) <= NEAR_M) continue;
    const [from, to] = [person.t[start]!, person.t[i - 1]!];
    if (to - from >= least) {
      const count = new Map<number, number>();
      for (let k = start; k < i; k++) count.set(person.site[k]!, (count.get(person.site[k]!) ?? 0) + 1);
      visits.push({ site: [...count].reduce((a, b) => (b[1] > a[1] ? b : a))[0], from, to });
    }
    start = i;
  }
  return visits;
}

export type Zone = { key: string; at: LngLat; /** The square, as a ring. */ ring: LngLat[] };
export type Flow = { from: Zone; to: Zone; trips: number; people: number };
export type Flows = { flows: Flow[]; trips: number; hiddenTrips: number; hiddenFlows: number };
/** Between two visits lies a trip, unless nobody knows for half a day where the phone was. */
const LONGEST_TRIP = 12 * HOUR;

/** Squares of some kilometres, laid from the equator and Greenwich, so that they stay where they are. */
function gridOf(sites: readonly Site[], km: number): (site: number) => Zone {
  const middle = sites.reduce((s, x) => s + x.at[1], 0) / sites.length;
  const [dy, dx] = [(km * 1000) / 111_195, (km * 1000) / (111_195 * Math.cos((middle * Math.PI) / 180))];
  return (site) => {
    const [x, y] = [Math.floor(sites[site]!.at[0] / dx), Math.floor(sites[site]!.at[1] / dy)];
    const corner = (i: number, j: number): LngLat => [(x + i) * dx, (y + j) * dy];
    return { key: `${x},${y}`, at: corner(0.5, 0.5), ring: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1), corner(0, 0)] };
  };
}

/** Trips between squares of a grid. A flow of fewer people than `least` could point at one of them, so it is only counted. */
export function flowsOf({ sites, people }: Records, { km, least }: { km: number; least: number }): Flows {
  const zoneOf = gridOf(sites, km);
  const found = new Map<string, { from: Zone; to: Zone; trips: number; who: Set<number> }>();
  let trips = 0;
  people.forEach((person, who) => {
    const visits = visitsOf(person, sites);
    for (let i = 1; i < visits.length; i++) {
      const [a, b] = [visits[i - 1]!, visits[i]!];
      const [from, to] = [zoneOf(a.site), zoneOf(b.site)];
      if (b.from - a.to > LONGEST_TRIP || from.key === to.key) continue;
      trips++;
      const key = `${from.key}>${to.key}`;
      const flow = found.get(key);
      if (flow) { flow.trips++; flow.who.add(who); } else found.set(key, { from, to, trips: 1, who: new Set([who]) });
    }
  });
  const all = [...found.values()].map(({ who, ...f }) => ({ ...f, people: who.size }));
  const flows = all.filter((f) => f.people >= least).sort((a, b) => b.trips - a.trips || a.from.key.localeCompare(b.from.key) || a.to.key.localeCompare(b.to.key));
  return { flows, trips, hiddenTrips: trips - flows.reduce((s, f) => s + f.trips, 0), hiddenFlows: all.length - flows.length };
}

export type HomeZone = { zone: Zone; people: number };
/** Where people live, in squares. A square with fewer people than `least` is only counted. */
export function homesByZone(sites: readonly Site[], homes: readonly (number | null)[], { km, least }: { km: number; least: number }): { zones: HomeZone[]; hidden: number } {
  const zoneOf = gridOf(sites, km);
  const count = new Map<string, HomeZone>();
  for (const home of homes) {
    if (home === null) continue;
    const zone = zoneOf(home);
    const known = count.get(zone.key);
    if (known) known.people++;
    else count.set(zone.key, { zone, people: 1 });
  }
  const zones = [...count.values()].filter((z) => z.people >= least).sort((a, b) => b.people - a.people || a.zone.key.localeCompare(b.zone.key));
  return { zones, hidden: homes.filter((h) => h !== null).length - zones.reduce((s, z) => s + z.people, 0) };
}
