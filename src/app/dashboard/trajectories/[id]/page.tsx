import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ErrorTable } from "@/components/charts/error-table";
import { SourceBadge } from "@/components/detail/detail-card";
import { DayView } from "@/components/traces/day-view";
import { requireMember } from "@/lib/auth";
import { buildCube, secondsOfDay } from "@/lib/charts/cube";
import { nearby } from "@/lib/charts/plan";
import { CITY_NAME, CITY_SLUG, dayIn, duration, kilometres, metres, offsetOf, percent, pValue, signed } from "@/lib/format";
import type { LngLat } from "@/lib/geo/coords";
import { deltaSize } from "@/lib/lab/stats";
import { BASELINES, METHOD_NAME, PATTERN_NAME, summarize } from "@/lib/lab/summary";
import { traceOfDay } from "@/lib/traces/build";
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
  const trace = traceOfDay(city, { ...t, simulated: t.source === "SIMULATED" }, { stays: t.stays, every: 2 });
  const cube = buildCube(t.label, [{ label: t.label, title: t.title, utcOffset: offsetOf(city, t.startedAt), points }], t.source === "SIMULATED" ? t.streets : nearby(t.streets, points.map(at)), 3);
  const begin = secondsOfDay(points[0]!.timestamp, offsetOf(city, t.startedAt));
  const [from, to] = [Math.floor(begin / 3600) * 3600, Math.ceil((begin + t.seconds) / 3600) * 3600];
  return (
    <div className="space-y-10">
      <header>
        <p><Link href={`/dashboard/cities/${CITY_SLUG[city]}`} className="underline underline-offset-4">{CITY_NAME[city]}</Link></p>
        <h1 className="mt-2 max-w-[24ch] text-4xl font-bold sm:text-5xl"><span className="mr-3 text-muted">{t.label}</span>{t.title}</h1>
        <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
          {[["Day", dayIn(city, t.startedAt)], ["Distance", kilometres(t.metres)], ["Time with all stays", duration(t.seconds)], ["Points", points.length.toLocaleString("en-US")], ["Data", t.source === "SIMULATED" ? "Simulated on real streets" : "From your file"]].map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="flex items-center gap-2 font-semibold">{v}{k === "Data" && <SourceBadge kind="GPS" />}</dd></div>)}
        </dl>
        <p className="mt-6 flex flex-wrap gap-2.5">{[["reconstruction", "Hide points of it in the lab"], ["semantics", "Find its activities"], ["privacy", "Add noise to it"]].map(([page, text]) => <Link key={page} href={`/dashboard/${page}?t=${t.id}`} className="inline-flex h-10 items-center rounded-full bg-paper px-5 font-semibold shadow-panel transition duration-200 hover:shadow-float">{text}</Link>)}</p>
      </header>
      <DayView trace={trace} cube={cube} streets={t.streets} from={from} to={to} places={t.places.filter((p) => p.category !== "HOME").map(({ name, category, at, salience, osm }) => ({ name, category, at, salience, osm }))} />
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
