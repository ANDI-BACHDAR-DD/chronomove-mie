import type { Metadata } from "next";
import Link from "next/link";
import { ErrorTable } from "@/components/charts/error-table";
import { RealGpsTable, RealGpsTests } from "@/components/charts/real-gps";
import { MethodNotes } from "@/components/method-notes";
import { requireMember } from "@/lib/auth";
import { CITY_NAME } from "@/lib/format";
import { summarize } from "@/lib/lab/summary";
import { REAL } from "@/lib/lab/real-gps";
import { sampleRuns } from "@/lib/workspace";

export const metadata: Metadata = { title: "Benchmark" };

export default async function BenchmarkPage() {
  const { user } = await requireMember("/dashboard/benchmark");
  const rows = summarize(await sampleRuns(user));
  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Benchmark</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">How far off is a position that was hidden and brought back? First on tracks that people recorded, then on the simulated days of this site. Bold is the smallest error in its row.</p>
      </header>
      <section aria-labelledby="real" className="space-y-8">
        <div>
          <h2 id="real" className="text-2xl font-bold tracking-tight">On recorded GPS tracks</h2>
          <p className="mt-3 max-w-[72ch]">Geolife holds the tracks of {REAL.people + REAL.designPeople} people, most of them in Beijing. ACGI-2 was designed on {REAL.designPeople} of them. Then its settings were written down and it was tried on the other {REAL.people}. The points left visible are as far apart in time as in the author&apos;s 2026 paper. The streets were learned from the tracks of the first group.</p>
        </div>
        <RealGpsTable />
        <RealGpsTests />
        <p className="max-w-[72ch]">All differences are beyond chance (Wilcoxon signed-rank test over people, corrected for the number of tests). ACGI as published is further off than the straight line here: in a long gap, people are more often on their way than waiting at one of its ends.</p>
      </section>
      <div>
        <h2 className="text-2xl font-bold tracking-tight">On the simulated days</h2>
        <p className="mt-3 max-w-[72ch]">Three rates and two ways of losing points, for ten days. <Link href="/dashboard/reconstruction" className="font-semibold underline underline-offset-4">Open the lab</Link> to repeat any of these runs with the same points hidden, or to try others.</p>
      </div>
      {(["ZRH", "JOG"] as const).map((city) => <section key={city}><ErrorTable rows={rows.filter((r) => r.city === city)} caption={CITY_NAME[city]} /></section>)}
      <section aria-labelledby="methods"><h2 id="methods" className="text-2xl font-bold tracking-tight">The five methods</h2><div className="mt-5"><MethodNotes /></div></section>
      <section aria-labelledby="limits" className="max-w-[75ch]">
        <h2 id="limits" className="text-2xl font-bold tracking-tight">Before you quote a number</h2>
        <ul className="mt-4 list-disc space-y-2.5 pl-5">
          <li>The travellers are simulated. Their routes are real streets, but nobody walked them, and the speeds are plausible settings.</li>
          <li>In the simulation, map matching and ACGI-2 know every street the travellers used, and the shortest way is nearly always the right one. That favours map matching. In Geolife the shortest way is often wrong, and ACGI-2 hedges against it.</li>
          <li>The network holds the streets of 19 routes, not every street of the two cities. There are fewer ways to go wrong than in reality.</li>
          <li>Five trajectories per city are enough to show how the methods behave, and too few to say anything about a city.</li>
          <li>The settings of ACGI-2 come from Geolife and were not changed for the simulated days.</li>
          <li>Geolife was recorded by volunteers with GPS loggers, mostly on their way somewhere. Data of phones that mostly lie on a desk can look different, also for the comparison with the published ACGI.</li>
        </ul>
      </section>
    </div>
  );
}
