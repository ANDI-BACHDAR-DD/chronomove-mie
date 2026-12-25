import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DayExplorer, type Entry, type TrueRun } from "@/components/semantics/day-explorer";
import { ModeTest } from "@/components/semantics/mode-test";
import { Ways, type WayView } from "@/components/semantics/ways";
import { TrackPicker } from "@/components/track-picker";
import { aiReady } from "@/lib/ai/model";
import { requireMember } from "@/lib/auth";
import { secondsOfDay } from "@/lib/charts/cube";
import { thin } from "@/lib/charts/plan";
import { toTrack } from "@/lib/dataset/build";
import { MODE_NAME, type Mode, type PointMode } from "@/lib/dataset/modes";
import { routesOf } from "@/lib/dataset/source";
import { offsetOf } from "@/lib/format";
import { stayIsRight, trueStay, worldOf } from "@/lib/semantics/check";
import { inferDay, rightFor } from "@/lib/semantics/infer";
import { sentence, waysOf } from "@/lib/wayfinding/facts";
import { placesOfStays } from "@/lib/spacetime/people";
import { traceOfDay } from "@/lib/traces/build";
import { labChoices, viewLab } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Activities" };

export default async function SemanticsPage({ searchParams }: PageProps<"/dashboard/semantics">) {
  const { t } = await searchParams;
  const { user } = await requireMember("/dashboard/semantics");
  const choices = await labChoices(user);
  const wanted = t === undefined ? choices[0]?.id : z.uuid().safeParse(t).data;
  const chosen = choices.find((c) => c.id === wanted);
  const found = chosen && (await viewLab(user, chosen.id));
  if (!found) notFound();

  const track = toTrack(found.points);
  const world = worldOf(found.city);
  const day = inferDay(track, world);
  const line = track.map((p) => p.at);
  const trace = traceOfDay(found.city, found, { modes: day.modes, stays: placesOfStays(day.events), every: 2 });
  const streets = routesOf(found.city).map((r) => r.line);
  const midnight = secondsOfDay(found.points[0]!.timestamp, offsetOf(found.city, new Date(found.points[0]!.timestamp))) - track[0]!.t;
  const at = (i: number) => track[Math.min(track.length - 1, i)]!.t + midnight;
  const marked = found.points.map((p, i) => ({ at: line[i]!, mode: p.mode }));

  const entries = day.events.map((e): Entry => {
    // An event lasts until the next one begins.
    const times = { starts: at(e.from), ends: at(e.to + 1) };
    if (!found.simulated) return { ...e, ...times, right: null, truth: null };
    if (e.kind === "STAY") {
      const truth = trueStay(e, marked, found.label);
      return { ...e, ...times, right: stayIsRight(e, truth), truth: truth?.name ?? "only passing through" };
    }
    const count = new Map<PointMode, number>();
    for (const p of marked.slice(e.from, e.to + 1)) if (p.mode !== "STAY") count.set(p.mode, (count.get(p.mode) ?? 0) + 1);
    const mode = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { ...e, ...times, right: mode === null ? null : rightFor(mode as Mode) === e.mode, truth: mode && MODE_NAME[mode].toLowerCase() };
  });
  const truth: TrueRun[] = [];
  if (found.simulated) marked.forEach((p, i) => {
    const last = truth.at(-1);
    if (last?.mode === p.mode) last.ends = at(i + 1);
    else truth.push({ mode: p.mode, starts: at(i), ends: at(i + 1) });
  });
  const [from, to] = [Math.floor(at(0) / 3600) * 3600, Math.max(Math.ceil(at(track.length) / 3600), Math.floor(at(0) / 3600) + 1) * 3600];

  const ways = waysOf(day, track, world.places).map((w): WayView => {
    const name = (place: string | null) => place ?? "an unknown place";
    const [first, last] = [w.steps[0]!, w.steps.at(-1)!];
    return {
      title: `${name(first.place).replace(/^./, (c) => c.toUpperCase())} to ${name(last.place)}`, metres: w.metres, minutes: w.minutes, turns: w.turns, landmarks: w.landmarks,
      steps: w.steps.map((s) => ({ ...s, text: sentence(s) })), runs: w.legs.map((l) => ({ mode: l.mode, line: thin(line.slice(Math.max(0, l.from - 1), l.to + 2), 8) })),
    };
  });

  return (
    <div className="space-y-10">
      <PageHeader title="Activities" controls={<TrackPicker choices={choices} chosen={chosen} path="/dashboard/semantics" />}>What someone did all day and how they travelled, read from nothing but positions and times.{found.simulated && " What the simulation really did stands below it."}</PageHeader>
      <DayExplorer key={found.id} entries={entries} line={line} streets={streets} places={world.places.map(({ name, category, at, salience }) => ({ name, category, at, salience }))} trace={trace} truth={found.simulated ? truth : null} from={from} to={to} />
      {ways.length > 0 && (
        <section aria-labelledby="ways">
          <h2 id="ways" className="text-3xl font-bold">How to tell someone the way</h2>
          <p className="mt-3 mb-6 max-w-[72ch]">People find their way by landmarks, not by metres. These are the ones along each way of this day, chosen by how well known they are, whether they stand at a turn, and how close the way passes.</p>
          <Ways key={found.id} trajectory={found.id} ways={ways} trace={trace} streets={streets} ready={aiReady()} />
        </section>
      )}
      <ModeTest />
    </div>
  );
}
