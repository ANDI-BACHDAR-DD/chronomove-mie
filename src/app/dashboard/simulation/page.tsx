import type { Metadata } from "next";
import { Corridor } from "@/components/charts/corridor";
import { Simulator } from "@/components/whatif/simulator";
import { requireMember } from "@/lib/auth";
import { pathOf } from "@/lib/charts/plan";
import { CITIES, type City } from "@/lib/dataset/modes";
import { placesOf, routesOf } from "@/lib/dataset/source";
import { CITY_NAME } from "@/lib/format";
import { readSetup } from "@/lib/whatif/setup";
import { FACTS } from "@/lib/whatif/sources";

export const metadata: Metadata = { title: "What if" };

export default async function SimulationPage({ searchParams }: PageProps<"/dashboard/simulation">) {
  const start = readSetup(await searchParams);
  await requireMember("/dashboard/simulation");
  const map = (city: City) => {
    const { corridor } = FACTS[city];
    const lane = routesOf(city).find((r) => r.id === corridor.route)!.line;
    const campus = placesOf(city).find((p) => p.key === corridor.zone)!;
    return (
      <Corridor streets={routesOf(city).map((r) => r.line)} zones={[{ name: campus.zone!, ring: campus.polygon! }]} places={placesOf(city).filter((p) => p.category !== "HOME").map(({ name, category, at, salience }) => ({ name, category, at, salience }))}
        focus={[...lane, ...campus.polygon!]} width={420} maxHeight={420} label={`Plan of the corridor in ${CITY_NAME[city]}: ${corridor.name}`}>
        {(f) => <><path d={`${pathOf(f, campus.polygon!)}Z`} fill="var(--color-car)" fillOpacity="0.14" stroke="var(--color-car)" strokeWidth="2" strokeDasharray="6 4" /><path d={pathOf(f, lane)} fill="none" stroke="var(--color-bike)" strokeWidth="4.500" strokeLinejoin="round" /></>}
      </Corridor>
    );
  };
  return (
    <div>
      <header className="mb-10">
        <h1 className="text-4xl font-bold tracking-tight">What if?</h1>
        <p className="mt-3 max-w-[70ch] text-lg text-muted">Close a campus to cars, make trams and buses cheaper, or build a cycle lane. Who would change, and how much CO2 would that save?</p>
      </header>
      <Simulator start={start} maps={Object.fromEntries(CITIES.map((c) => [c, map(c)])) as Record<City, React.ReactNode>} />
    </div>
  );
}
