import modelResults from "../../../research/modes/results.json";
import { toTrack, unpack, type PackedTrajectory } from "../dataset/build";
import generated from "../dataset/generated/trajectories.json";
import type { City, PointMode } from "../dataset/modes";
import { placesOf, routesOf } from "../dataset/source";
import { PLANS } from "../dataset/plan";
import { haversine, type LngLat } from "../geo/coords";
import { compareModes, inferDay, type Day, type FoundMode, type Stay } from "./infer";
import type { Move } from "./modes";

export const worldOf = (city: City) => ({ places: placesOf(city), rails: routesOf(city).filter((r) => r.profile === "tram").map((r) => r.line) });

/** The place in the plan of a simulated day where someone was during a stay that was found, or null when they were only passing. */
export function trueStay(stay: Pick<Stay, "from" | "to">, points: readonly { at: LngLat; mode: PointMode }[], label: string): { key: string; name: string } | null {
  const runs: { from: number; to: number }[] = [];
  points.forEach((p, i) => {
    if (p.mode !== "STAY") return;
    const last = runs.at(-1);
    if (last?.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i });
  });
  const shared = (r: { from: number; to: number }) => Math.min(r.to, stay.to) - Math.max(r.from, stay.from) + 1;
  const best = runs.reduce<{ from: number; to: number } | null>((b, r) => (shared(r) > 0 && (!b || shared(r) > shared(b)) ? r : b), null);
  if (!best) return null;
  const plan = PLANS.find((p) => p.label === label);
  if (!plan) return null;
  const visited = new Set(plan.steps.flatMap((step) => ("stay" in step ? [step.stay] : [])));
  // Whoever takes the tram also waits for it, at one of the stops.
  const rides = plan.steps.some((step) => "go" in step && step.tram);
  const at = points[Math.floor((best.from + best.to) / 2)]!.at;
  const place = placesOf(plan.city).filter((p) => visited.has(p.key) || (rides && p.category === "TRANSIT_HUB")).reduce((a, b) => (haversine(b.at, at) < haversine(a.at, at) ? b : a));
  return { key: place.key, name: place.name };
}
/** Home is right when the simulation had someone at home, whatever the place is called. */
export const stayIsRight = (stay: Stay, truth: { key: string } | null) => truth !== null && (truth.key.startsWith("home-") ? stay.activity === "HOME" : stay.activity !== "HOME" && stay.place?.place.key === truth.key);

export type Check = { stays: { right: number; all: number }; seconds: Record<string, Record<FoundMode, number>>; rightPct: number };
let checked: Check | undefined;
/** How the answers for the ten simulated days compare with what was simulated. Worked out once. */
export function checkSamples(rightFor: (mode: string) => FoundMode): Check {
  if (checked) return checked;
  const stays = { right: 0, all: 0 };
  const seconds: Check["seconds"] = {};
  for (const t of generated as unknown as PackedTrajectory[]) {
    const points = unpack(t);
    const track = toTrack(points);
    const day: Day = inferDay(track, worldOf(t.city));
    const marked = points.map((p) => ({ at: [p.lng, p.lat] as LngLat, mode: p.mode }));
    for (const e of day.events) {
      if (e.kind !== "STAY") continue;
      stays.all++;
      if (stayIsRight(e, trueStay(e, marked, t.label))) stays.right++;
    }
    for (const [mode, row] of Object.entries(compareModes(points.map((p) => p.mode), day.modes, track.map((p) => p.t)))) {
      seconds[mode] ??= { WALK: 0, BIKE: 0, RAIL_TRANSIT: 0, CAR: 0 };
      for (const [answer, s] of Object.entries(row) as [FoundMode, number][]) seconds[mode][answer] += s;
    }
  }
  const all = Object.values(seconds).reduce((sum, row) => sum + Object.values(row).reduce((a, b) => a + b, 0), 0);
  const right = Object.entries(seconds).reduce((sum, [mode, row]) => sum + row[rightFor(mode)], 0);
  return (checked = { stays, seconds, rightPct: (100 * right) / all });
}

/** The held-out test on labelled Geolife people, written by research/modes/evaluate.py. */
export type HeldOut = { mean: number; ci: number[]; hours: number[][]; recall: Record<Move, { mean: number; ci: number[]; people: number }> };
export const MODE_TEST = modelResults as unknown as { designPeople: number; people: number; thresholds: number[]; methods: Record<"MODEL" | "NO_MEMORY" | "THRESHOLDS", HeldOut>; tests: Record<"NO_MEMORY" | "THRESHOLDS", { holm: number; better: number; worse: number }> };
