import { cache } from "react";
import { unpack, type PackedTrajectory } from "../dataset/build";
import generated from "../dataset/generated/trajectories.json";
import { CITIES } from "../dataset/modes";
import { UTC_OFFSET } from "../dataset/plan";
import { routesOf } from "../dataset/source";
import { CITY_NAME } from "../format";
import { buildCube, type Cube } from "./cube";

/** The ten days of the committed dataset, with their points. */
export const benchmarkTracks = cache(() => (generated as unknown as PackedTrajectory[]).map((t) => ({ city: t.city, label: t.label, title: t.title, points: unpack(t) })));

/** The two cities of the benchmark as space-time cubes, straight from the committed dataset. */
export const benchmarkCubes = cache((): Cube[] =>
  CITIES.map((city) => buildCube(CITY_NAME[city],
    benchmarkTracks().filter((t) => t.city === city).map((t) => ({ ...t, utcOffset: UTC_OFFSET[city] })),
    routesOf(city).map((r) => r.line))));
