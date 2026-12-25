import { CITY_NAME } from "../format";
import { DRAWS, MEASURES, UNKNOWNS, type Estimate, type Measure, type Result, type Setup } from "./model";
import { FACTS, SOURCES, TRAVEL, type Travel } from "./sources";

export const MEASURE_NAME: Record<Measure, string> = { ZONE: "Car-free campus", TRANSIT: "Cheaper, more frequent public transport", BIKE: "Protected cycle lane" };
export const TRAVEL_NAME: Record<Travel, string> = { CAR: "Car", MOTO: "Motorcycle", PT: "Public transport", BIKE: "Bicycle", WALK: "On foot" };

const minus = (text: string) => text.replace("-", "−");
const digits = (n: number) => (Math.abs(n) < 9.95 ? 1 : 0);
const plain = (n: number, d: number) => minus(new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(n) < 0.5 * 10 ** -d ? 0 : n));
/** As many digits as the uncertainty leaves meaningful: whole numbers, and one digit below ten. */
export const amount = (n: number) => plain(n, digits(n));
export const change = (n: number) => (n > 0 && amount(n) !== "0.0" ? `+${amount(n)}` : amount(n));
export const spread = (e: Estimate, show: (n: number) => string = change) => `${show(e.low)} to ${show(e.high)}`;
export const share = (n: number) => `${plain(100 * n, 1)}%`;
/** Percentage points. */
export const points = (n: number) => (n > 0.0005 ? `+${plain(100 * n, 1)}` : plain(100 * n, 1));

/** What stands out in a result, in words. Every sentence is a rule over the numbers, so it can never say something else than they do. */
export function readings(s: Setup, r: Result): string[] {
  const facts = FACTS[s.city];
  const active = MEASURES.filter((m) => s.on[m]);
  if (active.length === 0) return ["No measure is chosen, so nothing changes."];
  const found: string[] = [];
  if (r.better > 0.05 && r.better < 0.95) found.push(`Whether this saves CO2 at all is open: it does in ${Math.round(100 * r.better)} of 100 draws.`);
  else if (r.better <= 0.05) found.push("This makes more CO2 than it saves.");
  const planned = 1 + (s.on.TRANSIT ? s.service / 100 : 0);
  if (r.after.service.mean > planned * 1.05) found.push(`The new passengers do not fit. It would take about ${plain(r.after.service.mean, 1)} times the vehicles of today, and their CO2 is counted here.`);
  if (s.on.TRANSIT && s.service > 0) {
    const cost = (s.trips * s.km * facts.split.PT * (s.service / 100) * ((facts.grams.PT[0] + facts.grams.PT[1]) / 2)) / 1000;
    if (cost > 0.5 * Math.abs(r.parts.TRANSIT.mean)) found.push(`${s.service}% more departures make about ${amount(cost)} kg of CO2 a day themselves. The new riders have to save that first.`);
  }
  const few = ([["TRANSIT", "PT", "used public transport"], ["BIKE", "BIKE", "cycled"]] as const).filter(([measure, mode]) => s.on[measure] && facts.split[mode] < 0.02);
  if (few.length > 0) found.push(`Of the people counted in ${CITY_NAME[s.city]}, only ${few.map(([, mode, did]) => `${share(facts.split[mode])} ${did}`).join(" and ")}. Growth of almost nothing stays small, and these studies cannot say what a whole new network would do.`);
  if (active.length > 1) {
    const first = active.reduce((a, b) => (r.parts[b].mean < r.parts[a].mean ? b : a));
    if (r.change.mean < 0 && r.parts[first].mean / r.change.mean > 0.6) found.push(`${MEASURE_NAME[first]} does most of it.`);
  }
  return found;
}

const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
export function toCsv(s: Setup, r: Result): string {
  const row = (name: string, unit: string, e: Estimate) => [name, unit, e.mean, e.low, e.high].map((v) => (typeof v === "number" ? Number(v.toPrecision(6)) : v));
  const rows = [
    ["quantity", "unit", "mean", "p05", "p95"],
    row("CO2 today", "kg/day", r.today.kg), row("CO2 after", "kg/day", r.after.kg), row("Change", "kg/day", r.change), row("Change", "percent", r.percent), row("Change", "t/year", r.tonnes),
    ...MEASURES.filter((m) => s.on[m]).map((m) => row(`Part of: ${MEASURE_NAME[m]}`, "kg/day", r.parts[m])),
    ...TRAVEL.filter((t) => r.today.trips[t] > 0 || r.after.trips[t].mean > 0).flatMap((t) => [["Trips today: " + TRAVEL_NAME[t], "share of today's trips", Number(r.today.trips[t].toPrecision(6)), "", ""], row("Trips after: " + TRAVEL_NAME[t], "share of today's trips", r.after.trips[t])]),
    [], ["setup", "", "value"], ["City", "", CITY_NAME[s.city]], ["Measures", "", MEASURES.filter((m) => s.on[m]).map((m) => MEASURE_NAME[m]).join("; ") || "none"], ["Fare", "percent off", s.fare], ["Departures", "percent more", s.service], ["Horizon", "", s.horizon === "FIRST_YEAR" ? "first year" : "long run"], ["Trips", "per day", s.trips], ["Trip length", "km", s.km], ["Days", "per year", s.days], ["Draws", "", DRAWS],
    [], ["assumption", "unit", "low", "high", "sources"], ...UNKNOWNS.map((u) => [u.name, u.unit, ...u.range(s).map((v) => Number(v.toPrecision(4))), u.sources.map((k) => `${SOURCES[k].short}: ${SOURCES[k].url}`).join(" | ")]),
  ];
  return rows.map((line) => line.map(cell).join(",")).join("\n") + "\n";
}
