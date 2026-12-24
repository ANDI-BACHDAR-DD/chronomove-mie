import Link from "next/link";
import { DemoButton } from "@/components/auth-forms";
import { Corridor } from "@/components/charts/corridor";
import { ErrorTable } from "@/components/charts/error-table";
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
            <p className="max-w-[56ch] text-lg sm:text-xl">Phones lose their signal, and call records only know some moments of a day. ChronoMove hides most of a track, brings it back with four methods, and measures how far off each one is, in Zurich and in Yogyakarta.</p>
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
              <p className="mt-4 text-lg">JOG-01 rides a motorcycle around the city of Yogyakarta. {ride.seen.length} of {ride.truth.length} points are left of the ride. A straight line between them cuts through the city. ACGI follows the streets.</p>
              <ul className="mt-6 space-y-2.5">
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="#9aa8b9" strokeWidth="8" /></svg>The way that was hidden</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="var(--color-car)" strokeWidth="2.5" strokeDasharray="7 4" /></svg>Straight line, {metres(ride.linear.error)} off</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 10" className="h-2.5 w-10 shrink-0" aria-hidden><path d="M0 5H40" stroke="var(--color-rail)" strokeWidth="3" /></svg>ACGI, {metres(ride.acgi.error)} off</li>
                <li className="flex items-center gap-3"><svg viewBox="0 0 40 14" className="h-3.5 w-10 shrink-0" aria-hidden><circle cx="20" cy="7" r="5.5" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2" /></svg>Points that were left</li>
              </ul>
              <p className="mt-5 text-muted">ACGI is on the right street: its points lie {metres(ride.acgi.beside)} beside the way that was taken, those of the straight line {metres(ride.linear.beside)}. What is left is time. Two points do not say where a rider waited at a red light. Where the blue line stops short, the next point left is one at home, some minutes after the arrival.</p>
            </div>
            <Corridor streets={routesOf("JOG").map((r) => r.line)} focus={ride.truth} label="The hidden ride, the straight lines between the points that were left, and the way ACGI found" maxHeight={640}>
              {(f) => (
                <>
                  <path d={pathOf(f, ride.truth)} fill="none" stroke="#9aa8b9" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />
                  <path d={pathOf(f, ride.linear.line)} fill="none" stroke="var(--color-car)" strokeWidth="2.500" strokeDasharray="8 5" />
                  <path d={pathOf(f, ride.acgi.line)} fill="none" stroke="var(--color-rail)" strokeWidth="3" strokeLinejoin="round" />
                  {ride.seen.map((p, i) => { const [x, y] = f.at(p); return <circle key={i} cx={x} cy={y} r="7" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2.500" />; })}
                </>
              )}
            </Corridor>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Measured, also where it hurts</h2>
          <p className="mt-4 max-w-[68ch] text-lg">When single points are missing, knowing the streets at least halves the error of the nearest point, and beats the straight line. ACGI is no better than plain map matching here, and after long blackouts all four are far off.</p>
          <div className="mt-10 space-y-12">
            <ErrorTable rows={rows.filter((r) => r.city === "ZRH")} caption="Zurich, mean error of hidden points on the move" />
            <ErrorTable rows={rows.filter((r) => r.city === "JOG")} caption="Yogyakarta, mean error of hidden points on the move" />
          </div>
          <div className="mt-14"><MethodNotes /></div>
        </section>
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="max-w-[24ch] text-3xl font-bold tracking-tight sm:text-4xl">Follow one traveller through the day</h2>
            <p className="mt-4 max-w-[60ch] text-lg">The demo opens every trajectory: where it stayed, how it travelled, how high it climbed, and which differences between the methods are more than chance.</p>
            <div className="mt-7"><DemoButton size="lg" /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
