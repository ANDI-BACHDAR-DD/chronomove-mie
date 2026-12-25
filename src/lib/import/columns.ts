import { fail } from "./error";
import type { Table } from "./table";
import { clockOf, dateOrder, momentOf, zoneClock, zoneFor, type DateOrder, type Zone } from "./time";

/** What a column can hold. A moment is one column (`time`), or a day and a clock (`date` and `clock`). */
export const ROLES = ["person", "time", "date", "clock", "lat", "lng", "ele", "cell"] as const;
export type Role = (typeof ROLES)[number];
export type Kind = "GPS" | "PHONE" | "TOWERS";
export type Columns = Partial<Record<Role, number>>;
export type Matching = { columns: Columns; order: DateOrder; zone: Zone };

/** English and Indonesian, as phone companies, loggers and data portals name their columns. From the clearest name to the vaguest. */
const NAMES: Record<Role, RegExp[]> = {
  lat: [/^(lat|latitude|lintang|garis ?lintang)$/, /\b(lat|latitude|lintang)\b/, /^y$/],
  lng: [/^(lng|lon|long|longitude|bujur|garis ?bujur)$/, /\b(lng|lon|long|longitude|bujur)\b/, /^x$/],
  time: [/^(timestamp|datetime|date ?time|waktu|event ?time|start ?time|call ?time|time ?stamp|recorded ?at)$/, /(timestamp|datetime|date ?time)/, /\b(time|waktu|start|begin|epoch|unix)\b/],
  date: [/^(date|tanggal|tgl|day|hari)$/, /\b(date|tanggal|tgl)\b/],
  clock: [/^(time|jam|waktu|hour|clock)$/, /\b(time|jam|clock)\b/],
  person: [/^(user|user ?id|uid|person|person ?id|subscriber|subscriber ?id|msisdn|imsi|imei|device ?id|caller ?id|id ?user|id ?pengguna|pengguna|maid|ad ?id|hashed ?id|phone ?id|sim ?id|a ?number|calling ?number|traj ?id|track ?id|agent)$/, /\b(user|msisdn|imsi|subscriber|device|pengguna|pelanggan|person|caller)\b/, /^(id|nomor|number)$/],
  cell: [/^(cell|cell ?id|cid|ci|cgi|ecgi|eci|tower|tower ?id|site|site ?id|bts|bts ?id|antenna|antenna ?id|enodeb ?id|menara|id ?menara|lac ?ci)$/, /\b(cell|cgi|tower|site|bts|antenna|enodeb|menara)\b/],
  ele: [/^(ele|elevation|alt|altitude|height|ketinggian|elevasi)$/, /\b(elevation|altitude|elevasi)\b/],
};
const plain = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const numberOf = (text: string) => (/^[-+]?\d+,\d+$/.test(text) ? Number(text.replace(",", ".")) : text === "" ? NaN : Number(text));

/** The columns a person would pick from their names, checked against what is in them. */
export function guessColumns(table: Table, kind: Kind): Matching {
  const names = table.columns.map(plain);
  const step = Math.max(1, Math.floor(table.rows.length / 200));
  const samples = table.columns.map((_, c) => { const out: string[] = []; for (let r = 0; r < table.rows.length && out.length < 200; r += step) { const v = table.rows[r]![c]; if (v) out.push(v); } return out; });
  const most = (c: number, test: (v: string) => boolean) => samples[c]!.length > 0 && samples[c]!.filter(test).length >= 0.8 * samples[c]!.length;
  const isMoment = (v: string) => momentOf(v) !== null || momentOf(v, "MDY") !== null;
  const within = (limit: number) => (v: string) => Math.abs(numberOf(v)) <= limit;
  const fits: Record<Role, (c: number) => boolean> = {
    lat: (c) => most(c, within(90)), lng: (c) => most(c, within(180)), ele: (c) => most(c, within(9000)),
    time: (c) => most(c, isMoment), date: (c) => most(c, isMoment), clock: (c) => most(c, (v) => !isMoment(v) && clockOf(v) !== null),
    person: () => true, cell: () => true,
  };
  const columns: Columns = {};
  const taken = () => Object.values(columns);
  const roles: Role[] = kind === "TOWERS" ? ["lat", "lng", "cell"] : kind === "GPS" ? ["lat", "lng", "clock", "date", "time", "ele", "person"] : ["lat", "lng", "clock", "date", "time", "cell", "person"];
  for (const role of roles)
    for (const pattern of NAMES[role]) {
      const found = names.findIndex((n, c) => pattern.test(n) && !taken().includes(c) && fits[role](c));
      if (found >= 0) { columns[role] = found; break; }
    }
  // A day and a clock belong together. A day alone may still hold the whole moment.
  if (columns.clock !== undefined && columns.date === undefined && columns.time !== undefined) { columns.date = columns.time; delete columns.time; }
  if (columns.clock === undefined || columns.date === undefined) { columns.time ??= columns.date; delete columns.date; delete columns.clock; }
  else if (columns.time !== undefined) delete columns.time;
  if (kind !== "TOWERS" && columns.time === undefined && columns.date === undefined) {
    const found = names.findIndex((_, c) => !taken().includes(c) && fits.time(c));
    if (found >= 0) columns.time = found;
  }
  if (kind === "TOWERS" && columns.cell === undefined) { const id = names.findIndex((n, c) => /\bid\b|name|nama|kode|code/.test(n) && !taken().includes(c)); if (id >= 0) columns.cell = id; }
  const day = columns.time ?? columns.date;
  const [lat, lng] = [columns.lat, columns.lng].map((c) => (c === undefined ? NaN : numberOf(samples[c]![0] ?? "")));
  return { columns, order: (day !== undefined && dateOrder(samples[day]!)) || "DMY", zone: Number.isFinite(lat) && Number.isFinite(lng) ? zoneFor([lng!, lat!]) : "Asia/Jakarta" };
}

/** Whether 03/04/2026 in this column could be read both ways. Then a person has to say. */
export const orderIsOpen = (table: Table, { time, date }: Columns) => {
  const c = time ?? date;
  return c !== undefined && dateOrder(table.rows.slice(0, 50_000).map((r) => r[c] ?? "")) === null;
};

/** What is still missing before a table can be read, as a sentence. */
export function missing(kind: Kind, c: Columns): string | null {
  const place = c.lat !== undefined && c.lng !== undefined;
  if (kind === "TOWERS") return place && c.cell !== undefined ? null : "Choose the columns with the tower, its latitude and its longitude.";
  if (c.time === undefined && (c.date === undefined || c.clock === undefined)) return "Choose the column with the time, or one with the day and one with the clock.";
  if (kind === "GPS") return place ? null : "Choose the columns with latitude and longitude.";
  if (c.person === undefined) return "Choose the column that tells people apart. A number or a code is enough.";
  return place || c.cell !== undefined ? null : "Choose latitude and longitude, or the column with the tower.";
}

/** One row that could be used. `t` are seconds since 1970, `local` what the clock on the wall showed, counted as if it were UTC. */
export type Row = { person: string; t: number; local: number; lng: number; lat: number; ele: number; cell: string };
export type Left = { withoutTime: number; withoutPlace: number };

/** Goes through all rows. A row without a time or a place is counted and left out. */
export function eachRow(table: Table, { columns: c, order, zone }: Matching, placeOf: ((cell: string) => readonly [number, number] | undefined) | null, take: (row: Row) => void): Left {
  const clock = zoneClock(zone);
  const left: Left = { withoutTime: 0, withoutPlace: 0 };
  let beyond = 0;
  const at = (row: string[], i: number | undefined) => (i === undefined ? "" : (row[i] ?? ""));
  for (const row of table.rows) {
    const text = c.time !== undefined ? at(row, c.time) : `${at(row, c.date).replace(/[T ]+00:00(:00)?(\.0+)?$/, "")} ${c.clock === undefined ? "" : at(row, c.clock).replace(/^\d{4}-\d\d-\d\d[T ]/, "")}`;
    const moment = momentOf(text, order) ?? (c.clock === undefined ? null : dayAndDigits(at(row, c.date), at(row, c.clock), order));
    if (!moment) { left.withoutTime++; continue; }
    const cell = at(row, c.cell);
    let [lng, lat] = [numberOf(at(row, c.lng)), numberOf(at(row, c.lat))];
    if (placeOf) [lng, lat] = placeOf(cell) ?? [NaN, NaN];
    if (Math.abs(lat) > 90) beyond++;
    // 0, 0 lies in the ocean south of Ghana, and is what many programs write when they know nothing.
    if (!(Math.abs(lng) <= 180 && Math.abs(lat) <= 90) || (lng === 0 && lat === 0)) { left.withoutPlace++; continue; }
    const ele = numberOf(at(row, c.ele));
    take({ person: at(row, c.person), t: clock.epoch(moment), local: clock.local(moment), lng, lat, ele: Number.isFinite(ele) && Math.abs(ele) < 10_000 ? ele : 0, cell });
  }
  if (beyond > table.rows.length / 2) fail("Most latitudes are above 90. Are latitude and longitude swapped?");
  return left;
}
function dayAndDigits(day: string, digits: string, order: DateOrder) {
  const [date, clock] = [momentOf(day, order), clockOf(digits)];
  return date && clock && !date.fixed ? { seconds: date.seconds + clock.hour * 3600 + clock.minute * 60 + clock.second, fixed: false } : null;
}
