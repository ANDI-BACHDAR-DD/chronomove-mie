"use client";

import { FileUp, LoaderCircle } from "lucide-react";
import { useId, useRef, useState, useTransition, type DragEvent } from "react";
import { uploadTrack } from "@/app/dashboard/tracks/actions";
import { ModeLegend } from "@/components/mode";
import { Corridor, runsOf } from "@/components/charts/corridor";
import { Button } from "@/components/ui/button";
import { controlStyles, Field, FormMessage, Input } from "@/components/ui/field";
import { MODE_NAME, MODES, type City, type Mode } from "@/lib/dataset/modes";
import type { Point } from "@/lib/dataset/simulate";
import { CITY_NAME, dayIn, duration, kilometres, timeIn } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { chainage } from "@/lib/geo/coords";
import { cityFor, ImportError, LIMITS, readTrack, toPoints, withoutEnds, type Fix, type Reading } from "@/lib/import/track";
import { cn, formatCount, plural } from "@/lib/utils";

/** What the track looks like with the choices made so far, or why it cannot be used. */
function preview(reading: Reading, hideEnds: boolean, mode: Mode): { fixes: Fix[]; city: City; points: Point[] } | { problem: string } {
  const fixes = hideEnds ? withoutEnds(reading.fixes) : reading.fixes;
  try {
    return { fixes, city: cityFor(fixes), points: toPoints(fixes, mode) };
  } catch (error) {
    if (!(error instanceof ImportError)) throw error;
    return { problem: hideEnds && fixes.length < reading.fixes.length ? `${error.message} This is after leaving out both ends.` : error.message };
  }
}

export function Uploader() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<Mode>("WALK");
  const [hideEnds, setHideEnds] = useState(true);
  const [answer, setAnswer] = useState<FormState>({});
  const [pending, run] = useTransition();

  const read = (text: string, name: string) => {
    setAnswer({});
    try {
      const found = readTrack(text, name);
      setReading(found);
      setTitle(found.name);
      setError(null);
    } catch (problem) {
      setReading(null);
      setError(problem instanceof ImportError ? problem.message : "This file could not be read.");
    }
  };
  const take = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LIMITS.fileBytes) return setError(`This file is larger than ${LIMITS.fileBytes / 1e6} MB.`);
    read(await file.text(), file.name);
  };
  const example = () => run(async () => {
    const answer = await fetch("/examples/zurich-simulated.gpx").catch(() => null);
    if (answer?.ok) read(await answer.text(), "zurich-simulated.gpx");
    else setError("The example could not be loaded. Try again.");
  });
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
  };

  const seen = reading && preview(reading, hideEnds, mode);
  const usable = seen && "points" in seen ? seen : null;
  const save = () => usable && run(async () => setAnswer(await uploadTrack({ title, mode, fixes: usable.fixes.map((f) => [f.t, Number(f.lng.toFixed(6)), Number(f.lat.toFixed(6)), Math.round(f.ele)]) })));

  return (
    <div className="space-y-8">
      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} className={cn("rounded border-2 border-dashed border-[#7d8a96] px-6 py-10 text-center", over && "border-ink bg-ground")}>
        <FileUp className="mx-auto size-8" aria-hidden />
        <p className="mt-3 text-lg font-semibold">Drop a GPX or GeoJSON file here</p>
        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <Button onClick={() => input.current?.click()}>Choose a file</Button>
          <Button variant="link" size="inline" onClick={example}>Use a simulated example</Button>
        </p>
        <input ref={input} type="file" accept=".gpx,.geojson,.json,application/gpx+xml,application/geo+json" className="sr-only" tabIndex={-1} aria-label="Track file" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {error && <FormMessage>{error}</FormMessage>}
      {reading && (
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field id={`${id}-title`} label="Name" error={answer.fields?.title}>{(props) => <Input {...props} value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} />}</Field>
            <Field id={`${id}-mode`} label="How you travelled" hint="One way of travelling for the whole track. Stays are found by themselves.">{(props) => <select {...props} value={mode} onChange={(e) => setMode(e.target.value as Mode)} className={cn(controlStyles, "h-11")}>{MODES.map((m) => <option key={m} value={m}>{MODE_NAME[m]}</option>)}</select>}</Field>
            <label className="flex items-start gap-3"><input type="checkbox" checked={hideEnds} onChange={(e) => setHideEnds(e.target.checked)} className="mt-1 size-4 accent-ink" /><span>Leave out everything within 200 m of the first and the last point<span className="block text-sm text-muted">They are often somebody&apos;s home. The points are removed here, before anything is sent.</span></span></label>
            {seen && "problem" in seen && <FormMessage>{seen.problem}</FormMessage>}
            <FormMessage>{answer.error}</FormMessage>
            <Button type="submit" disabled={!usable || pending}>{pending && <LoaderCircle className="animate-spin" aria-hidden />}Save and open in the lab</Button>
          </form>
          {usable && <Seen {...usable} left={reading.left} />}
        </div>
      )}
    </div>
  );
}

function Seen({ city, points, left }: { city: City; points: Point[]; left: Reading["left"] }) {
  const [first, last] = [points[0]!, points.at(-1)!].map((p) => new Date(p.timestamp));
  const stays = points.filter((p, i) => p.mode === "STAY" && points[i - 1]?.mode !== "STAY").length;
  const runs = runsOf(points);
  const notes = [
    left.withoutTime > 0 && `${plural(left.withoutTime, "point")} without a time left out.`,
    left.sameSecond > 0 && `${plural(left.sameSecond, "point")} from the same second as another left out.`,
    left.thinned > 0 && `Thinned to ${formatCount(LIMITS.points)} points, evenly over the track.`,
  ].filter(Boolean);
  return (
    <figure>
      <Corridor streets={[]} focus={points.map((p) => [p.lng, p.lat])} tracks={[{ label: "Your track", runs }]} label="Plan of your track" width={560} maxHeight={380} />
      <figcaption className="mt-3 space-y-2">
        <ModeLegend modes={MODES.filter((m) => runs.some((r) => r.mode === m))} />
        <p>{CITY_NAME[city]}, {dayIn(city, first!)}, {timeIn(city, first!)} to {timeIn(city, last!)}. {plural(points.length, "point")} over {kilometres(chainage(points.map((p) => [p.lng, p.lat])).at(-1)!)} and {duration((last!.getTime() - first!.getTime()) / 1000)}, with {plural(stays, "stay")} of ten minutes or more.</p>
        {notes.length > 0 && <p className="text-sm text-muted">{notes.join(" ")}</p>}
      </figcaption>
    </figure>
  );
}
