/** Which of 03/04/2026 is the month. */
export type DateOrder = "DMY" | "MDY";
/** Seconds: since 1970 if the text says so (`fixed`), else as the clock on the wall shows them, counted as if it were UTC. */
type Moment = { seconds: number; fixed: boolean };

const MONTHS = ["jan", "feb", "mar", "apr", "may|mei", "jun", "jul", "aug|agu|agt", "sep", "oct|okt", "nov", "dec|des"].map((m) => new RegExp(`^(${m})`, "i"));
const DATE = /^(\d{1,4})[-/. ](\d{1,2}|[a-z]{3,9})\.?[-/. ](\d{1,4})/i;
const CLOCK = /(?:^|[T\s,])(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:[.,]\d+)?)?\s*([ap]\.?m\.?)?\s*(Z|UTC|GMT)?\s*([+-]\d{1,2}(?::?\d{2})?)?\s*$/i;
const [EARLIEST, LATEST] = [Date.UTC(1990, 0, 1) / 1000, Date.UTC(2100, 0, 1) / 1000];
const inRange = (seconds: number) => seconds >= EARLIEST && seconds < LATEST;

/** The order of day and month in a column: a number above 12 gives it away. Null when none does. */
export function dateOrder(samples: readonly string[]): DateOrder | null {
  let ambiguous = false;
  for (const text of samples) {
    const m = DATE.exec(text.trim());
    if (!m || m[1]!.length === 4 || !/^\d+$/.test(m[2]!)) continue;
    if (Number(m[1]) > 12) return "DMY";
    if (Number(m[2]) > 12) return "MDY";
    ambiguous = true;
  }
  return ambiguous ? null : "DMY";
}

/** Reads a moment in nearly every way a phone company, a logger or Excel writes one. */
export function momentOf(raw: string, order: DateOrder = "DMY"): Moment | null {
  const text = raw.trim();
  if (/^[+]?\d+([.,]\d+)?(e[+]?\d+)?$/i.test(text)) {
    const digits = text.replace(/[.,].*$/, "");
    // 20260302071500 and 202603020715
    if (/^(19|20)\d{10}(\d\d)?$/.test(digits)) return wall(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)), Number(digits.slice(8, 10)), Number(digits.slice(10, 12)), Number(digits.slice(12) || 0));
    if (/^(19|20)\d{6}$/.test(text)) return wall(Number(digits.slice(0, 4)), Number(digits.slice(4, 6)), Number(digits.slice(6, 8)), 0, 0, 0);
    const n = Number(text.replace(",", "."));
    if (n > 30_000 && n < 73_051) return { seconds: Math.round((n - 25_569) * 86_400), fixed: false };
    for (const unit of [1, 1e3, 1e6, 1e9]) if (inRange(n / unit)) return { seconds: n / unit, fixed: true };
    return null;
  }
  const date = DATE.exec(text);
  if (!date) return null;
  const [, a, b, c] = date as unknown as [string, string, string, string];
  const named = MONTHS.findIndex((m) => m.test(b)) + 1;
  if (!/^\d+$/.test(b) && named === 0) return null;
  const [year, month, day] = a.length === 4 ? [a, named || b, c] : [c, named || (order === "DMY" ? b : a), !named && order === "MDY" ? b : a];
  const full = Number(year) < 100 ? 2000 + Number(year) : Number(year);
  const rest = text.slice(date[0].length);
  if (!rest.trim()) return wall(full, Number(month), Number(day), 0, 0, 0);
  const clock = clockOf(rest);
  if (!clock) return null;
  const at = wall(full, Number(month), Number(day), clock.hour, clock.minute, clock.second);
  return at && clock.offset !== null ? { seconds: at.seconds - clock.offset, fixed: true } : at;
}

export function clockOf(text: string): { hour: number; minute: number; second: number; offset: number | null } | null {
  const m = CLOCK.exec(text);
  if (!m) return /^\s*\d{5,6}\s*$/.test(text) ? clockOf(text.trim().padStart(6, "0").replace(/(..)(..)(..)/, "$1:$2:$3")) : null;
  const [, h, min, s, half, utc, off] = m;
  let hour = Number(h);
  if (half) hour = (hour % 12) + (/^p/i.test(half) ? 12 : 0);
  const [minute, second] = [Number(min), Number(s ?? 0)];
  if (hour > 23 || minute > 59 || second > 60) return null;
  let offset: number | null = utc ? 0 : null;
  if (off) {
    const digits = off.slice(1).replace(":", "").padStart(2, "0");
    offset = (off[0] === "-" ? -1 : 1) * (Number(digits.length > 2 ? digits.slice(0, -2) : digits) * 3600 + Number(digits.length > 2 ? digits.slice(-2) : 0) * 60);
  }
  return { hour, minute, second, offset };
}

function wall(year: number, month: number, day: number, hour: number, minute: number, second: number): Moment | null {
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  // 31 February becomes March, and then it was no date.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || !inRange(date.getTime() / 1000)) return null;
  return { seconds: date.getTime() / 1000, fixed: false };
}

/** A time zone that answers quickly: its offset is asked for once per quarter of an hour. */
export function zoneClock(zone: string) {
  const format = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const known = new Map<number, number>();
  const offset = (epoch: number) => {
    const key = Math.floor(epoch / 900);
    let found = known.get(key);
    if (found === undefined) {
      const p = Object.fromEntries(format.formatToParts(new Date(key * 900_000)).map((x) => [x.type, Number(x.value)]));
      found = Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) / 1000 - key * 900;
      known.set(key, found);
    }
    return found;
  };
  const toEpoch = (local: number) => {
    const first = local - offset(local);
    return local - offset(first);
  };
  return {
    epoch: (m: Moment) => (m.fixed ? m.seconds : toEpoch(m.seconds)),
    /** What the clock on the wall shows, as seconds counted as if it were UTC. */ local: (m: Moment) => (m.fixed ? m.seconds + offset(m.seconds) : m.seconds),
  };
}

/** Where the difference matters most for this site, and what a table without an offset is likely to mean. */
export const ZONES = [["Asia/Jakarta", "Jakarta, Yogyakarta (WIB)"], ["Asia/Makassar", "Makassar, Bali (WITA)"], ["Asia/Jayapura", "Jayapura (WIT)"], ["Asia/Singapore", "Singapore"], ["Europe/Zurich", "Zurich"], ["Europe/London", "London"], ["America/New_York", "New York"], ["UTC", "UTC"]] as const;
export type Zone = (typeof ZONES)[number][0];
export const zoneFor = ([lng, lat]: readonly [number, number]): Zone => {
  if (lat > -12 && lat < 8 && lng > 94 && lng < 142) return lng < 114.5 ? (lng > 103.55 && lng < 104.1 && lat > 1.2 && lat < 1.5 ? "Asia/Singapore" : "Asia/Jakarta") : lng < 128 ? "Asia/Makassar" : "Asia/Jayapura";
  if (lat > 45 && lat < 55 && lng > 2.5 && lng < 20) return "Europe/Zurich";
  if (lat > 49 && lat < 61 && lng > -9 && lng <= 2.5) return "Europe/London";
  if (lat > 25 && lat < 47 && lng > -83 && lng < -67) return "America/New_York";
  return "UTC";
};
