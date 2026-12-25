import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SandboxLoader } from "@/components/privacy/sandbox-loader";
import { TrackPicker } from "@/components/track-picker";
import { requireMember } from "@/lib/auth";
import { toTrack, type PrivacyCurve } from "@/lib/dataset/build";
import generated from "@/lib/dataset/generated/privacy.json";
import { placesOf, routesOf } from "@/lib/dataset/source";
import { formatAgo } from "@/lib/utils";
import { labChoices, savedPrivacy, viewLab } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage({ searchParams }: PageProps<"/dashboard/privacy">) {
  const { t } = await searchParams;
  const { user } = await requireMember("/dashboard/privacy");
  const choices = await labChoices(user);
  const wanted = t === undefined ? choices[0]?.id : z.uuid().safeParse(t).data;
  const chosen = choices.find((c) => c.id === wanted);
  const found = chosen && (await viewLab(user, chosen.id));
  if (!found) notFound();
  const saved = await savedPrivacy(user, found.city);
  return (
    <div>
      <PageHeader title="Privacy" controls={<TrackPicker choices={choices} chosen={chosen} path="/dashboard/privacy" />}>Move every position by random noise before it leaves the phone. How much is enough to hide a home, and what is the data still good for?</PageHeader>
      <SandboxLoader city={found.city} label={found.label} simulated={found.simulated} points={toTrack(found.points).map((p) => [p.t, p.at[0], p.at[1], p.moving ? 1 : 0])} places={placesOf(found.city)} streets={routesOf(found.city).map((r) => r.line)}
        curves={(generated as unknown as PrivacyCurve[]).filter((c) => c.city === found.city)} saved={saved.map(({ createdAt, ...s }) => ({ ...s, ago: formatAgo(createdAt) }))} />
    </div>
  );
}
