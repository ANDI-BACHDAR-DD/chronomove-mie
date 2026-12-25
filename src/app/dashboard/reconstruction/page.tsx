import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LabLoader } from "@/components/lab/lab-loader";
import { MethodNotes } from "@/components/method-notes";
import { requireMember } from "@/lib/auth";
import { toTrack } from "@/lib/dataset/build";
import { routesOf } from "@/lib/dataset/source";
import { seedKey, setupFrom } from "@/lib/lab/setup";
import { formatAgo } from "@/lib/utils";
import { labChoices, viewLab } from "@/lib/workspace";

export const metadata: Metadata = { title: "Reconstruction lab" };

export default async function ReconstructionPage({ searchParams }: PageProps<"/dashboard/reconstruction">) {
  const query = await searchParams;
  const { user } = await requireMember("/dashboard/reconstruction");
  const choices = await labChoices(user);
  const wanted = query.t === undefined ? choices[0]?.id : z.uuid().safeParse(query.t).data;
  const chosen = choices.find((c) => c.id === wanted);
  const found = chosen && (await viewLab(user, chosen.id));
  if (!found) notFound();
  return (
    <div className="space-y-14">
      <div>
        <header className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight">Reconstruction lab</h1>
          <p className="mt-3 max-w-[70ch] text-lg text-muted">Hide points of a track and watch five methods bring them back. Because the lost positions are known, every error can be measured.</p>
        </header>
        <LabLoader choices={choices} chosen={chosen} seedKey={seedKey(found)} start={setupFrom(query)}
          points={toTrack(found.points).map((p) => [p.t, p.at[0], p.at[1], p.moving ? 1 : 0])} streets={routesOf(found.city).map((r) => r.line)}
          saved={found.saved.map(({ createdAt, ...s }) => ({ ...s, ago: formatAgo(createdAt) }))} />
      </div>
      <section aria-labelledby="methods"><h2 id="methods" className="text-2xl font-bold tracking-tight">The five methods</h2><div className="mt-5"><MethodNotes /></div>
        <p className="mt-6 max-w-[72ch] text-muted">Map matching and ACGI-2 know the streets of this site&apos;s 19 routes, not every street of the two cities. On a track of your own that leaves them, map matching has no answer there and ACGI-2 works without streets.</p>
      </section>
    </div>
  );
}
