import { sql } from "drizzle-orm";
import { z } from "zod";
import { MODES } from "../dataset/modes";
import { asUser, idOf, sessionOf, type Actor } from "../db/client";
import { AppError } from "../errors";
import { cityFor, ImportError, LIMITS, toPoints } from "./track";

const YEAR_2100 = 4_102_444_800;
export const trackInput = z.object({
  title: z.string().trim().min(2, "Enter at least 2 characters.").max(120, "Use at most 120 characters."),
  mode: z.enum(MODES),
  /** Seconds since 1970, longitude, latitude, height. */
  fixes: z.array(z.tuple([z.int().min(0).max(YEAR_2100), z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-10_000).max(10_000)])).min(LIMITS.fewest).max(LIMITS.points)
    .refine((fixes) => fixes.every((f, i) => i === 0 || f[0] > fixes[i - 1]![0]), "The points are not in order of time."),
});
export type TrackInput = z.infer<typeof trackInput>;
export const MOST_TRACKS = 10;

/** Keeps a track as a trajectory of its own. City, speeds and stays are worked out here, whatever the browser showed. */
export async function saveTrack(actor: Actor, input: TrackInput): Promise<string> {
  const { title, mode, fixes: packed } = trackInput.parse(input);
  const fixes = packed.map(([t, lng, lat, ele]) => ({ t, lng, lat, ele }));
  let city;
  try {
    city = cityFor(fixes);
  } catch (error) {
    if (error instanceof ImportError) throw new AppError(422, "UNUSABLE_TRACK", error.message);
    throw error;
  }
  const points = JSON.stringify(toPoints(fixes, mode));
  return asUser(actor, async (tx) => {
    const own = await tx.execute<{ label: string }>(sql`select agent_label as label from chronomove.trajectories where not is_sample`);
    if (own.length >= MOST_TRACKS) throw new AppError(409, "TOO_MANY", `You have ${MOST_TRACKS} tracks. Delete one to make room.`);
    const number = Math.max(0, ...own.map((t) => Number(/^GPS-(\d+)$/.exec(t.label)?.[1] ?? 0))) + 1;
    const [row] = await tx.execute<{ id: string }>(sql`
      insert into chronomove.trajectories (owner_id, study_area_id, agent_label, title, source, primary_mode, points_json, session_key)
      select ${idOf(actor)}, a.id, ${`GPS-${String(number).padStart(2, "0")}`}, ${title}, 'UPLOADED', ${mode}, ${points}::jsonb, ${sessionOf(actor)}
      from chronomove.study_areas a where a.is_sample and a.city_code = ${city} returning id`);
    if (!row) throw new AppError(503, "NOT_READY", "The study areas are not ready yet. Try again in a minute.");
    return row.id;
  });
}

/** Takes its saved experiments along. */
export const deleteTrack = (actor: Actor, id: string) => asUser(actor, async (tx) => (await tx.execute(sql`delete from chronomove.trajectories where id = ${id} returning id`)).length > 0);
