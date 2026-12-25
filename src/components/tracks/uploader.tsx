"use client";

import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState, useTransition } from "react";
import { uploadTrack } from "@/app/dashboard/tracks/actions";
import { ModeLegend } from "@/components/mode";
import { Corridor, runsOf } from "@/components/charts/corridor";
import { ColumnMatcher } from "@/components/tables/column-matcher";
import { Dropzone } from "@/components/tables/dropzone";
import { useDesk } from "@/components/tables/use-desk";
import { useTable } from "@/components/tables/use-table";
import { Button } from "@/components/ui/button";
import { controlStyles, Field, FormMessage, Input } from "@/components/ui/field";
import { MODE_NAME, MODES, type City, type Mode } from "@/lib/dataset/modes";
import type { Point } from "@/lib/dataset/simulate";
import { CITY_NAME, dayIn, duration, kilometres, offsetOf, timeIn } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { chainage } from "@/lib/geo/coords";
import type { Matching } from "@/lib/import/columns";
import { cityFor, ImportError, LIMITS, readTrack, toPoints, withoutEnds, type Fix, type Reading } from "@/lib/import/track";
import type { Detail } from "@/lib/traces/detail";
import { pickTrace, traceOf } from "@/lib/traces/trace";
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

const isTable = (file: { name: string }) => /\.(csv|tsv|txt|xlsx|xlsm|xls)$/i.test(file.name);

export function Uploader() {
  const id = useId();
  const call = useDesk();
  const people = useTable(call, "GPS", useCallback((matching: Matching) => call("gps", matching), [call]));
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<Mode>("WALK");
  const [hideEnds, setHideEnds] = useState(true);
  const [answer, setAnswer] = useState<FormState>({});
  const [pending, run] = useTransition();

  const show = (found: Reading) => { setReading(found); setTitle(found.name); setAnswer({}); setError(null); };
  const refuse = (problem: unknown) => { setReading(null); setError(problem instanceof ImportError ? problem.message : "This file could not be read."); };
  const read = (text: string, name: string) => {
    people.close();
    try { show(readTrack(text, name)); } catch (problem) { refuse(problem); }
  };
  const take = async (file: File) => {
    setReading(null);
    setError(null);
    setPerson(null);
    if (isTable(file)) return void people.open(file.name, new Uint8Array(await file.arrayBuffer()));
    if (file.size > LIMITS.fileBytes) return refuse(new ImportError(`This file is larger than ${LIMITS.fileBytes / 1e6} MB.`));
    read(await file.text(), file.name);
  };
  const example = (name: string) => run(async () => {
    const answer = await fetch(`/examples/${name}`).catch(() => null);
    if (answer?.ok) await take(new File([await answer.blob()], name));
    else refuse(new ImportError("The example could not be loaded. Try again."));
  });

  // A table becomes a track as soon as its columns are clear: that of the person with the most points, or of the one chosen.
  const { result, view } = people;
  const chosen = result ? (result.people.find((p) => p.name === person) ?? result.people[0]!).name : null;
  useEffect(() => {
    if (!result || chosen === null || !view) return;
    let current = true;
    const name = result.people.length > 1 && chosen ? `${chosen}` : view.name.replace(/\.\w+$/, "");
    call("gpsReading", chosen, name).then((found) => { if (current) show(found); }, (problem) => { if (current) refuse(problem); });
    return () => { current = false; };
  }, [call, result, chosen, view]);
  const fromTable = view !== null;
  const current = fromTable && !result ? null : reading;

  const seen = current && preview(current, hideEnds, mode);
  const usable = seen && "points" in seen ? seen : null;
  const save = () => usable && run(async () => setAnswer(await uploadTrack({ title, mode, fixes: usable.fixes.map((f) => [f.t, Number(f.lng.toFixed(6)), Number(f.lat.toFixed(6)), Math.round(f.ele)]) })));

  return (
    <div className="space-y-5">
      <Dropzone title="Drop a track here" label="Track file" busy={people.busy || pending} onFile={(file) => void take(file)} hint="GPX or GeoJSON from Strava, Garmin or OsmAnd. Or a table, as CSV or Excel, with a time, a latitude and a longitude in each row."
        accept=".gpx,.geojson,.json,.csv,.tsv,.txt,.xlsx,.xlsm,.xls,application/gpx+xml,application/geo+json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
        <Button variant="outline" onClick={() => example("zurich-simulated.gpx")}>Try a GPX file</Button>
        <Button variant="outline" onClick={() => example("yogyakarta-simulated.csv")}>Try a CSV table</Button>
      </Dropzone>
      <FormMessage>{error ?? (view ? null : people.problem)}</FormMessage>
      {view && people.matching && (
        <div className="panel space-y-5 p-5 sm:p-8">
          <ColumnMatcher kind="GPS" view={view} matching={people.matching} orderOpen={people.orderOpen} onChange={(m) => void people.match(m)} onSheet={(s) => void people.turnTo(s)} />
          <FormMessage>{people.problem}</FormMessage>
          {result && result.people.length > 1 && (
            <label className="block max-w-md"><span className="mb-2 block font-semibold">Whose track?</span>
              <select value={chosen ?? ""} onChange={(e) => setPerson(e.target.value)} className={cn(controlStyles, "h-11")}>{result.people.map((p) => <option key={p.name} value={p.name}>{p.name || "Without a name"}, {plural(p.points, "point")}</option>)}</select>
              <span className="mt-2 block text-sm text-muted">The lab works with one person at a time.</span>
            </label>
          )}
        </div>
      )}
      {current && (
        <div className="panel grid items-start gap-10 p-5 sm:p-8 xl:grid-cols-2">
          <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field id={`${id}-title`} label="Name" error={answer.fields?.title}>{(props) => <Input {...props} value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} />}</Field>
            <Field id={`${id}-mode`} label="How you travelled" hint="One way of travelling for the whole track. Stays are found by themselves.">{(props) => <select {...props} value={mode} onChange={(e) => setMode(e.target.value as Mode)} className={cn(controlStyles, "h-11")}>{MODES.map((m) => <option key={m} value={m}>{MODE_NAME[m]}</option>)}</select>}</Field>
            <label className="flex items-start gap-3"><input type="checkbox" checked={hideEnds} onChange={(e) => setHideEnds(e.target.checked)} className="mt-1 size-4 accent-ink" /><span>Leave out everything within 200 m of the first and the last point<span className="block text-sm text-muted">They are often somebody&apos;s home. The points are removed here, before anything is sent.</span></span></label>
            {seen && "problem" in seen && <FormMessage>{seen.problem}</FormMessage>}
            <FormMessage>{answer.error}</FormMessage>
            <Button type="submit" disabled={!usable || pending}>{pending && <LoaderCircle className="animate-spin" aria-hidden />}Save and open in the lab</Button>
          </form>
          {usable && <Seen {...usable} left={current.left} />}
        </div>
      )}
    </div>
  );
}

function Seen({ city, points, left }: { city: City; points: Point[]; left: Reading["left"] }) {
  const [first, last] = [points[0]!, points.at(-1)!].map((p) => new Date(p.timestamp));
  const stays = points.filter((p, i) => p.mode === "STAY" && points[i - 1]?.mode !== "STAY").length;
  const runs = runsOf(points);
  const trace = useMemo(() => traceOf({ label: "Your track", title: "As it will be saved", simulated: false, day: dayIn(city, new Date(points[0]!.timestamp)), utcOffset: offsetOf(city, new Date(points[0]!.timestamp)), points }, 1), [city, points]);
  const pick = useMemo(() => pickTrace([trace]), [trace]);
  const [picked, setPicked] = useState<{ of: typeof trace; detail: Detail } | null>(null);
  const notes = [
    left.withoutTime > 0 && `${plural(left.withoutTime, "point")} without a time left out.`,
    left.sameSecond > 0 && `${plural(left.sameSecond, "point")} from the same second as another left out.`,
    left.thinned > 0 && `Thinned to ${formatCount(LIMITS.points)} points, evenly over the track.`,
  ].filter(Boolean);
  return (
    <figure>
      <Corridor streets={[]} focus={points.map((p) => [p.lng, p.lat])} tracks={[{ label: "Your track", runs }]} label="Plan of your track" width={560} maxHeight={380} picking={{ pick, detail: picked?.of === trace ? picked.detail : null, onDetail: (d) => setPicked(d && { of: trace, detail: d }), hint: true }} />
      <figcaption className="mt-3 space-y-2">
        <ModeLegend modes={MODES.filter((m) => runs.some((r) => r.mode === m))} />
        <p>{CITY_NAME[city]}, {dayIn(city, first!)}, {timeIn(city, first!)} to {timeIn(city, last!)}. {plural(points.length, "point")} over {kilometres(chainage(points.map((p) => [p.lng, p.lat])).at(-1)!)} and {duration((last!.getTime() - first!.getTime()) / 1000)}, with {plural(stays, "stay")} of ten minutes or more.</p>
        {notes.length > 0 && <p className="text-sm text-muted">{notes.join(" ")}</p>}
      </figcaption>
    </figure>
  );
}
