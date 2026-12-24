import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Corridor } from "@/components/charts/corridor";
import { ErrorTable } from "@/components/charts/error-table";
import { ModeLegend, ModeMark } from "@/components/mode";
import { requireMember } from "@/lib/auth";
import { CATEGORY_NAME, MODES, PLACE_CATEGORIES } from "@/lib/dataset/modes";
import { CITY_NAME, cityOf, dayIn, duration, kilometres } from "@/lib/format";
import { summarize } from "@/lib/lab/summary";
import { sampleRuns, viewCity } from "@/lib/workspace";

export async function generateMetadata({ params }: PageProps<"/dashboard/cities/[city]">): Promise<Metadata> {
  const city = cityOf((await params).city);
  return { title: city ? CITY_NAME[city] : "Not found" };
}

export default async function CityPage({ params }: PageProps<"/dashboard/cities/[city]">) {
  const slug = (await params).city;
  const city = cityOf(slug);
  if (!city) notFound();
  const { user } = await requireMember(`/dashboard/cities/${slug}`);
  const [view, runs] = await Promise.all([viewCity(user, city), sampleRuns(user)]);
  if (!view) notFound();
  const { area, streets, zones, places, trajectories } = view;
  const modes = MODES.filter((m) => trajectories.some((t) => t.mode === m));
  return (
    <div className="space-y-14">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">{area.name}</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">{area.description}</p>
      </header>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <figure>
          <Corridor streets={streets} zones={zones} places={places.filter((p) => p.category !== "HOME")} tracks={trajectories.map((t) => ({ label: t.label, runs: [{ mode: t.mode, line: t.line }] }))} label={`Plan of the ${area.name} with ${trajectories.length} trajectories and ${places.length} places`} maxHeight={760} />
          <figcaption className="mt-3"><ModeLegend modes={modes} /></figcaption>
        </figure>
        <section aria-labelledby="who">
          <h2 id="who" className="text-2xl font-bold tracking-tight">Trajectories</h2>
          <ul className="mt-4 divide-y border-y">
            {trajectories.map((t) => (
              <li key={t.id}>
                <Link href={`/dashboard/trajectories/${t.id}`} className="group block py-4">
                  <span className="flex items-center gap-3 text-sm"><ModeMark mode={t.mode} /><span className="font-bold">{t.label}</span><span className="text-muted">{dayIn(city, t.startedAt)}</span></span>
                  <span className="mt-1 block text-lg font-semibold group-hover:underline group-hover:underline-offset-4">{t.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{kilometres(t.metres)} in {duration(t.seconds)} with all stays, {t.points.toLocaleString("en-US")} points</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section><ErrorTable rows={summarize(runs).filter((r) => r.city === city)} caption="Mean error of hidden points on the move" /></section>
      <section aria-labelledby="places">
        <h2 id="places" className="text-2xl font-bold tracking-tight">Places and zones</h2>
        <p className="mt-2 max-w-[70ch] text-muted">From OpenStreetMap. A stay is given to the place within 60 m, else to the zone it lies in, else to the closest place within 400 m. How well known a place is comes from its importance in Nominatim, on a scale from 0 to 1.</p>
        <div className="mt-5 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {PLACE_CATEGORIES.map((category) => (
            <div key={category}>
              <h3 className="border-b pb-1.5 font-bold">{CATEGORY_NAME[category]}</h3>
              <ul className="mt-2 space-y-1.5">
                {places.filter((p) => p.category === category).map((p) => (
                  <li key={p.key} className="flex items-baseline justify-between gap-4">
                    <span>{p.osm ? <a href={`https://www.openstreetmap.org/${p.osm}`} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-ink">{p.name}</a> : p.name}{p.zone && p.zone !== p.name && <span className="text-sm text-muted">, zone {p.zone}</span>}</span>
                    {category !== "HOME" && <span className="num text-sm text-muted">{p.salience.toFixed(2)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
