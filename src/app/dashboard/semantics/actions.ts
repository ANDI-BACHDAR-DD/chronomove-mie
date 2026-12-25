"use server";

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { geminiModels } from "@/lib/ai/model";
import { requireMember } from "@/lib/auth";
import { toTrack } from "@/lib/dataset/build";
import { asServer } from "@/lib/db/client";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { worldOf } from "@/lib/semantics/check";
import { inferDay } from "@/lib/semantics/infer";
import { waysOf } from "@/lib/wayfinding/facts";
import { factsFor, narrate, PROMPT_VERSION, type Narrative } from "@/lib/wayfinding/narrate";
import { viewLab } from "@/lib/workspace";

const input = z.strictObject({ trajectory: z.uuid(), way: z.int().min(0).max(50) });

/** Asks the AI to tell one way of a day. The facts are worked out again here, so the browser cannot put words into the question. */
export async function tellWay(question: z.infer<typeof input>): Promise<{ narrative: Narrative } | { error: string }> {
  const { user } = await requireMember("/dashboard/semantics");
  const parsed = input.safeParse(question);
  if (!parsed.success) return { error: "This way does not exist. Reload the page." };
  try {
    const found = await viewLab(user, parsed.data.trajectory);
    if (!found) throw new AppError(404, "NOT_FOUND", "This trajectory no longer exists.");
    const track = toTrack(found.points);
    const world = worldOf(found.city);
    const way = waysOf(inferDay(track, world), track, world.places)[parsed.data.way];
    if (!way) throw new AppError(404, "NOT_FOUND", "This way does not exist. Reload the page.");
    const models = geminiModels();
    const key = createHash("sha256").update(JSON.stringify([PROMPT_VERSION, factsFor(way)])).digest("base64url");
    const [kept] = await asServer((tx) => tx.execute<{ answer: Narrative | null }>(sql`select chronomove_private.ai_answer(${key}) as answer`));
    if (kept?.answer) return { narrative: kept.answer };
    await rateLimit("ai", user.isDemo ? clientIp(await headers()) : user.id, 12, 3600, "You asked for many texts in the last hour. Try again later, or use the plain sentences.");
    // The free quota is shared by everybody, so a day has a limit as well.
    await rateLimit("ai-day", "everyone", 200, 86_400, "The AI has written enough for today. The plain sentences say the same.");
    const narrative = await narrate(models, way);
    await asServer((tx) => tx.execute(sql`select chronomove_private.keep_ai_answer(${key}, ${JSON.stringify(narrative)}::text::jsonb)`));
    return { narrative };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    log("error", "wayfinding.failed", { error });
    return { error: "The text could not be written. Try again." };
  }
}
