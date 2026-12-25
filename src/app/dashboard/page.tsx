import Link from "next/link";
import { ErrorTable } from "@/components/charts/error-table";
import { SkyStage } from "@/components/charts/space-time";
import { CubeMini, DayMini, GapMini, PhoneMini, PrivacyMini, WhatIfMini } from "@/components/minis";
import { ModeLegend } from "@/components/mode";
import { Tile } from "@/components/tile";
import { requireMember } from "@/lib/auth";
import { benchmarkCubes } from "@/lib/charts/samples";
import { MODES } from "@/lib/dataset/modes";
import { ALPHA, BASELINES, METHOD_NAME, summarize } from "@/lib/lab/summary";
import { benchmarkTraces } from "@/lib/traces/build";
import { labChoices, sampleRuns } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const { user, profile } = await requireMember();
  const [runs, days] = await Promise.all([sampleRuns(user), labChoices(user)]);
  const traces = benchmarkTraces().map((t) => ({ ...t, id: days.find((d) => d.simulated && d.label === t.label)?.id ?? null }));
  const rows = summarize(runs);
  const total = (side: "better" | "worse") => Object.fromEntries(BASELINES.map((b) => [b, rows.reduce((sum, r) => sum + r.acgi2[b][side], 0)]));
  const [better, worse] = [total("better"), total("worse")];
  return (
    <div className="space-y-10">
      <PageHeader title="Cross-City Mobility Benchmark">{user.isDemo ? "Ten simulated travellers on real streets" : `${profile.fullName}, here are ten simulated travellers on real streets`}. Move the time and see where everyone is.</PageHeader>
      <section aria-label="Space-time cubes"><SkyStage cubes={benchmarkCubes()} traces={traces} legend={<ModeLegend modes={MODES} stays />} /></section>
      <section aria-label="Tools" className="grid gap-5 md:grid-cols-2 xl:grid-cols-6">
        <Tile href="/dashboard/spacetime" title="Walk around the days in 3D" picture={<CubeMini />} className="xl:col-span-3 xl:row-span-2">Who was where, when, and together with whom.</Tile>
        <Tile href="/dashboard/phone-records" title="Open phone records" picture={<PhoneMini />} className="xl:col-span-3">CDR or MPD, from CSV or Excel. Nothing leaves your browser.</Tile>
        <Tile href="/dashboard/semantics" title="Read a day from its positions" picture={<DayMini />} className="xl:col-span-3">Home, tram, work, and how to tell someone the way.</Tile>
        <Tile href="/dashboard/reconstruction" title="Lose the signal" picture={<GapMini />} className="xl:col-span-2">Hide points of a track and compare five ways to bring them back.</Tile>
        <Tile href="/dashboard/privacy" title="Hide a home" picture={<PrivacyMini />} className="xl:col-span-2">How much noise it takes, and what the data is still good for.</Tile>
        <Tile href="/dashboard/simulation" title="Change the city" picture={<WhatIfMini />} className="xl:col-span-2">Cheaper trams, a cycle lane, a car-free campus, and the CO2 of each.</Tile>
      </section>
      <section aria-labelledby="result">
        <h2 id="result" className="text-3xl font-bold">What the benchmark found</h2>
        <p className="mt-3 max-w-[70ch]">Each of the ten trajectories lost points in six ways, so there are {runs.length} runs. The table counts in how many of them the errors of ACGI-2 and of another method differ beyond chance (Wilcoxon signed-rank test over the gaps, p &lt; {String(ALPHA).slice(1)}).</p>
        <div className="sheet mt-5">
          <table className="w-full min-w-110 text-left">
            <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">ACGI-2 against</th><th scope="col" className="py-2 pr-4 font-medium">ACGI-2 closer</th><th scope="col" className="py-2 pr-4 font-medium">No clear difference</th><th scope="col" className="py-2 font-medium">ACGI-2 further off</th></tr></thead>
            <tbody>{BASELINES.map((b) => <tr key={b} className="border-b"><th scope="row" className="py-2.5 pr-4 font-normal">{METHOD_NAME[b]}</th><td className="py-2.5 pr-4 font-bold">{better[b]}</td><td className="py-2.5 pr-4">{runs.length - better[b]! - worse[b]!}</td><td className="py-2.5">{worse[b]}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-5 max-w-[70ch]">Against map matching there is no clear winner here, because the simulated travellers nearly always take the shortest way and the map has every street. On recorded GPS tracks that is not so, and ACGI-2 is closer. After long blackouts no method gets close: the way someone took is no longer in the data.</p>
        <p className="mt-3"><Link href="/dashboard/benchmark" className="font-semibold underline underline-offset-4">See the results on recorded tracks, and what limits them</Link></p>
      </section>
      <ErrorTable rows={rows.filter((r) => r.rate === 0.8 && r.pattern === "RANDOM")} byCity caption="Mean error on the move with 80% of the points hidden, one by one" />
    </div>
  );
}
