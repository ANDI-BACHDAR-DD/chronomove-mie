import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErrorTable } from "@/components/charts/error-table";
import { CityExplorer } from "@/components/traces/city-explorer";
import { requireMember } from "@/lib/auth";
import { CATEGORY_NAME, PLACE_CATEGORIES } from "@/lib/dataset/modes";
import { CITY_NAME, cityOf } from "@/lib/format";
import { summarize } from "@/lib/lab/summary";
import { traceOfDay } from "@/lib/traces/build";
import { sampleRuns, viewCity } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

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
  const { area, streets, zones, places, trajectories, days } = view;
  const traces = trajectories.map((t) => { const { points, stays } = days.find((d) => d.id === t.id)!; return traceOfDay(city, { ...t, points }, { stays, every: 2 }); });
  return (
    <div className="space-y-10">
      <PageHeader title={area.name}>{area.description}</PageHeader>
      <CityExplorer key={city} name={area.name} traces={traces} zones={zones} streets={streets} places={places.filter((p) => p.category !== "HOME").map(({ name, category, at, salience, osm }) => ({ name, category, at, salience, osm }))} />
      <section><ErrorTable rows={summarize(runs).filter((r) => r.city === city)} caption="Mean error of hidden points on the move" /></section>
      <section aria-labelledby="places" className="panel p-6 sm:p-8">
        <h2 id="places" className="text-3xl font-bold">Places and zones</h2>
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
