import Link from "next/link";
import { DemoButton } from "@/components/auth-forms";
import { Corridor } from "@/components/charts/corridor";
import { RealGpsTable, RealGpsTests } from "@/components/charts/real-gps";
import { SkyHero } from "@/components/charts/space-time";
import { Logo } from "@/components/logo";
import { CubeMini, DayMini, PhoneMini, PrivacyMini, WhatIfMini } from "@/components/minis";
import { ModeLegend } from "@/components/mode";
import { SiteFooter } from "@/components/site-footer";
import { Tile } from "@/components/tile";
import { Button } from "@/components/ui/button";
import { lastLeg } from "@/lib/charts/example";
import { pathOf } from "@/lib/charts/plan";
import { benchmarkCubes } from "@/lib/charts/samples";
import { skyAt, skyGradient } from "@/lib/charts/sky";
import { benchmarkTraces } from "@/lib/traces/build";
import { MODES } from "@/lib/dataset/modes";
import { routesOf } from "@/lib/dataset/source";
import { metres } from "@/lib/format";
import { REAL } from "@/lib/lab/real-gps";
import { MODE_TEST } from "@/lib/semantics/check";
import { formatCount } from "@/lib/utils";

export default function LandingPage() {
  const ride = lastLeg("JOG-01", 0.95, "RANDOM");
  const { tests, gaps } = REAL.sets.recorded;
  return (
    <>
      <main>
        <SkyHero cubes={benchmarkCubes()} traces={benchmarkTraces()} legend={<ModeLegend modes={MODES} stays />}
          header={<header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8"><Logo /><Button asChild variant="light" size="sm"><Link href="/login">Log in</Link></Button></header>}>
          <h1 className="max-w-[12ch] text-[clamp(3.1rem,7.2vw,6rem)] leading-[0.95] font-bold tracking-[-0.05em]">What happens between two GPS points?</h1>
          <p className="mt-7 max-w-[46ch] text-xl">Phones lose their signal, and call records only know some moments of a day. ChronoMove brings the rest back, and measures how far off it is.</p>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4"><DemoButton size="lg" /><p className="text-ink/80">No account needed</p></div>
        </SkyHero>

        <section className="mx-auto max-w-7xl px-5 pt-20 sm:px-8 sm:pt-28">
          <p className="max-w-[34ch] text-3xl leading-[1.18] font-semibold tracking-[-0.025em] sm:text-[2.75rem]">Above, ten simulated days on real streets. The ground is a map, and height is the time of day. Whoever stays goes straight up, and the flatter a line, the faster someone moves.</p>
          <p className="mt-6 text-lg text-muted">This is how the geographer Torsten Hägerstrand drew people&apos;s days, in 1970.</p>
        </section>

        <section className="px-3 pt-20 sm:px-5 sm:pt-28">
          <div className="mx-auto grid max-w-[88rem] items-center gap-x-16 gap-y-10 rounded-[2.5rem] bg-night px-6 py-12 text-white sm:px-14 sm:py-20 lg:grid-cols-[5fr_6fr]">
            <div>
              <h2 className="text-4xl font-bold sm:text-6xl">One ride home, with 95% of it gone</h2>
              <p className="mt-6 max-w-[50ch] text-lg text-night-muted">JOG-01 rides a motorcycle around Yogyakarta. Of {ride.truth.length} points, {ride.seen.length} are left. A straight line between them cuts through the city. <span className="whitespace-nowrap">ACGI-2</span>, the method of this site, leans towards the streets.</p>
              <dl className="mt-10 grid max-w-md grid-cols-2 gap-6">
                <div><dt className="flex items-center gap-2.5 text-night-muted"><svg viewBox="0 0 28 8" className="w-7" aria-hidden><path d="M0 4H28" stroke="#ff9ac2" strokeWidth="3" strokeDasharray="7 4" /></svg>Straight line</dt><dd className="num mt-1 text-4xl font-bold tracking-tight sm:text-5xl">{metres(ride.linear.error)}</dd></div>
                <div><dt className="flex items-center gap-2.5 text-night-muted"><svg viewBox="0 0 28 8" className="w-7" aria-hidden><path d="M0 4H28" stroke="#8fc1ff" strokeWidth="4" /></svg>ACGI-2</dt><dd className="num mt-1 text-4xl font-bold tracking-tight sm:text-5xl">{metres(ride.acgi2.error)}</dd></div>
              </dl>
              <p className="mt-3 text-night-muted">off on average, over the hidden points</p>
              <p className="mt-8 max-w-[54ch] text-night-muted">ACGI-2 lies {metres(ride.acgi2.beside)} beside the way that was taken, the straight line {metres(ride.linear.beside)}. The rest of the error is time: two points do not say where a rider waited at a red light.</p>
            </div>
            <Corridor dark streets={routesOf("JOG").map((r) => r.line)} focus={ride.truth} label="The hidden ride, the straight lines between the points that were left, and the way ACGI-2 found" maxHeight={640}>
              {(f) => (
                <>
                  <path d={pathOf(f, ride.truth)} fill="none" stroke="#5a6aa3" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />
                  <path d={pathOf(f, ride.linear.line)} fill="none" stroke="#ff9ac2" strokeWidth="2.500" strokeDasharray="8 5" />
                  <path d={pathOf(f, ride.acgi2.line)} fill="none" stroke="#8fc1ff" strokeWidth="4" strokeLinejoin="round" />
                  {ride.seen.map((p, i) => { const [x, y] = f.at(p); return <circle key={i} cx={x} cy={y} r="8" fill="var(--color-now)" stroke="var(--color-night)" strokeWidth="3" />; })}
                </>
              )}
            </Corridor>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-24 sm:px-8 sm:pt-32">
          <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[3fr_2fr]">
            <h2 className="max-w-[16ch] text-4xl font-bold sm:text-6xl">Closest on tracks that people recorded</h2>
            <p className="text-lg text-muted">ACGI-2 was designed on {REAL.designPeople} people of the Geolife data and then tried once on {REAL.people} others, over {formatCount(gaps)} gaps. It comes closer than the straight line for {tests.LINEAR.closer} of them, and closer than map matching for {tests.MAP_MATCH.closer}.</p>
          </div>
          <div className="mt-12 space-y-5"><RealGpsTests /><RealGpsTable /></div>
          <p className="mt-6 max-w-[74ch] text-muted">It was not compared with neural networks, and one dataset is not every city. On the simulated days, ACGI-2 and map matching draw.</p>
        </section>

        <section className="mx-auto max-w-7xl px-5 pt-24 sm:px-8 sm:pt-32">
          <h2 className="max-w-[18ch] text-4xl font-bold sm:text-6xl">What else a line on a map gives away</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-6">
            <Tile title="The whole day in three dimensions" picture={<CubeMini />} className="lg:col-span-3 lg:row-span-2">Turn the space-time cube, stop it at any minute, and see who was where, and with whom.</Tile>
            <Tile title="What someone did all day" picture={<DayMini />} className="lg:col-span-3">Home, tram, work: read from nothing but positions and times. Tried on {MODE_TEST.people} people the model had never seen.</Tile>
            <Tile title="Where someone lives" picture={<PrivacyMini />} className="lg:col-span-3">Every report is moved by noise, and the middle of them still finds the home. See how much it takes to hide one.</Tile>
            <Tile title="Your own phone records" picture={<PhoneMini />} className="lg:col-span-3">CDR and MPD files from CSV or Excel. Homes, flows and missing hours, calculated in your browser and sent nowhere.</Tile>
            <Tile title="What a new policy would change" picture={<WhatIfMini />} className="lg:col-span-3">Cheaper trams, a cycle lane, a car-free campus. The effects are borrowed from published studies, and the doubt is shown.</Tile>
          </div>
        </section>

        <section className="px-3 pt-24 pb-5 sm:px-5 sm:pt-32">
          <div className="mx-auto max-w-[88rem] rounded-[2.5rem] px-6 py-20 text-center sm:py-28" style={{ background: skyGradient(skyAt(18.2 * 3600)) }}>
            <h2 className="mx-auto max-w-[14ch] text-4xl font-bold sm:text-6xl">Follow one traveller through the day</h2>
            <div className="mt-9 flex justify-center"><DemoButton size="lg" /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
