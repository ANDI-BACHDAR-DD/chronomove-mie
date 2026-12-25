import { eachRow, type Left, type Matching } from "./columns";
import { fail } from "./error";
import type { Table } from "./table";
import { readingOf, type Fix, type Reading } from "./track";

/** A table of GPS points can hold many people. The lab works with one at a time, the one with the most points first. */
export type GpsTable = { people: { name: string; points: number }[]; left: Left; reading: (name: string, title: string) => Reading };

export function gpsTable(table: Table, matching: Matching): GpsTable {
  const byPerson = new Map<string, Fix[]>();
  const left = eachRow(table, matching, null, ({ person, t, lng, lat, ele }) => {
    const fixes = byPerson.get(person);
    if (fixes) fixes.push({ t, lng, lat, ele });
    else byPerson.set(person, [{ t, lng, lat, ele }]);
  });
  if (byPerson.size === 0) fail(left.withoutTime >= left.withoutPlace ? "No row has a time that could be read. Check which column holds it." : "No row has a valid latitude and longitude. Check which columns hold them.");
  const people = [...byPerson].map(([name, fixes]) => ({ name, points: fixes.length })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  return { people, left, reading: (name, title) => readingOf(title, byPerson.get(name) ?? [], left.withoutTime) };
}
