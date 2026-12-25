"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import type { FormState } from "@/lib/form";
import { deleteExperiment, saveExperiment, saveInput } from "@/lib/lab/save";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";

export async function saveRun(input: z.infer<typeof saveInput>): Promise<FormState> {
  const { user } = await requireMember("/dashboard/reconstruction");
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) return { error: "This setup is not valid. Reload the page and try again." };
  try {
    await rateLimit("save-run", `${user.id}:${user.session ?? ""}`, 30, 600, "You saved many experiments in a short time. Wait a few minutes, then try again.");
    const { isNew } = await saveExperiment(user, parsed.data);
    revalidatePath("/dashboard/reconstruction");
    return { success: isNew ? "Saved. The server calculated it again and stored its own results." : "This setup was saved before." };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    log("error", "lab.save_failed", { error });
    return { error: "The experiment could not be saved. Try again." };
  }
}

export async function deleteRun(id: string): Promise<FormState> {
  const { user } = await requireMember("/dashboard/reconstruction");
  if (!z.uuid().safeParse(id).success) return { error: "This experiment does not exist." };
  await deleteExperiment(user, id);
  revalidatePath("/dashboard/reconstruction");
  return { success: "Deleted." };
}
