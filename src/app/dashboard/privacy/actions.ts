"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import type { FormState } from "@/lib/form";
import { log } from "@/lib/log";
import { deletePrivacy, privacyInput, savePrivacy } from "@/lib/privacy/save";
import { rateLimit } from "@/lib/rate-limit";

export async function saveSetting(input: z.infer<typeof privacyInput>): Promise<FormState> {
  const { user } = await requireMember("/dashboard/privacy");
  const parsed = privacyInput.safeParse(input);
  if (!parsed.success) return { error: "This setting is not valid. Reload the page and try again." };
  try {
    await rateLimit("save-privacy", `${user.id}:${user.session ?? ""}`, 30, 600, "You saved many settings in a short time. Wait a few minutes, then try again.");
    const { isNew } = await savePrivacy(user, parsed.data);
    revalidatePath("/dashboard/privacy");
    return { success: isNew ? "Saved. The server calculated it again and stored its own results." : "This setting was saved before." };
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    log("error", "privacy.save_failed", { error });
    return { error: "The setting could not be saved. Try again." };
  }
}

export async function deleteSetting(id: string): Promise<FormState> {
  const { user } = await requireMember("/dashboard/privacy");
  if (!z.uuid().safeParse(id).success) return { error: "This setting does not exist." };
  await deletePrivacy(user, id);
  revalidatePath("/dashboard/privacy");
  return { success: "Deleted." };
}
