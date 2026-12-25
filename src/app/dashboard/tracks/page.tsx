import type { Metadata } from "next";
import Link from "next/link";
import { ModeMark } from "@/components/mode";
import { RemoveTrack } from "@/components/tracks/remove-track";
import { Uploader } from "@/components/tracks/uploader";
import { requireMember } from "@/lib/auth";
import { CITY_NAME, dayIn, duration, kilometres } from "@/lib/format";
import { formatCount } from "@/lib/utils";
import { ownTracks } from "@/lib/workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "GPS tracks" };

export default async function TracksPage() {
  const { user } = await requireMember("/dashboard/tracks");
  const tracks = await ownTracks(user);
  return (
    <div className="space-y-12">
      <PageHeader title="GPS tracks">Try the five methods on a track you recorded in or around Zurich or Yogyakarta.</PageHeader>
      <Uploader />
      {tracks.length > 0 && (
        <section aria-labelledby="own">
          <h2 id="own" className="text-3xl font-bold">Saved tracks</h2>
          <ul className="panel mt-5 divide-y px-6 sm:px-8">
            {tracks.map((t) => (
              <li key={t.id} className="py-5">
                <p className="flex items-center gap-3 text-sm"><ModeMark mode={t.mode} /><b>{t.label}</b><span className="text-muted">{CITY_NAME[t.city]}, {dayIn(t.city, t.startedAt)}</span></p>
                <p className="mt-1 text-lg font-semibold break-words">{t.title}</p>
                <p className="mt-0.5 text-sm text-muted">{kilometres(t.metres)} in {duration(t.seconds)} with all stays, {formatCount(t.points)} points</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <Link href={`/dashboard/reconstruction?t=${t.id}`} className="font-semibold underline underline-offset-4">Open in the lab</Link>
                  <Link href={`/dashboard/trajectories/${t.id}`} className="underline underline-offset-4">See the whole day</Link>
                  <RemoveTrack id={t.id} label={t.label} saved={t.saved} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="private" className="max-w-[72ch]">
        <h2 id="private" className="text-3xl font-bold">Who can see it</h2>
        <p className="mt-3">Your file is read in this browser, a table as well. Only the points in the preview are sent and stored, and only you can open them: they are in no average and on no other page. {user.isDemo ? "In the demo, tracks are kept for this visit and deleted after a day at the earliest, when the next visitor opens the demo. Use the simulated example, or an account of your own, if a track says where you live." : "Deleting a track also deletes the experiments saved with it."}</p>
      </section>
    </div>
  );
}
