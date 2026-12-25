import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { toTrack } from "../dataset/build";
import { asUser, idOf, sessionOf, type Actor } from "../db/client";
import { studyAreas, trajectories } from "../db/schema";
import { AppError } from "../errors";
import { DROPOUT_PATTERNS } from "./dropout";
import { DRAWS, RATE, seedKey, seedOf } from "./setup";
import { labView, networkFor } from "./view";

export const saveInput = z.object({ trajectory: z.uuid(), rate: z.int().min(RATE.min).max(RATE.max), pattern: z.enum(DROPOUT_PATTERNS), draw: z.int().min(1).max(DRAWS) });
export const MOST_SAVED = 100;

/**
 * Saves an experiment. The browser sends only the setup: the server hides the same points again and calculates the results
 * itself, so a stored number is always one that this code made.
 */
export async function saveExperiment(actor: Actor, input: z.infer<typeof saveInput>): Promise<{ id: string; isNew: boolean }> {
  const { trajectory, ...setup } = saveInput.parse(input);
  const found = await asUser(actor, async (tx) => (await tx.select({ id: trajectories.id, label: trajectories.agentLabel, simulated: trajectories.isSample, areaId: trajectories.studyAreaId, city: studyAreas.cityCode, points: trajectories.pointsJson })
    .from(trajectories).innerJoin(studyAreas, eq(studyAreas.id, trajectories.studyAreaId)).where(eq(trajectories.id, trajectory)))[0]);
  if (!found) throw new AppError(404, "NOT_FOUND", "This trajectory no longer exists.");
  const rate = setup.rate / 100;
  const seed = seedOf(seedKey(found), setup.pattern, rate, setup.draw);

  const earlier = () => asUser(actor, (tx) => tx.execute<{ id: string; seed: string; trajectory_id: string }>(sql`select id, seed, trajectory_id from chronomove.benchmark_runs where not is_sample`));
  const saved = await earlier();
  const same = saved.find((r) => r.trajectory_id === trajectory && r.seed === seed);
  if (same) return { id: same.id, isNew: false };
  if (saved.length >= MOST_SAVED) throw new AppError(409, "TOO_MANY", `You have ${MOST_SAVED} saved experiments. Delete one to make room.`);

  const { result } = labView(toTrack(found.points), networkFor(found.city), seedKey(found), setup);
  const [row] = await asUser(actor, (tx) => tx.execute<{ id: string }>(sql`
    insert into chronomove.benchmark_runs (owner_id, study_area_id, trajectory_id, dropout_rate, dropout_pattern, seed, hidden_points, gaps, metrics_by_method, statistical_tests, session_key)
    values (${idOf(actor)}, ${found.areaId}, ${trajectory}, ${rate}, ${setup.pattern}, ${seed}, ${result.hidden}, ${result.gaps}, ${JSON.stringify(result.metrics)}::jsonb, ${JSON.stringify(result.tests)}::jsonb, ${sessionOf(actor)}) returning id`));
  return { id: row!.id, isNew: true };
}

/** Row-level security keeps this to the person's own experiments. The samples cannot be deleted. */
export const deleteExperiment = (actor: Actor, id: string) => asUser(actor, async (tx) => (await tx.execute(sql`delete from chronomove.benchmark_runs where id = ${id} returning id`)).length > 0);
