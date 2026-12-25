import { kilometres } from "../format";
import { closestOnSegment, haversine, insidePolygon, type LngLat } from "../geo/coords";
import { position, type Detail, type Pick as Picking, type SourceKind } from "../traces/detail";
import { formatCount, plural } from "../utils";
import { NEAR_M } from "./places";

export type RecordKind = Extract<SourceKind, "CDR" | "MPD">;
/** With this many records on a usual day, the network must have heard from the phone by itself. */
export const MPD_FROM = 24;
/** What a file probably holds. It carries no label that says so, and the person can correct it. */
export const kindOf = (eventsPerDay: number): RecordKind => (eventsPerDay >= MPD_FROM ? "MPD" : "CDR");
export const KIND_NAME: Record<RecordKind, string> = { CDR: "Call detail records", MPD: "Mobile positioning data" };

const stamp = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
type Scene = {
  towers: { at: LngLat; records: number; people: number }[]; squares: { ring: LngLat[]; at: LngLat; people: number }[]; flows: { line: LngLat[]; metres: number; trips: number; people: number }[];
  way: { t: number; at: LngLat; seen: boolean }[]; home: LngLat | null; work: LngLat | null;
};
export type About = { kind: RecordKind; example: boolean; person: string; fill: string; km: string; /** Fewer people than this are not counted out. */ least: number; colors: { flow: string; square: string; home: string; work: string; elsewhere: string } };

const originOf = ({ kind, example }: Pick<About, "kind" | "example">) => (example ? `Simulated ${KIND_NAME[kind].toLowerCase()}, no real person.` : `${KIND_NAME[kind]} from your file, which stays in this browser.`);

/** The card of one hour of one person, for the map and for the table of days. */
export function hourCards(scene: Pick<Scene, "way" | "home" | "work">, about: Pick<About, "kind" | "example" | "person" | "fill" | "colors">): (i: number) => Detail {
  const { kind, person, fill, colors } = about;
  const from = originOf(about);
  const hour = (i: number): Detail => {
    const w = scene.way[i]!;
    const place = scene.home && haversine(w.at, scene.home) <= NEAR_M ? "HOME" : scene.work && haversine(w.at, scene.work) <= NEAR_M ? "WORK" : "ELSEWHERE";
    const moved = i > 0 ? haversine(scene.way[i - 1]!.at, w.at) : null;
    return {
      at: w.at, title: person, moment: { label: person, t: w.t }, about: w.seen ? "Seen by the network" : "Worked out, not seen", head: stamp.format(w.t * 1000), text: place === "HOME" ? "At home" : place === "WORK" ? "At work" : "Somewhere else", mark: { color: place === "HOME" ? colors.home : place === "WORK" ? colors.work : colors.elsewhere },
      facts: [...(moved === null ? [] : [["From the hour before", moved < 1 ? "Did not move" : kilometres(moved)] as const]), ...(w.seen ? [] : [["Filled in with", fill] as const]), ["Position", position(w.at)]],
      source: { kind, text: w.seen ? `${from} A record within half an hour.` : `Not in the file: worked out from the records around it.` },
      step: `Hour ${formatCount(i + 1)} of ${formatCount(scene.way.length)}`, ...(i > 0 && { before: () => hour(i - 1) }), ...(i < scene.way.length - 1 && { after: () => hour(i + 1) }),
    };
  };
  return hour;
}

/** What lies under a click on the map of phone records. Never says how few people a number stands for. */
export function pickPhone(scene: Scene, about: About): Picking {
  const { kind, person, km, least, colors } = about;
  const from = originOf(about);
  const few = (n: number) => (n < least ? `Fewer than ${least}` : formatCount(n));
  const tower = (t: Scene["towers"][number]): Detail => ({
    at: t.at, title: "Tower", head: plural(t.records, "record"), mark: { color: "var(--color-ink)" },
    facts: [["People", few(t.people)], ...(t.people >= least ? [["Records for each", (t.records / t.people).toFixed(1)] as const] : []), ["Position", position(t.at)]],
    source: { kind, text: `${from} The place is that of the tower, not of a phone.` },
  });
  const hour = hourCards(scene, about);
  const anchor = (at: LngLat, name: "Home" | "Work"): Detail => ({
    at, title: person, head: name, mark: { color: name === "Home" ? colors.home : colors.work }, facts: [["Rule", name === "Home" ? "Tower of the most nights, 22:00 to 6:00" : "Tower of the most weekdays, 9:00 to 17:00"], ["Position", position(at)]],
    source: { kind, text: `${from} Named by a rule, which can be wrong.` },
  });
  return (at, within) => {
    for (const [place, name] of [[scene.home, "Home"], [scene.work, "Work"]] as const) if (place && haversine(place, at) <= within * 1.3) return anchor(place, name);
    let way: [i: number, d: number] = [0, Infinity];
    for (let i = 1; i < scene.way.length; i++) { const { f, distance } = closestOnSegment(at, scene.way[i - 1]!.at, scene.way[i]!.at); if (distance < way[1]) way = [f > 0.5 ? i : i - 1, distance]; }
    if (way[1] <= within) return hour(way[0]);
    let flow: [f: Scene["flows"][number] | null, d: number] = [null, Infinity];
    for (const f of scene.flows) for (let i = 1; i < f.line.length; i++) { const { distance } = closestOnSegment(at, f.line[i - 1]!, f.line[i]!); if (distance < flow[1]) flow = [f, distance]; }
    if (flow[0] && flow[1] <= within) {
      const f = flow[0];
      return { at: f.line[f.line.length >> 1]!, title: "Flow", about: `From one square of ${km} km to another`, head: plural(f.trips, "trip"), mark: { color: colors.flow }, line: f.line, facts: [["People", few(f.people)], ["Trips for each", (f.trips / f.people).toFixed(1)], ["As the crow flies", kilometres(f.metres)]], source: { kind, text: `${from} A trip lies between two stays of ten minutes or more.` } };
    }
    // Beside flows, squares or a way, the towers are only the background and have to be hit exactly.
    const near = scene.towers.map((t) => [t, haversine(t.at, at)] as const).filter(([, d]) => d <= within * (scene.squares.length + scene.flows.length + scene.way.length > 0 ? 0.35 : 1)).sort((a, b) => a[1] - b[1])[0];
    if (near) return tower(near[0]);
    const square = scene.squares.find((s) => insidePolygon(at, s.ring));
    return square ? { at: square.at, title: "Homes", about: `Square of ${km} km`, head: plural(square.people, "person", "people"), mark: { color: colors.square }, line: square.ring, facts: [["Middle", position(square.at)]], source: { kind, text: `${from} A home is the tower of the most nights.` } } : null;
  };
}
