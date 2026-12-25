import { whereAt, type CubePath } from "../charts/cube";
import { haversine, type LngLat } from "../geo/coords";

/** People at the same place at the same time: a bundle, as Hägerstrand called it. Paths here are in degrees, not in metres. */
export type Meeting = { who: string[]; from: number; to: number; /** Where they were, every five minutes. */ path: [lng: number, lat: number, seconds: number][] };

const STEP = 60;
const KEEP = 300;

/**
 * Looks at every minute of the day. Whoever is within some metres of somebody else belongs to one group with them, also through
 * a third person. A meeting lasts for as long as the same people stay together.
 */
export function findMeetings(paths: readonly CubePath[], { metres, least }: { metres: number; /** seconds */ least: number }): Meeting[] {
  if (paths.length < 2) return [];
  const start = Math.ceil(Math.min(...paths.map((p) => p.points[0]![2])) / STEP) * STEP;
  const end = Math.max(...paths.map((p) => p.points.at(-1)![2]));
  const open = new Map<string, Meeting>();
  const done: Meeting[] = [];
  for (let t = start; t <= end; t += STEP) {
    const here = paths.flatMap((p) => {
      const at = whereAt(p, t);
      return at ? [{ label: p.label, at: [at[0], at[1]] as LngLat }] : [];
    });
    const group = here.map((_, i) => i);
    const root = (i: number): number => (group[i] === i ? i : root(group[i]!));
    for (let i = 0; i < here.length; i++) for (let j = 0; j < i; j++) if (haversine(here[i]!.at, here[j]!.at) <= metres) group[root(i)] = root(j);
    const now = new Set<string>();
    for (const r of new Set(here.map((_, i) => root(i)))) {
      const members = here.filter((_, i) => root(i) === r);
      if (members.length < 2) continue;
      const who = members.map((m) => m.label).sort();
      const key = who.join();
      const at = [members.reduce((s, m) => s + m.at[0], 0) / members.length, members.reduce((s, m) => s + m.at[1], 0) / members.length] as const;
      now.add(key);
      const meeting = open.get(key);
      if (!meeting) open.set(key, { who, from: t, to: t, path: [[...at, t]] });
      else {
        meeting.to = t;
        if (t - meeting.path.at(-1)![2] >= KEEP) meeting.path.push([...at, t]);
      }
    }
    for (const [key, meeting] of open) {
      if (now.has(key)) continue;
      done.push(meeting);
      open.delete(key);
    }
  }
  return [...done, ...open.values()].filter((m) => m.to - m.from >= least)
    .map((m) => ({ ...m, path: m.path.at(-1)![2] === m.to ? m.path : [...m.path, [m.path.at(-1)![0], m.path.at(-1)![1], m.to] as [number, number, number]] }))
    .sort((a, b) => a.from - b.from || a.who.join().localeCompare(b.who.join()));
}
