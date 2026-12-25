import { sql } from "drizzle-orm";
import { z } from "zod";
import { CITIES } from "../dataset/modes";
import { asUser, idOf, sessionOf, type Actor } from "../db/client";
import { AppError } from "../errors";
import { outcomeOf } from "./outcome";
import { DRAWS, EPSILON, REPORTING } from "./sandbox";

export const privacyInput = z.object({ city: z.enum(CITIES), epsilon: z.number().min(EPSILON.min).max(EPSILON.max), adaptive: z.boolean(), reporting: z.enum(REPORTING) });
export const MOST_PRIVACY = 100;

/** As with the lab, the browser sends the setting and the server calculates what is stored. */
export async function savePrivacy(actor: Actor, input: z.infer<typeof privacyInput>): Promise<{ id: string; isNew: boolean }> {
  const { city, ...setup } = privacyInput.parse(input);
  const epsilon = Number(setup.epsilon.toPrecision(3));
  const saved = await asUser(actor, (tx) => tx.execute<{ id: string; same: boolean }>(sql`
    select p.id, a.city_code = ${city} and p.epsilon = ${epsilon} and p.adaptive_mode = ${setup.adaptive} and p.reporting = ${setup.reporting} as same
    from chronomove.privacy_experiments p join chronomove.study_areas a on a.id = p.study_area_id where not p.is_sample`));
  const same = saved.find((r) => r.same);
  if (same) return { id: same.id, isNew: false };
  if (saved.length >= MOST_PRIVACY) throw new AppError(409, "TOO_MANY", `You have ${MOST_PRIVACY} saved settings. Delete one to make room.`);
  const outcome = outcomeOf(city, { ...setup, epsilon });
  const [row] = await asUser(actor, (tx) => tx.execute<{ id: string }>(sql`
    insert into chronomove.privacy_experiments (owner_id, study_area_id, epsilon, adaptive_mode, reporting, seed, reidentification_risk_pct, utility_retention_pct, session_key)
    select ${idOf(actor)}, a.id, ${epsilon}, ${setup.adaptive}, ${setup.reporting}, ${`${city}:0-${DRAWS - 1}`}, ${outcome.riskPct}, ${outcome.utilityPct}, ${sessionOf(actor)}
    from chronomove.study_areas a where a.is_sample and a.city_code = ${city} returning id`));
  if (!row) throw new AppError(503, "NOT_READY", "The study areas are not ready yet. Try again in a minute.");
  return { id: row.id, isNew: true };
}

export const deletePrivacy = (actor: Actor, id: string) => asUser(actor, async (tx) => (await tx.execute(sql`delete from chronomove.privacy_experiments where id = ${id} returning id`)).length > 0);
