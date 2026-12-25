import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Corridor, runsOf } from "@/components/charts/corridor";
import { ErrorTable } from "@/components/charts/error-table";
import { SkyStage } from "@/components/charts/space-time";
import { ModeLegend, ModeMark } from "@/components/mode";
import { requireMember } from "@/lib/auth";
import { buildCube, secondsOfDay } from "@/lib/charts/cube";
import { nearby, profile, thin } from "@/lib/charts/plan";
import { MODE_NAME, MODES, type Mode } from "@/lib/dataset/modes";
import { CITY_NAME, CITY_SLUG, dayIn, duration, kilometres, metres, offsetOf, percent, pValue, signed, timeIn } from "@/lib/format";
import { chainage, type LngLat } from "@/lib/geo/coords";
import { deltaSize } from "@/lib/lab/stats";
import { BASELINES, METHOD_NAME, PATTERN_NAME, summarize } from "@/lib/lab/summary";
import { viewTrajectory } from "@/lib/workspace";

const load = async (id: string) => {
  if (!z.uuid().safeParse(id).success) notFound();
  const { user } = await requireMember(`/dashboard/trajectories/${id}`);
  return (await viewTrajectory(user, id)) ?? notFound();
};

export async function generateMetadata({ params }: PageProps<"/dashboard/trajectories/[id]">): Promise<Metadata> {
  const t = await load((await params).id);
  return { title: t.label };
}

export default async function TrajectoryPage({ params }: PageProps<"/dashboard/trajectories/[id]">) {
  const t = await load((await params).id);
  const { city, points } = t;
  const at = (p: { lng: number; lat: number }): LngLat => [p.lng, p.lat];
  const runs = runsOf(points).map((r) => ({ ...r, line: thin(r.line, 12) }));
  const modes = MODES.filter((m) => runs.some((r) => r.mode === m));

  // The day in order: stays with their place, and what lies between them, cut where the mode changes.
  const day: { mode: Mode | "STAY"; from: number; to: number; place?: string }[] = [];
  let next = 0;
  const travel = (to: number) => {
    for (let i = next; i <= to; i++) {
      const [leg, mode] = [day.at(-1), points[i]!.mode as Mode];
      if (leg && leg.mode === mode && leg.to === i - 1) leg.to = i;
      else day.push({ mode, from: i, to: i });
    }
  };
  for (const stay of t.stays) {
    travel(stay.from - 1);
    day.push({ mode: "STAY", from: stay.from, to: stay.to, place: stay.place ?? "No known place within 400 m" });
    next = stay.to + 1;
  }
  travel(points.length - 1);
  const time = (i: number) => new Date(points[i]!.timestamp);

  const cube = buildCube(t.label, [{ label: t.label, title: t.title, utcOffset: offsetOf(city, t.startedAt), points }], t.source === "SIMULATED" ? t.streets : nearby(t.streets, points.map(at)), 3);
  const begin = secondsOfDay(points[0]!.timestamp, offsetOf(city, t.startedAt));
  const [from, to] = [Math.floor(begin / 3600) * 3600, Math.ceil((begin + t.seconds) / 3600) * 3600];
  // An upload can be one long stay. Then there is no way to draw, only the place.
  const travelled = points.filter((p) => p.mode !== "STAY");
  const moving = travelled.length > 1 ? travelled : points;
  const [W, H] = [440, 110];
  const relief = profile(moving, W, H);
  const climb = moving.reduce((sum, p, i) => sum + Math.max(0, i ? p.ele - moving[i - 1]!.ele : 0), 0);

  return (
    <div className="space-y-10">
      <header>
        <p><Link href={`/dashboard/cities/${CITY_SLUG[city]}`} className="underline underline-offset-4">{CITY_NAME[city]}</Link></p>
        <h1 className="mt-2 max-w-[24ch] text-4xl font-bold sm:text-5xl"><span className="mr-3 text-muted">{t.label}</span>{t.title}</h1>
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
          {[["Day", dayIn(city, t.startedAt)], ["Distance", kilometres(t.metres)], ["Time with all stays", duration(t.seconds)], ["Points", points.length.toLocaleString("en-US")], ["Origin", t.source === "SIMULATED" ? "Simulated on real streets" : "Uploaded"]].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
        </dl>
        <p className="mt-6 flex flex-wrap gap-2.5">{[["reconstruction", "Hide points of it in the lab"], ["semantics", "Find its activities"], ["privacy", "Add noise to it"]].map(([page, text]) => <Link key={page} href={`/dashboard/${page}?t=${t.id}`} className="inline-flex h-10 items-center rounded-full bg-paper px-5 font-semibold shadow-panel transition duration-200 hover:shadow-float">{text}</Link>)}</p>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <figure className="panel p-4 sm:p-6">
          <Corridor streets={t.streets} focus={moving.map(at)} places={t.places.filter((p) => p.category !== "HOME")} tracks={[{ label: t.label, runs }]} label={`Plan of the way of ${t.label}`} maxHeight={620} />
          <figcaption className="mt-3"><ModeLegend modes={modes} /></figcaption>
        </figure>
        <SkyStage cubes={[cube]} from={from} to={to} end={to} />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section aria-labelledby="day" className="panel p-6 sm:p-8">
          <h2 id="day" className="text-3xl font-bold">The day in order</h2>
          <ol className="mt-4">
            {day.map((leg) => {
              const way = chainage(points.slice(Math.max(0, leg.from - 1), leg.to + 1).map(at)).at(-1)!;
              return (
                <li key={leg.from} className="grid grid-cols-[3.2rem_1.9rem_1fr] items-center gap-3 py-1.5">
                  <span className="num text-sm text-muted">{timeIn(city, time(leg.from))}</span>
                  <span className="flex justify-center"><ModeMark mode={leg.mode} vertical={leg.mode === "STAY"} /></span>
                  <span>{leg.mode === "STAY" ? <><b>{leg.place}</b>, {duration((time(Math.min(points.length - 1, leg.to + 1)).getTime() - time(leg.from).getTime()) / 1000)}</> : <>{MODE_NAME[leg.mode]}, {kilometres(way)}</>}</span>
                </li>
              );
            })}
          </ol>
        </section>
        <section aria-labelledby="height" className="panel p-6 sm:p-8">
          <h2 id="height" className="text-3xl font-bold">Height along the way</h2>
          <p className="mt-2 text-muted">Between {relief.low} m and {relief.high} m, {Math.round(climb)} m of climbing in all.</p>
          <svg viewBox={`-54 -14 ${W + 58} ${H + 40}`} className="mt-4 h-auto w-full" role="img" aria-label={`Height profile from ${relief.low} to ${relief.high} metres over ${kilometres(t.metres)}`}>
            <path d={`M0 ${H}L${moving.map((_, i) => relief.at(i).map((v) => v.toFixed(1)).join(" ")).join("L")}L${W} ${H}Z`} fill="#d5e0ef" />
            <path d={`M${moving.map((_, i) => relief.at(i).map((v) => v.toFixed(1)).join(" ")).join("L")}`} fill="none" stroke="var(--color-ink)" strokeWidth="2" />
            <path d={`M0 ${H}H${W}`} stroke="var(--color-muted)" />
            <text x="-8" y={H + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{relief.low} m</text>
            <text x="-8" y={H - ((relief.high - relief.low) / Math.max(100, relief.high - relief.low)) * H + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{relief.high} m</text>
            <text x="0" y={H + 22} fontSize="13" fill="var(--color-muted)">0</text>
            <text x={W} y={H + 22} textAnchor="end" fontSize="13" fill="var(--color-muted)">{kilometres(t.metres)}</text>
          </svg>
        </section>
      </div>
      {t.runs.length > 0 && (
        <section aria-labelledby="runs" className="space-y-8">
          <h2 id="runs" className="text-3xl font-bold">Hidden and brought back</h2>
          <ErrorTable rows={summarize(t.runs)} caption="Mean error of hidden points on the move" />
          <div role="region" aria-label="Tests against each method" tabIndex={0} className="sheet">
            <table className="w-full min-w-200 text-left">
              <caption className="pb-3 text-left"><b>Is ACGI-2 different?</b> <span className="text-muted">Wilcoxon signed-rank test over the gaps with movement in them, and Cliff&apos;s delta. A delta below zero means that ACGI-2 is closer.</span></caption>
              <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">Points hidden</th>{BASELINES.map((b) => <th key={b} scope="col" className="py-2 pr-4 font-medium">Against {b === "ACGI" ? METHOD_NAME[b] : METHOD_NAME[b].toLowerCase()}</th>)}</tr></thead>
              <tbody>
                {t.runs.map((run) => (
                  <tr key={run.id} className="border-b align-top">
                    <th scope="row" className="py-2.5 pr-4 font-normal whitespace-nowrap">{percent(run.rate * 100)}, {PATTERN_NAME[run.pattern].toLowerCase()}</th>
                    {BASELINES.map((b) => {
                      const { p, delta, gaps, meanDifferenceM } = run.tests[b];
                      return <td key={b} className="py-2.5 pr-4">{p === null ? "The same in every gap" : <><i>{pValue(p)[0]}</i>{pValue(p).slice(1)}, δ = {signed(delta)} ({deltaSize(delta)})<span className="block text-sm text-muted">{meanDifferenceM < 0 ? "closer" : "further off"} by {metres(Math.abs(meanDifferenceM))} per gap, {gaps} {gaps === 1 ? "gap" : "gaps"}</span></>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
