import { haversine, type LngLat } from "../geo/coords";
import { guessColumns, orderIsOpen, type Kind, type Left, type Matching } from "../import/columns";
import { fail } from "../import/error";
import { gpsTable, type GpsTable } from "../import/people";
import { readTable, type Table } from "../import/table";
import type { Reading } from "../import/track";
import { hourlyPlaces, testFills, type Fill, type FillTest } from "./fill";
import { anchorsOf, flowsOf, homesByZone, NEAR_M, type Anchors, type Flows, type HomeZone } from "./places";
import { dayOf, hourOf, loadRecords, qualityOf, towersOf, withoutJumps, type Quality, type Records, type Site } from "./records";
import { uniquenessOf, type Uniqueness } from "./unique";

/**
 * Holds the opened tables and answers questions about them. It lives in a web worker, so a large file does not stop the page, and
 * so the rows never leave it: the page gets counts, squares and one person at a time. Nothing here can reach a server.
 */
export type TableView = { name: string; columns: string[]; sample: string[][]; rows: number; cut: number; sheets: string[]; sheet: string | null; guess: Matching };
export type PhoneView = {
  quality: Quality; left: Left; repeated: number; jumps: number; unknownTowers: number;
  sites: { at: LngLat; records: number; /** How many different people used it. */ people: number }[]; people: { name: string; records: number; home: boolean; work: boolean }[];
};
/** What the hours of a person were: known from a record or worked out, and where. */
export type HourKind = "HOME" | "WORK" | "ELSEWHERE";
export type PersonView = { hours: { day: number; hour: number; kind: HourKind; seen: boolean }[]; way: { t: number; at: LngLat; seen: boolean }[]; home: LngLat | null; work: LngLat | null; seenShare: number };
export type Truth = { id: string; home: LngLat; work: LngLat | null }[];
export type TruthCheck = { homes: { right: number; found: number; all: number }; works: { right: number; found: number; all: number } };

const SAMPLE = 5;
const MOST_HOURS = 2_000_000;

export function createDesk() {
  const tables: Partial<Record<Kind, { bytes: Uint8Array; name: string; table: Table }>> = {};
  let gps: GpsTable | null = null;
  let towers: ReturnType<typeof towersOf> | null = null;
  let phone: (Records & { anchors: Anchors[] }) | null = null;
  const tableOf = (kind: Kind) => tables[kind]?.table ?? fail("Open a file first.");
  const records = () => phone ?? fail("Open a file with phone records first.");
  const personAt = (index: number) => records().people[index] ?? fail("This person is not in the file.");

  return {
    open(kind: Kind, name: string, bytes: Uint8Array, sheet?: string): TableView {
      const table = readTable(bytes, sheet);
      tables[kind] = { bytes, name, table };
      if (kind === "TOWERS") towers = null;
      return { name, columns: table.columns, sample: table.rows.slice(0, SAMPLE).map((r) => table.columns.map((_, i) => (r[i] ?? "").slice(0, 60))), rows: table.rows.length, cut: table.cut, sheets: table.sheets, sheet: table.sheet, guess: guessColumns(table, kind) };
    },
    /** The same workbook, another sheet. */
    turnTo(kind: Kind, sheet: string): TableView {
      const { bytes, name } = tables[kind] ?? fail("Open a file first.");
      return this.open(kind, name, bytes, sheet);
    },
    isOrderOpen: (kind: Kind, matching: Matching): boolean => orderIsOpen(tableOf(kind), matching.columns),

    gps(matching: Matching): Pick<GpsTable, "people" | "left"> {
      gps = gpsTable(tableOf("GPS"), matching);
      return { people: gps.people.slice(0, 2000), left: gps.left };
    },
    gpsReading: (person: string, title: string): Reading => (gps ?? fail("Open a file first.")).reading(person, title),

    towers(matching: Matching): number {
      towers = towersOf(tableOf("TOWERS"), matching);
      return towers.size;
    },
    phone(matching: Matching): PhoneView {
      if (matching.columns.lat === undefined && !towers) fail("This file names towers, but not where they stand. Add the list of towers below.");
      const { left, repeated, unknownTowers, ...raw } = loadRecords(tableOf("PHONE"), matching, towers);
      let jumps = 0;
      const people = raw.people.map((p) => { const cleaned = withoutJumps(p); jumps += cleaned.jumps; return cleaned.person; });
      const anchors = people.map((p) => anchorsOf(p, raw.sites));
      phone = { sites: raw.sites, people, anchors };
      const count = Array<number>(raw.sites.length).fill(0);
      for (const p of raw.people) for (const s of p.site) count[s]!++;
      const users = Array<number>(raw.sites.length).fill(0);
      for (const p of raw.people) for (const s of new Set(p.site)) users[s]!++;
      return {
        quality: qualityOf(raw), left, repeated, jumps, unknownTowers, sites: raw.sites.map((s, i) => ({ at: s.at, records: count[i]!, people: users[i]! })),
        people: people.map((p, i) => ({ name: p.name, records: raw.people[i]!.t.length, home: anchors[i]!.home !== null, work: anchors[i]!.work !== null })),
      };
    },
    flows: (km: number, least: number): Flows => flowsOf(records(), { km, least }),
    homes: (km: number, least: number): { zones: HomeZone[]; hidden: number } => homesByZone(records().sites, records().anchors.map((a) => a.home), { km, least }),
    test: (hours: number): FillTest | null => testFills(records(), hours),
    unique: (): Uniqueness => uniquenessOf(records()),
    person(index: number, fill: Fill): PersonView {
      const person = personAt(index);
      const { sites, anchors } = records();
      const [home, work] = [anchors[index]!.home, anchors[index]!.work].map((s) => (s === null ? null : sites[s]!.at)) as [LngLat | null, LngLat | null];
      const places = hourlyPlaces(person, sites, fill);
      const near = (a: LngLat, b: LngLat | null) => b !== null && haversine(a, b) <= NEAR_M;
      return {
        home, work, seenShare: places.length ? places.filter((p) => p.seen).length / places.length : 1, way: places.map(({ t, at, seen }) => ({ t, at, seen })),
        hours: places.map(({ t, at, seen }) => ({ day: dayOf(t), hour: hourOf(t), kind: near(at, home) ? "HOME" : near(at, work) ? "WORK" : "ELSEWHERE", seen })),
      };
    },
    /** Only for the simulated files: the towers that were found against the places that the simulation knows. */
    check(truth: Truth): TruthCheck {
      const { people, anchors, sites } = records();
      const of = new Map(truth.map((t) => [t.id, t]));
      const reach = 1.5 * NEAR_M;
      const known = people.flatMap((p, i) => { const t = of.get(p.name); return t ? [{ t, a: anchors[i]! }] : []; });
      const score = (list: { site: number | null; at: LngLat }[]) => ({ all: list.length, found: list.filter((x) => x.site !== null).length, right: list.filter((x) => x.site !== null && haversine(sites[x.site]!.at, x.at) <= reach).length });
      return { homes: score(known.map(({ t, a }) => ({ site: a.home, at: t.home }))), works: score(known.flatMap(({ t, a }) => (t.work && haversine(t.work, t.home) > NEAR_M ? [{ site: a.work, at: t.work }] : []))) };
    },

    hoursCsv(fill: Fill): string {
      const { people, sites } = records();
      const hours = people.reduce((sum, p) => sum + (p.t.at(-1)! - p.t[0]!) / 3600, 0);
      if (hours > MOST_HOURS) fail(`That would be ${Math.round(hours / 1e6)} million hours, too many for one file. Open a file with fewer people or days.`);
      const stamp = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
      const quoted = (v: string) => (/[",\n\r]|^[=+\-@]/.test(v) ? `"${/^[=+\-@]/.test(v) ? "'" : ""}${v.replaceAll('"', '""')}"` : v);
      return `person,local_time,longitude,latitude,origin\n${people.flatMap((p) => hourlyPlaces(p, sites, fill).map((h) => `${quoted(p.name)},${stamp(h.t)},${h.at[0].toFixed(5)},${h.at[1].toFixed(5)},${h.seen ? "record" : "worked out"}`)).join("\n")}\n`;
    },
    flowsGeoJson(km: number, least: number): string {
      const { flows } = flowsOf(records(), { km, least });
      return JSON.stringify({ type: "FeatureCollection", features: flows.map((f) => ({ type: "Feature", properties: { from: f.from.key, to: f.to.key, trips: f.trips, people: f.people, square_km: km, least_people: least }, geometry: { type: "LineString", coordinates: [f.from.at, f.to.at] } })) });
    },
  };
}
export type Desk = ReturnType<typeof createDesk>;
export type { Site };
