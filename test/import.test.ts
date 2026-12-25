import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { guessColumns, missing } from "@/lib/import/columns";
import { gpsTable } from "@/lib/import/people";
import { fromSerial, readTable } from "@/lib/import/table";
import { dateOrder, momentOf, zoneClock, zoneFor } from "@/lib/import/time";
import { cityFor } from "@/lib/import/track";

const csv = (text: string) => readTable(new TextEncoder().encode(text));
const xlsx = (name: string, sheet?: string) => readTable(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))), sheet);
const utc = (...p: [number, number, number, number?, number?, number?]) => Date.UTC(p[0], p[1] - 1, ...(p.slice(2) as [number])) / 1000;

describe("a table of text", () => {
  it.each([[",", "a,b,c\n1,2,3\n"], [";", "a;b;c\r\n1;2;3\r\n"], ["tab", "a\tb\tc\n1\t2\t3"], ["bar", "a|b|c\r1|2|3"], ["sep line", "sep=;\na;b;c\n1;2;3"], ["byte order mark", "\uFEFFa,b,c\n1,2,3"]])("is cut at the right places: %s", (_, text) => {
    const { columns, rows } = csv(text);
    expect(columns).toEqual(["a", "b", "c"]);
    expect(rows).toEqual([["1", "2", "3"]]);
  });
  it("keeps separators, line breaks and quotes inside of quotes", () => {
    expect(csv('name,at\n"Jl. Kaliurang, km 5","a ""b""\nc"\nx,\n\n').rows).toEqual([["Jl. Kaliurang, km 5", 'a "b"\nc'], ["x", ""]]);
    expect(() => csv('a,b\n"1,2\n3,4')).toThrow(/quotation mark/);
  });
  it("is not fooled by decimal commas, a missing header or names that repeat", () => {
    expect(csv("t;lat;lng\n1;-7,79;110,36\n2;-7,80;110,37").columns).toEqual(["t", "lat", "lng"]);
    const bare = csv("P1,2026-03-02 07:00:00,-7.79,110.36\nP1,2026-03-02 08:00:00,-7.79,110.36");
    expect([bare.columns, bare.rows.length]).toEqual([["Column 1", "Column 2", "Column 3", "Column 4"], 2]);
    expect(csv("lat,lat,\n1,2,3").columns).toEqual(["lat", "lat (2)", "Column 3"]);
  });
  it("reads what old programs and Windows write", () => {
    expect(readTable(Uint8Array.from([0xff, 0xfe, ...[..."a,b\n1,2"].flatMap((c) => [c.charCodeAt(0), 0])])).rows).toEqual([["1", "2"]]);
    expect(readTable(Uint8Array.from([..."stra\xdfe,b\n1,2"].map((c) => c.charCodeAt(0)))).columns[0]).toBe("straße");
  });
  it("says what is wrong", () => {
    expect(() => csv("")).toThrow(/empty/);
    expect(() => csv("only one\n1")).toThrow(/one column/);
    expect(() => csv("a,b\n")).toThrow(/no rows/);
    expect(() => readTable(Uint8Array.from([0xd0, 0xcf, 0x11]))).toThrow(/xlsx or/);
    expect(() => readTable(Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]))).toThrow(/damaged/);
  });
});

describe("a workbook of Excel", () => {
  // Written by openpyxl through scripts/fixtures-xlsx.py.
  it("gives dates as text, skips a cover page and keeps empty cells in their place", () => {
    const t = xlsx("tracks.xlsx");
    expect(t.sheet).toBe("Data & time");
    expect(t.sheets).toEqual(["Cover", "Data & time", "Other"]);
    expect(t.columns).toEqual(["Nama", "Tanggal", "Jam", "Lintang", "Bujur", "Catatan"]);
    expect(t.rows[0]).toEqual(["Sari <1>", "2026-03-02 00:00:00", "07:15:30", "-7.7956", "110.3695", ""]);
    expect(t.rows[1]).toEqual(["Budi", "2026-03-02 00:00:00", "08:00:00", "-7.8", "110.37", "naïve"]);
    expect(xlsx("tracks.xlsx", "Other").rows).toEqual([["2026-12-31 23:59:59", "5"]]);
    expect(() => xlsx("tracks.xlsx", "Nowhere")).toThrow(/not in the workbook/);
  });
  it("counts days as Excel does", () => {
    expect(fromSerial(46_083.302083333336)).toBe("2026-03-02 07:15:00");
    expect(fromSerial(0.5)).toBe("12:00:00");
    expect(fromSerial(44_621, true)).toBe("2026-03-02 00:00:00");
  });
});

describe("a moment", () => {
  const seven = utc(2026, 3, 2, 7, 15);
  it.each(["2026-03-02 07:15:00", "2026-03-02T07:15", "2026/03/02 07.15", "02/03/2026 07:15", "2.3.2026 7:15", "02-03-26 07:15:00", "2 March 2026 07:15", "02-Mar-2026 07:15:00", "2 Maret 2026 07:15", "20260302071500", "202603020715", "02/03/2026 07:15 AM", "46083.302083333336", "2026-03-02 07:15:00.123"])("on the wall is read from %s", (text) => {
    expect(momentOf(text)).toEqual({ seconds: seven, fixed: false });
  });
  it.each([["2026-03-02T07:15:00Z", 0], ["2026-03-02 07:15:00 +07:00", 7], ["2026-03-02T07:15:00+0700", 7], ["2026-03-02 07:15:00-05", -5]] as const)("with an offset is fixed: %s", (text, hours) => {
    expect(momentOf(text)).toEqual({ seconds: seven - hours * 3600, fixed: true });
  });
  it("since 1970 is known in seconds, milliseconds and microseconds", () => {
    for (const factor of [1, 1e3, 1e6]) expect(momentOf(String(seven * factor))).toEqual({ seconds: seven, fixed: true });
    expect(momentOf("1.7724357E9")!.fixed).toBe(true);
  });
  it.each(["", "home", "31/02/2026 10:00", "2026-13-01 10:00", "2026-03-02 25:00", "12", "-7.79"])("is not made up: %s", (text) => expect(momentOf(text)).toBeNull());
  it("has its month where the other rows show it", () => {
    expect(dateOrder(["03/04/2026", "13/04/2026"])).toBe("DMY");
    expect(dateOrder(["03/04/2026", "04/13/2026"])).toBe("MDY");
    expect(dateOrder(["03/04/2026"])).toBeNull();
    expect(dateOrder(["2026-04-03"])).toBe("DMY");
    expect(momentOf("03/04/2026 10:00", "MDY")!.seconds).toBe(utc(2026, 3, 4, 10));
  });
  it("means another moment in another zone, also when the clocks change", () => {
    const [jakarta, zurich] = [zoneClock("Asia/Jakarta"), zoneClock("Europe/Zurich")];
    expect(jakarta.epoch({ seconds: seven, fixed: false })).toBe(seven - 7 * 3600);
    expect(zurich.epoch({ seconds: utc(2026, 1, 5, 12), fixed: false })).toBe(utc(2026, 1, 5, 11));
    expect(zurich.epoch({ seconds: utc(2026, 7, 5, 12), fixed: false })).toBe(utc(2026, 7, 5, 10));
    expect(zurich.epoch({ seconds: utc(2026, 3, 29, 12), fixed: false })).toBe(utc(2026, 3, 29, 10));
    expect(jakarta.local({ seconds: seven, fixed: true })).toBe(seven + 7 * 3600);
    expect([zoneFor([110.37, -7.79]), zoneFor([115.2, -8.6]), zoneFor([140.7, -2.5]), zoneFor([8.54, 47.37]), zoneFor([103.8, 1.35])]).toEqual(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Europe/Zurich", "Asia/Singapore"]);
  });
});

describe("the columns of a table", () => {
  const roles = (header: string, row: string, kind: "GPS" | "PHONE" | "TOWERS" = "PHONE") => { const t = csv(`${header}\n${row}\n${row}`); const { columns } = guessColumns(t, kind); return Object.fromEntries(Object.entries(columns).map(([r, c]) => [r, t.columns[c]])); };
  it.each([
    ["MSISDN,CallStartTime,LAC_CI,Latitude,Longitude", "62811,2026-03-02 07:15:00,510-1,-7.79,110.36", { person: "MSISDN", time: "CallStartTime", lat: "Latitude", lng: "Longitude", cell: "LAC_CI" }],
    ["id_pengguna,waktu,garis_lintang,garis_bujur", "a1,02/03/2026 07:15,-7.79,110.36", { person: "id_pengguna", time: "waktu", lat: "garis_lintang", lng: "garis_bujur" }],
    ["tanggal,jam,imsi,id_menara", "02/03/2026,07:15:00,5101,T1", { date: "tanggal", clock: "jam", person: "imsi", cell: "id_menara" }],
    ["user_id,timestamp,cell_id", "u,1772435700,c", { person: "user_id", time: "timestamp", cell: "cell_id" }],
    ["uid;date;x;y", "u;2026-03-02 07:15:00;110.36;-7.79", { person: "uid", time: "date", lat: "y", lng: "x" }],
  ])("are found by their names: %s", (header, row, expected) => expect(roles(header, row)).toEqual(expected));
  it("are not taken by name alone", () => {
    // Called latitude, but it holds something else.
    expect(roles("latitude,time,lng", "north,2026-03-02 07:15:00,110.36", "GPS")).toEqual({ time: "time", lng: "lng" });
    expect(roles("site_name,lat,lon", "Tugu,-7.78,110.36", "TOWERS")).toEqual({ cell: "site_name", lat: "lat", lng: "lon" });
  });
  it("that are missing are asked for", () => {
    expect(missing("GPS", { time: 0 })).toMatch(/latitude/);
    expect(missing("GPS", { date: 0, lat: 1, lng: 2 })).toMatch(/clock/);
    expect(missing("PHONE", { time: 0, lat: 1, lng: 2 })).toMatch(/people apart/);
    expect(missing("PHONE", { time: 0, person: 1, cell: 2 })).toBeNull();
    expect(missing("TOWERS", { lat: 1, lng: 2 })).toMatch(/tower/);
  });
});

describe("GPS points in a table", () => {
  it("become the tracks of the people in it", () => {
    const table = readTable(new Uint8Array(readFileSync("public/examples/yogyakarta-simulated.csv")));
    const { people, left, reading } = gpsTable(table, guessColumns(table, "GPS"));
    expect(people.map((p) => p.name).sort()).toEqual(["JOG-01", "JOG-02", "JOG-04"]);
    expect(left).toEqual({ withoutTime: 0, withoutPlace: 0 });
    const track = reading("JOG-01", "JOG-01");
    expect(cityFor(track.fixes)).toBe("JOG");
    // 06:35 in Yogyakarta is 23:35 the day before in Greenwich.
    expect(new Date(track.fixes[0]!.t * 1000).toISOString()).toBe("2026-12-14T23:35:00.000Z");
    expect(track.fixes[0]!.ele).toBe(160);
  });
  it("without a time or a place are counted, and swapped columns are noticed", () => {
    const table = csv("time,lat,lng\n2026-03-02 07:00:00,-7.79,110.36\nsoon,-7.79,110.36\n2026-03-02 07:01:00,0,0\n2026-03-02 07:02:00,,\n2026-03-02 07:03:00,-7.78,110.36");
    const { left, people } = gpsTable(table, guessColumns(table, "GPS"));
    expect([left, people]).toEqual([{ withoutTime: 1, withoutPlace: 2 }, [{ name: "", points: 2 }]]);
    const swapped = csv("time,a,b\n2026-03-02 07:00:00,110.36,-7.79\n2026-03-02 07:01:00,110.36,-7.79");
    expect(() => gpsTable(swapped, { columns: { time: 0, lat: 1, lng: 2 }, order: "DMY", zone: "Asia/Jakarta" })).toThrow(/swapped/);
  });
});
