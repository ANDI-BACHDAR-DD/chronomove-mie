import { sql } from "drizzle-orm";
import type { LngLat } from "../geo/coords";

/** Values for PostGIS columns. Everything goes in as a parameter. */
const geometry = (type: string, coordinates: unknown) => sql`extensions.st_setsrid(extensions.st_geomfromgeojson(${JSON.stringify({ type, coordinates })}), 4326)`;

export const point = (p: LngLat) => geometry("Point", p);
export const lineString = (line: readonly LngLat[]) => geometry("LineString", line);
export const polygon = (ring: readonly LngLat[]) => geometry("Polygon", [ring]);
