"use client";

import { useState, useTransition } from "react";
import { removeTrack } from "@/app/dashboard/tracks/actions";

export function RemoveTrack({ id, label, saved }: { id: string; label: string; saved: number }) {
  const [asking, setAsking] = useState(false);
  const [pending, run] = useTransition();
  if (!asking) return <button type="button" onClick={() => setAsking(true)} className="text-danger underline underline-offset-4">Delete<span className="sr-only"> {label}</span></button>;
  return (
    <span role="group" aria-label={`Delete ${label}`} className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>Delete {label}{saved > 0 && ` and its ${saved} saved ${saved === 1 ? "experiment" : "experiments"}`}? This cannot be undone.</span>
      <button type="button" autoFocus disabled={pending} onClick={() => run(async () => { await removeTrack(id); })} className="font-semibold text-danger underline underline-offset-4">{pending ? "Deleting" : "Delete it"}</button>
      <button type="button" onClick={() => setAsking(false)} className="underline underline-offset-4">Keep it</button>
    </span>
  );
}
