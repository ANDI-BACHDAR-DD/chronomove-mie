import type { Metadata } from "next";
import { LaneMap } from "@/components/whatif/lane-map";
import { Simulator } from "@/components/whatif/simulator";
import { requireMember } from "@/lib/auth";
import { CITIES, type City } from "@/lib/dataset/modes";
import { placesOf, routesOf } from "@/lib/dataset/source";
import { CITY_NAME } from "@/lib/format";
import { readSetup } from "@/lib/whatif/setup";
import { FACTS } from "@/lib/whatif/sources";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "What if" };

export default async function SimulationPage({ searchParams }: PageProps<"/dashboard/simulation">) {
  const start = readSetup(await searchParams);
  await requireMember("/dashboard/simulation");
  const map = (city: City) => {
    const { corridor } = FACTS[city];
    const lane = routesOf(city).find((r) => r.id === corridor.route)!.line;
    const campus = placesOf(city).find((p) => p.key === corridor.zone)!;
    return <LaneMap key={city} name={corridor.name} label={`Plan of the corridor in ${CITY_NAME[city]}: ${corridor.name}`} lane={lane} zone={{ name: campus.zone!, ring: campus.polygon! }} streets={routesOf(city).map((r) => r.line)} places={placesOf(city).filter((p) => p.category !== "HOME").map(({ name, category, at, salience }) => ({ name, category, at, salience }))} />;
  };
  return (
    <div>
      <PageHeader title="What if?">Close a campus to cars, make trams and buses cheaper, or build a cycle lane. Who would change, and how much CO2 would that save?</PageHeader>
      <Simulator start={start} maps={Object.fromEntries(CITIES.map((c) => [c, map(c)])) as Record<City, React.ReactNode>} />
    </div>
  );
}
