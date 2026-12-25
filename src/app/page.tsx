import Link from "next/link";
import { DemoButton } from "@/components/auth-forms";
import { Corridor } from "@/components/charts/corridor";
import { ErrorTable } from "@/components/charts/error-table";
import { RealGpsTable, RealGpsTests } from "@/components/charts/real-gps";
import { SpaceTime } from "@/components/charts/space-time";
import { Logo } from "@/components/logo";
import { MethodNotes } from "@/components/method-notes";
import { ModeLegend } from "@/components/mode";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { lastLeg } from "@/lib/charts/example";
import { pathOf } from "@/lib/charts/plan";
import { benchmarkCubes } from "@/lib/charts/samples";
import type { StoredBenchmark } from "@/lib/dataset/build";
import generated from "@/lib/dataset/generated/benchmarks.json";
import { MODES } from "@/lib/dataset/modes";
import { routesOf } from "@/lib/dataset/source";
import { metres } from "@/lib/format";
import { REAL } from "@/lib/lab/real-gps";
import { summarize } from "@/lib/lab/summary";

const runs = generated as unknown as StoredBenchmark[];

export default function LandingPage() {
  const ride = lastLeg("JOG-01", 0.95, "RANDOM");
  const rows = summarize(runs);
  return (
    <>
      <header className="mx-auto flex h-18 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <Button asChild variant="outline" size="sm"><Link href="/login">Log in</Link></Button>
      </header>
      <main>
        <section className="mx-auto max-w-6xl px-5 pt-8 pb-16 sm:px-8 sm:pt-12">
          <h1 className="max-w-[17ch] text-5xl font-bold tracking-[-0.03em] sm:text-7xl">What happens between two GPS points?</h1>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
            <p className="max-w-[56ch] text-lg sm:text-xl">Phones lose their signal, and call records only know some moments of a day. ChronoMove hides most of a track, brings it back with five methods, and measures how far off each one is, in Zurich and in Yogyakarta.</p>
            <DemoButton size="lg" />
          </div>
          <div className="mt-12">
            <SpaceTime cubes={benchmarkCubes()} />
            <div className="mt-5"><ModeLegend modes={MODES} stays /></div>
            <p className="mt-4 max-w-[78ch] text-muted">Ten simulated days on real streets. The ground is a map and height is the time of day, as the geographer Torsten Hägerstrand drew it: whoever stays goes straight up, and the flatter a line, the faster someone moves.</p>
          </div>
        </section>
        <section className="bg-ground">
          <div className="mx-auto grid max-w-6xl items-center gap-x-14 gap-y-8 px-5 py-16 sm:px-8 lg:grid-cols-[2fr_3fr]">
            <div>
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">One ride home, with 95% of its points hidden</h2>
              <p className="mt-4 text-lg">JOG-01 rides a motorcycle around the city of Yogyakarta. {ride.seen.length} of {ride.truth.length} points are left of the ride. A straight line between them cuts through the city. <span className="whitespace-nowrap">ACGI-2</span> leans towards the streets.</p>
              <ul className="mt-6 space-y-2.5">
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="#9aa8b9" strokeWidth="8" /></svg>The way that was hidden</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="var(--color-car)" strokeWidth="2.5" strokeDasharray="7 4" /></svg>Straight line, {metres(ride.linear.error)} off</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="var(--color-rail)" strokeWidth="3" /></svg>ACGI-2, {metres(ride.acgi2.error)} off</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 14" className="h-3.5 w-10 shrink-0" aria-hidden><circle cx="20" cy="7" r="5.5" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2" /></svg>Points that were left</li>
              </ul>
              <p className="mt-5 text-muted">The points of ACGI-2 lie {metres(ride.acgi2.beside)} beside the way that was taken, those of the straight line {metres(ride.linear.beside)}. It could follow the street exactly, but it does not rely on that: in recorded tracks, the shortest way is often not the one that was taken. The rest of the error is time. Two points do not say where a rider waited at a red light.</p>
            </div>
            <Corridor streets={routesOf("JOG").map((r) => r.line)} focus={ride.truth} label="The hidden ride, the straight lines between the points that were left, and the way ACGI-2 found" maxHeight={640}>
              {(f) => (
                <>
                  <path d={pathOf(f, ride.truth)} fill="none" stroke="#9aa8b9" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />
                  <path d={pathOf(f, ride.linear.line)} fill="none" stroke="var(--color-car)" strokeWidth="2.500" strokeDasharray="8 5" />
                  <path d={pathOf(f, ride.acgi2.line)} fill="none" stroke="var(--color-rail)" strokeWidth="3" strokeLinejoin="round" />
                  {ride.seen.map((p, i) => { const [x, y] = f.at(p); return <circle key={i} cx={x} cy={y} r="7" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2.500" />; })}
                </>
              )}
            </Corridor>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
          <h2 className="max-w-[24ch] text-3xl font-bold tracking-tight sm:text-4xl">Closest on recorded GPS tracks</h2>
          <p className="mt-4 max-w-[68ch] text-lg">ACGI-2 was designed on {REAL.designPeople} people of the Geolife data and then tried once on {REAL.people} others. It comes closer than the straight line for {REAL.sets.recorded.tests.LINEAR.closer} of them, and closer than map matching for {REAL.sets.recorded.tests.MAP_MATCH.closer}.</p>
          <div className="mt-10 space-y-12"><RealGpsTable /><RealGpsTests /></div>
          <h2 className="mt-20 text-3xl font-bold tracking-tight sm:text-4xl">Zurich and Yogyakarta, simulated</h2>
          <p className="mt-4 max-w-[68ch] text-lg">The map has every street here, and the shortest way is nearly always the right one. So map matching and ACGI-2 share the first place. After long blackouts all five are far off.</p>
          <div className="mt-10 space-y-12">
            <ErrorTable rows={rows.filter((r) => r.city === "ZRH")} caption="Zurich, mean error of hidden points on the move" />
            <ErrorTable rows={rows.filter((r) => r.city === "JOG")} caption="Yogyakarta, mean error of hidden points on the move" />
          </div>
          <div className="mt-14"><MethodNotes /></div>
        </section>
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="max-w-[24ch] text-3xl font-bold tracking-tight sm:text-4xl">Follow one traveller through the day</h2>
            <p className="mt-4 max-w-[60ch] text-lg">The demo opens every trajectory, and goes on from there.</p>
            <ul className="mt-7 grid max-w-5xl gap-x-12 gap-y-5 sm:grid-cols-2">
              {([["In three dimensions", "Turn the space-time cube, stop it at any minute, and see who was together."], ["From positions alone", "What someone did all day and how they travelled, tried on 30 people the model had never seen."], ["Behind noise", "How much it takes to hide a home, and why a thousand noisy reports a day hide nothing."], ["In another city", "What cheaper trams, a cycle lane or a car-free campus would do to traffic and CO2, with the doubt that remains."]] as const).map(([title, text]) => <li key={title}><h3 className="font-bold">{title}</h3><p className="text-muted">{text}</p></li>)}
            </ul>
            <div className="mt-7"><DemoButton size="lg" /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
