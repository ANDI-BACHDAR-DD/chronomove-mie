import Link from "next/link";
import { ErrorTable } from "@/components/charts/error-table";
import { SpaceTime } from "@/components/charts/space-time";
import { ModeLegend } from "@/components/mode";
import { requireMember } from "@/lib/auth";
import { benchmarkCubes } from "@/lib/charts/samples";
import { MODES } from "@/lib/dataset/modes";
import { CITY_NAME, CITY_SLUG } from "@/lib/format";
import { ALPHA, BASELINES, METHOD_NAME, summarize } from "@/lib/lab/summary";
import { sampleRuns } from "@/lib/workspace";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const { user, profile } = await requireMember();
  const runs = await sampleRuns(user);
  const rows = summarize(runs);
  const total = (side: "better" | "worse") => Object.fromEntries(BASELINES.map((b) => [b, rows.reduce((sum, r) => sum + r.acgi2[b][side], 0)]));
  const [better, worse] = [total("better"), total("worse")];
  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">Cross-City Mobility Benchmark</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">{user.isDemo ? "Ten simulated travellers on real streets" : `${profile.fullName}, here are ten simulated travellers on real streets`}. Move the time and see where everyone is.</p>
      </header>
      <section aria-label="Space-time cubes">
        <SpaceTime cubes={benchmarkCubes()} />
        <div className="mt-5"><ModeLegend modes={MODES} stays /></div>
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          {(["ZRH", "JOG"] as const).map((city) => <Link key={city} href={`/dashboard/cities/${CITY_SLUG[city]}`} className="font-semibold underline underline-offset-4">Open {CITY_NAME[city]}</Link>)}
        </p>
      </section>
      <section aria-labelledby="inside">
        <h2 id="inside" className="text-2xl font-bold tracking-tight">What you can do here</h2>
        <ul className="mt-5 grid gap-x-12 border-t sm:grid-cols-2">
          {([["/dashboard/spacetime", "Walk around the days in 3D", "Who was where, when, and together with whom."], ["/dashboard/reconstruction", "Lose the signal", "Hide points of a track and compare five ways to bring them back."], ["/dashboard/semantics", "Read a day from its positions alone", "Home, tram, work, and how to tell someone the way."], ["/dashboard/privacy", "Hide a home behind noise", "How much it takes, and what the data is still good for."], ["/dashboard/simulation", "Change the city", "Cheaper trams, a cycle lane, a car-free campus, and the CO2 of each."], ["/dashboard/research-brief", "Read the research brief", "Five questions, what was found, and where it stops."]] as const).map(([href, title, text]) => (
            <li key={href} className="border-b py-3.5"><Link href={href} className="font-semibold underline underline-offset-4">{title}</Link><span className="block text-muted">{text}</span></li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="result">
        <h2 id="result" className="text-2xl font-bold tracking-tight">What the benchmark found</h2>
        <p className="mt-3 max-w-[70ch]">Each of the ten trajectories lost points in six ways, so there are {runs.length} runs. The table counts in how many of them the errors of ACGI-2 and of another method differ beyond chance (Wilcoxon signed-rank test over the gaps, p &lt; {String(ALPHA).slice(1)}).</p>
        <div className="relative mt-5 overflow-x-auto">
          <table className="w-full max-w-2xl min-w-110 text-left">
            <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">ACGI-2 against</th><th scope="col" className="py-2 pr-4 font-medium">ACGI-2 closer</th><th scope="col" className="py-2 pr-4 font-medium">No clear difference</th><th scope="col" className="py-2 font-medium">ACGI-2 further off</th></tr></thead>
            <tbody>{BASELINES.map((b) => <tr key={b} className="border-b"><th scope="row" className="py-2.5 pr-4 font-normal">{METHOD_NAME[b]}</th><td className="py-2.5 pr-4 font-bold">{better[b]}</td><td className="py-2.5 pr-4">{runs.length - better[b]! - worse[b]!}</td><td className="py-2.5">{worse[b]}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-5 max-w-[70ch]">Against map matching there is no clear winner here, because the simulated travellers nearly always take the shortest way and the map has every street. On recorded GPS tracks that is not so, and ACGI-2 is closer. After long blackouts no method gets close: the way someone took is no longer in the data.</p>
        <p className="mt-3"><Link href="/dashboard/benchmark" className="font-semibold underline underline-offset-4">See the results on recorded tracks, and what limits them</Link></p>
      </section>
      <ErrorTable rows={rows.filter((r) => r.rate === 0.8 && r.pattern === "RANDOM").flatMap((r) => r)} caption="Mean error on the move with 80% of the points hidden, Zurich above Yogyakarta" />
    </div>
  );
}
