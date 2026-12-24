import type { Metadata } from "next";
import { ErrorTable } from "@/components/charts/error-table";
import { MethodNotes } from "@/components/method-notes";
import { requireMember } from "@/lib/auth";
import { CITY_NAME } from "@/lib/format";
import { summarize } from "@/lib/lab/summary";
import { sampleRuns } from "@/lib/workspace";

export const metadata: Metadata = { title: "Benchmark" };

export default async function BenchmarkPage() {
  const { user } = await requireMember("/dashboard/benchmark");
  const rows = summarize(await sampleRuns(user));
  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Benchmark</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">How far off is a position that was hidden and brought back? These are means over five trajectories per city, counting only points on the move. Bold is the smallest error in its row.</p>
      </header>
      {(["ZRH", "JOG"] as const).map((city) => <section key={city}><ErrorTable rows={rows.filter((r) => r.city === city)} caption={CITY_NAME[city]} /></section>)}
      <section aria-labelledby="methods"><h2 id="methods" className="text-2xl font-bold tracking-tight">The four methods</h2><div className="mt-5"><MethodNotes /></div></section>
      <section aria-labelledby="limits" className="max-w-[75ch]">
        <h2 id="limits" className="text-2xl font-bold tracking-tight">Before you quote a number</h2>
        <ul className="mt-4 list-disc space-y-2.5 pl-5">
          <li>The travellers are simulated. Their routes are real streets, but nobody walked them, and the speeds are plausible settings.</li>
          <li>Map matching and ACGI know a network that contains every street the travellers used. With real data, some streets would be missing.</li>
          <li>The network holds the streets of 19 routes, not every street of the two cities. There are fewer ways to go wrong than in reality.</li>
          <li>Five trajectories per city are enough to show how the methods behave, and too few to say anything about a city.</li>
          <li>The thresholds of ACGI were not tuned on these results. The thesis it comes from compares other data, so its numbers and these cannot be put side by side.</li>
        </ul>
      </section>
    </div>
  );
}
