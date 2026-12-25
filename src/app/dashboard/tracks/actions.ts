"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fieldErrors, type FormState } from "@/lib/form";
import { deleteTrack, saveTrack, trackInput, type TrackInput } from "@/lib/import/save";
import { log } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function uploadTrack(input: TrackInput): Promise<FormState> {
  const { user } = await requireMember("/dashboard/tracks");
  const parsed = trackInput.safeParse(input);
  if (!parsed.success) {
    const { title } = fieldErrors(parsed.error);
    return title ? { fields: { title } } : { error: "The points of this track are not valid. Choose the file again." };
  }
  let id: string;
  try {
    // The demo account is shared and anyone can open it, so its limit is per network.
    await rateLimit("upload", user.isDemo ? clientIp(await headers()) : user.id, 20, 3600, "You added many tracks in the last hour. Try again later.");
    id = await saveTrack(user, parsed.data);
  } catch (error) {
    if (error instanceof AppError) return { error: error.message };
    log("error", "tracks.save_failed", { error });
    return { error: "The track could not be saved. Try again." };
  }
  redirect(`/dashboard/reconstruction?t=${id}`);
}

export async function removeTrack(id: string): Promise<FormState> {
  const { user } = await requireMember("/dashboard/tracks");
  if (!z.uuid().safeParse(id).success) return { error: "This track does not exist." };
  await deleteTrack(user, id);
  revalidatePath("/dashboard/tracks");
  return { success: "Deleted." };
}
