import { strFromU8, unzipSync } from "fflate";
import { fail, ImportError } from "./error";

/** A sheet of text. Every row is as long as the header, and dates of Excel are written out as "2026-03-02 07:15:00". */
export type Table = { columns: string[]; rows: string[][]; /** Rows the file has beyond the limit. */ cut: number; sheets: string[]; sheet: string | null };
export const TABLE_LIMITS = { fileBytes: 60_000_000, rows: 500_000, columns: 60, unpackedBytes: 500_000_000 } as const;

export function readTable(bytes: Uint8Array, sheet?: string): Table {
  if (bytes.length === 0) fail("This file is empty.");
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return fromXlsx(bytes, sheet);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) fail("This is an old Excel file (.xls), or one with a password. Save it again as .xlsx or .csv.");
  return { ...withHeader(fromCsv(decode(bytes))), sheets: [], sheet: null };
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

type Raw = { rows: string[][]; cut: number };

/** Commas, semicolons, tabs or bars, with quotes where a value holds one of them. */
function fromCsv(text: string): Raw {
  let from = 0;
  let separator = /^sep=(.)\r?\n/i.exec(text)?.[1];
  if (separator) from = text.indexOf("\n") + 1;
  separator ??= separatorOf(text.slice(0, 20_000));
  const rows: string[][] = [];
  let [row, cut]: [string[], number] = [[], 0];
  const end = () => {
    if (row.some((v) => v !== "")) {
      if (rows.length <= TABLE_LIMITS.rows) rows.push(row);
      else cut++;
    }
    row = [];
  };
  for (let i = from; i <= text.length; ) {
    let value: string;
    if (text[i] === '"') {
      value = "";
      for (i++; ; ) {
        const close = text.indexOf('"', i);
        if (close < 0) fail("This file is damaged: a quotation mark is never closed.");
        value += text.slice(i, close);
        i = close + 1;
        if (text[i] !== '"') break;
        value += '"';
        i++;
      }
      // Whatever stands between the closing quote and the next separator belongs to nobody.
      while (i < text.length && text[i] !== separator && text[i] !== "\n" && text[i] !== "\r") i++;
    } else {
      const start = i;
      while (i < text.length && text[i] !== separator && text[i] !== "\n" && text[i] !== "\r") i++;
      value = text.slice(start, i);
    }
    row.push(value.trim());
    if (i >= text.length) { end(); break; }
    if (text[i] === separator) { i++; continue; }
    i += text[i] === "\r" && text[i + 1] === "\n" ? 2 : 1;
    end();
  }
  return { rows, cut };
}

/** The one that cuts the first lines into the same number of parts, and into the most. */
function separatorOf(text: string): string {
  const lines = text.replace(/"(?:[^"]|"")*"/g, "").split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 25);
  if (lines.length > 2) lines.pop();
  const scored = [",", ";", "\t", "|"].map((s) => {
    const counts = lines.map((l) => l.split(s).length - 1);
    const usual = counts[Math.floor(counts.length / 2)] ?? 0;
    return { s, score: usual === 0 ? 0 : (counts.filter((c) => c === usual).length / counts.length) * 100 + usual };
  });
  return scored.reduce((a, b) => (b.score > a.score ? b : a)).s;
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex: string, dec: string, name: string) => (hex || dec ? String.fromCodePoint(Math.min(0x10ffff, parseInt(hex || dec, hex ? 16 : 10))) : (ENTITY[name] ?? all)));
const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
const texts = (xml: string) => plain([...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(""));

/** The numbers of formats that Excel shows as a date or a time, without a list of them in the file. */
const isDateFormat = (id: number, code?: string) => (code === undefined ? (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58) : /[ymdhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")));

/** An XLSX file is a ZIP archive of XML files. Only the text of one sheet is needed, so this reads that and nothing else. */
function fromXlsx(bytes: Uint8Array, wanted?: string): Table {
  let size = 0;
  let parts: Record<string, Uint8Array>;
  const open = (filter: (name: string) => boolean) => unzipSync(bytes, { filter: (f) => {
    if (!filter(f.name)) return false;
    size += f.originalSize;
    if (size > TABLE_LIMITS.unpackedBytes) fail("This workbook is too large to be opened in a browser. Save the sheet as CSV, or cut it into parts.");
    return true;
  } });
  try {
    parts = open((n) => /^xl\/(workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels)$/i.test(n));
  } catch (error) {
    if (error instanceof ImportError) throw error;
    return fail("This file is damaged, or it is a ZIP archive and not an Excel workbook.");
  }
  const read = (name: string) => (parts[name] ? strFromU8(parts[name]) : "");
  const workbook = read("xl/workbook.xml");
  if (!workbook) fail("This is a ZIP archive and not an Excel workbook. Take the table out of it first.");
  const target = new Map([...read("xl/_rels/workbook.xml.rels").matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)].map((m) => [attribute(m[1]!, "Id"), attribute(m[1]!, "Target")]));
  const sheets = [...workbook.matchAll(/<(?:\w+:)?sheet\b([^>]*)>/g)].map((m) => ({ name: plain(attribute(m[1]!, "name") ?? "Sheet"), file: target.get(attribute(m[1]!, "(?:\\w+:)?id")) }))
    .flatMap((s) => (s.file && /worksheets\//.test(s.file) ? [{ name: s.name, file: s.file.startsWith("/") ? s.file.slice(1) : `xl/${s.file}` }] : []));
  if (sheets.length === 0) fail("This workbook has no sheet with a table.");
  const strings = [...read("xl/sharedStrings.xml").matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => texts(m[1] ?? ""));
  const styles = read("xl/styles.xml");
  const formats = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\b([^>]*)>/g)].map((m) => [Number(attribute(m[1]!, "numFmtId")), plain(attribute(m[1]!, "formatCode") ?? "")]));
  const cellFormats = /<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] ?? "";
  const dated = [...cellFormats.matchAll(/<(?:\w+:)?xf\b([^>]*)>/g)].map((m) => { const id = Number(attribute(m[1]!, "numFmtId") ?? 0); return isDateFormat(id, formats.get(id)); });
  const from1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904="(1|true)"/.test(workbook);

  const load = (sheet: { name: string; file: string }): Raw => {
    const xml = strFromU8(open((n) => n === sheet.file)[sheet.file] ?? new Uint8Array());
    const rows: string[][] = [];
    let cut = 0;
    for (const [, body = ""] of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      if (rows.length > TABLE_LIMITS.rows) { cut++; continue; }
      const row: string[] = [];
      for (const [, tag = "", inner = ""] of body.matchAll(/<(?:\w+:)?c\b((?:[^>"/]|"[^"]*")*)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const place = attribute(tag, "r");
        const column = place ? columnOf(place) : row.length;
        if (column >= TABLE_LIMITS.columns) continue;
        const type = attribute(tag, "t");
        const value = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
        while (row.length < column) row.push("");
        row[column] = (type === "s" ? (strings[Number(value)] ?? "") : type === "inlineStr" ? texts(inner) : value === undefined || type === "e" ? "" : type === "str" || type === "d" ? plain(value) : dated[Number(attribute(tag, "s") ?? 0)] ? fromSerial(Number(value), from1904) : value).trim();
      }
      if (row.some((v) => v !== "")) rows.push(row);
    }
    return { rows, cut };
  };
  if (wanted) {
    const sheet = sheets.find((s) => s.name === wanted) ?? fail("This sheet is not in the workbook.");
    return { ...withHeader(load(sheet)), sheets: sheets.map((s) => s.name), sheet: sheet.name };
  }
  // The first sheet is sometimes a cover page.
  for (const sheet of sheets) {
    const raw = load(sheet);
    if (raw.rows.length > 1 && raw.rows.some((r) => r.length > 1)) return { ...withHeader(raw), sheets: sheets.map((s) => s.name), sheet: sheet.name };
  }
  return fail("No sheet of this workbook holds a table with several columns.");
}

const columnOf = (place: string) => {
  let n = 0;
  for (const c of place) {
    const v = c.charCodeAt(0) - 64;
    if (v < 1 || v > 26) break;
    n = n * 26 + v;
  }
  return n - 1;
};

/** Days since 1899-12-30, or since 1904-01-01 on old Macs, as the clock on the wall shows them. Below one it is only a time. */
export function fromSerial(serial: number, from1904 = false): string {
  if (!Number.isFinite(serial)) return "";
  const text = new Date(Math.round((serial - (from1904 ? 24_107 : 25_569)) * 86_400) * 1000).toISOString();
  return serial < 1 && !from1904 ? text.slice(11, 19) : `${text.slice(0, 10)} ${text.slice(11, 19)}`;
}

/** Tables from a phone company sometimes begin with the data itself. */
function withHeader({ rows, cut }: Raw): Pick<Table, "columns" | "rows" | "cut"> {
  if (rows.length === 0) fail("There is no table in this file.");
  const width = Math.min(TABLE_LIMITS.columns, rows.slice(0, 200).reduce((most, r) => Math.max(most, r.length), 0));
  if (width < 2) fail("This file has only one column. A table needs at least a time and a place in columns of their own.");
  const isValue = (v: string) => /^[-+]?\d+([.,]\d+)?$/.test(v) || /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(v);
  const headless = rows[0]!.some(isValue);
  const names = headless ? [] : rows[0]!;
  const seen = new Map<string, number>();
  const columns = Array.from({ length: width }, (_, i) => {
    const name = names[i]?.slice(0, 60) || `Column ${i + 1}`;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count > 1 ? `${name} (${count})` : name;
  });
  const body = headless ? rows : rows.slice(1);
  if (body.length === 0) fail("This table has a header and no rows.");
  for (const row of body) while (row.length < width) row.push("");
  const over = Math.max(0, body.length - TABLE_LIMITS.rows);
  return { columns, rows: over ? body.slice(0, TABLE_LIMITS.rows) : body, cut: cut + over };
}
