import type { Metadata } from "next";
import { CitySwitch } from "@/components/city-switch";
import { CubeExplorerLoader } from "@/components/spacetime/explorer-loader";
import { requireMember } from "@/lib/auth";
import { buildCube } from "@/lib/charts/cube";
import { placesOf, routesOf } from "@/lib/dataset/source";
import { CITY_NAME, cityOf, offsetOf } from "@/lib/format";
import { personOf } from "@/lib/spacetime/people";
import { viewDays } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Space-time cube" };

export default async function SpaceTimePage({ searchParams }: PageProps<"/dashboard/spacetime">) {
  const query = await searchParams;
  const { user } = await requireMember("/dashboard/spacetime");
  const city = (typeof query.city === "string" && cityOf(query.city)) || "ZRH";
  const days = await viewDays(user, city);
  const people = days.map((d) => personOf(city, d));
  const all = people.flatMap((p) => p.path.points);
  const edge = (i: 0 | 1, pick: (a: number, b: number) => number) => all.reduce((x, p) => pick(x, p[i]), all[0]![i]);
  return (
    <div>
      <PageHeader title="Space-time cube" controls={<CitySwitch city={city} path="/dashboard/spacetime" />}>The ground is a map of {CITY_NAME[city]}, and height is the time of day. Whoever stays goes straight up. Move the yellow plane through the day.</PageHeader>
      <CubeExplorerLoader city={city} people={people} places={placesOf(city).filter((p) => p.category !== "HOME").map(({ name, at }) => ({ name, at }))}
        streets={routesOf(city).map((r) => r.line)} cube={buildCube(CITY_NAME[city], days.map((d) => ({ label: d.label, title: d.title, utcOffset: offsetOf(city, new Date(d.points[0]!.timestamp)), points: d.points })), routesOf(city).map((r) => r.line))}
        bounds={[edge(0, Math.min), edge(1, Math.min), edge(0, Math.max), edge(1, Math.max)]} />
    </div>
  );
}
