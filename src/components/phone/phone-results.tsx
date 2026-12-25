"use client";

import { Download, LoaderCircle } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { Call } from "@/components/tables/use-desk";
import { useAnswer } from "@/components/tables/use-answer";
import { Button } from "@/components/ui/button";
import { controlStyles, FormMessage } from "@/components/ui/field";
import { Segments } from "@/components/ui/segments";
import { arc } from "@/lib/charts/arc";
import { kilometres, metres, percent } from "@/lib/format";
import { ImportError } from "@/lib/import/error";
import type { PhoneView, Truth } from "@/lib/phone/desk";
import { FILL_NAME, FILLS, type Fill, type FillTest } from "@/lib/phone/fill";
import { haversine } from "@/lib/geo/coords";
import { hourCards, KIND_NAME, kindOf, pickPhone, type About, type RecordKind } from "@/lib/phone/pick";
import type { Detail } from "@/lib/traces/detail";
import { cn, formatCount, plural } from "@/lib/utils";
import { SourceBadge } from "../detail/detail-card";
import { canDraw } from "../map/can-draw";
import { HourGrid } from "./hour-grid";
import { PhonePlan } from "./phone-plan";
import { FLOW, HOUR_COLOR, SQUARE, type PhoneScene } from "./phone-scene";

const PhoneMap = dynamic(() => import("./phone-map"), { ssr: false, loading: () => <p role="status" className="grid h-full place-items-center text-muted">Loading the map.</p> });

export type Example = "cdr" | "mpd";
type Layer = "RECORDS" | "HOMES" | "FLOWS" | "PERSON";
const LAYERS = [["RECORDS", "Towers"], ["HOMES", "Homes"], ["FLOWS", "Flows"], ["PERSON", "Person"]] as const;
const SQUARES = ["2", "5", "10"] as const;
const LEAST = ["1", "5", "10"] as const;
const HOURS = ["1", "4", "12"] as const;
const MOST_NAMES = 500;
const EMPTY: PhoneScene = { towers: [], squares: [], flows: [], way: [], home: null, work: null };
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const minutes = (m: number) => (m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`);

/** What the desk made of the records. Counts of few people are held back, single people are shown one at a time. */
export function PhoneResults({ call, view, example }: { call: Call; view: PhoneView; example: Example | null }) {
  const { quality: q, people, sites } = view;
  const [drawable] = useState(canDraw);
  const [layer, setLayer] = useState<Layer>("RECORDS");
  const [km, setKm] = useState<(typeof SQUARES)[number]>(people.length < 2000 ? "5" : "2");
  const [least, setLeast] = useState<(typeof LEAST)[number]>(people.length < 20 ? "1" : "5");
  const [index, setIndex] = useState(() => Math.max(0, people.findIndex((p) => p.home && p.work)));
  const [fill, setFill] = useState<Fill>("MIX");
  const [hours, setHours] = useState<(typeof HOURS)[number]>("4");
  const [kind, setKind] = useState<RecordKind>(() => (example ? (example.toUpperCase() as RecordKind) : kindOf(q.eventsPerDay)));
  const [saving, setSaving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const homes = useAnswer(useCallback(() => call("homes", Number(km), Number(least)), [call, km, least]));
  const flows = useAnswer(useCallback(() => call("flows", Number(km), Number(least)), [call, km, least]));
  const person = useAnswer(useCallback(() => call("person", index, fill), [call, index, fill]));
  const test = useAnswer(useCallback(() => call("test", Number(hours)), [call, hours]));
  const unique = useAnswer(useCallback(() => call("unique"), [call]));
  const check = useAnswer(useCallback(async () => {
    if (!example) return null;
    const answer = await fetch("/examples/phone/truth.json");
    return answer.ok ? call("check", (await answer.json()) as Truth) : null;
  }, [call, example]));

  const scene = useMemo((): PhoneScene => {
    const most = sites.reduce((m, s) => Math.max(m, s.records), 1);
    const quiet = sites.map((s) => ({ ...s, size: 0 }));
    if (layer === "RECORDS") return { ...EMPTY, towers: sites.map((s) => ({ ...s, size: Math.sqrt(s.records / most) })) };
    if (layer === "HOMES") { const zones = homes.value?.zones ?? []; return { ...EMPTY, towers: quiet, squares: zones.map((z) => ({ ring: z.zone.ring, at: z.zone.at, people: z.people, share: z.people / zones[0]!.people })) }; }
    if (layer === "FLOWS") { const list = flows.value?.flows.slice(0, 300) ?? []; return { ...EMPTY, towers: quiet, flows: list.map((f) => ({ line: arc(f.from.at, f.to.at), metres: haversine(f.from.at, f.to.at), trips: f.trips, people: f.people, share: f.trips / list[0]!.trips })) }; }
    return { ...EMPTY, towers: quiet, way: person.value?.way ?? [], home: person.value?.home ?? null, work: person.value?.work ?? null };
  }, [layer, sites, homes.value, flows.value, person.value]);

  const download = async (name: string, type: string, make: () => Promise<string>) => {
    setSaving(name);
    setProblem(null);
    try {
      const url = URL.createObjectURL(new Blob([await make()], { type }));
      Object.assign(document.createElement("a"), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) {
      setProblem(error instanceof ImportError ? error.message : "The file could not be written.");
    } finally {
      setSaving(null);
    }
  };

  const someone = people[index]!;
  // Whoever looks at single people has chosen to. Everywhere else, a few people stay a few people.
  const about = useMemo((): About => ({ kind, example: example !== null, person: someone.name, fill: FILL_NAME[fill], km, least: Number(least), colors: { flow: FLOW, square: SQUARE, home: HOUR_COLOR.HOME, work: HOUR_COLOR.WORK, elsewhere: HOUR_COLOR.ELSEWHERE } }), [kind, example, someone, fill, km, least]);
  const pick = useMemo(() => pickPhone(scene, about), [scene, about]);
  const [picked, setPicked] = useState<{ of: PhoneScene; detail: Detail } | null>(null);
  const detail = picked?.of === scene ? picked.detail : null;
  const onDetail = (d: Detail | null) => setPicked(d && { of: scene, detail: d });
  const withHome = people.filter((p) => p.home).length;
  const squares = layer === "HOMES" || layer === "FLOWS";
  return (
    <div className="space-y-12">
      <section aria-labelledby="inside" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div><h2 id="inside" className="text-3xl font-bold">What is in it</h2><p className="mt-2 flex items-center gap-2.5 text-muted"><SourceBadge kind={kind} />{example ? `Simulated ${KIND_NAME[kind].toLowerCase()}` : `${KIND_NAME[kind]}${kind === kindOf(q.eventsPerDay) ? ", a guess from the number of records a day" : ""}`}</p></div>
          {!example && <Segments legend="This file holds" name="kind" options={[["CDR", "CDR"], ["MPD", "MPD"]] as const} value={kind} onChange={setKind} hint="Only the name changes, not the calculation." className="w-72" />}
        </div>
        <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <Stat name="People" value={formatCount(q.people)}>{plural(q.events, "record")}, {day.format(q.first * 1000)} to {day.format(q.last * 1000)}</Stat>
          <Stat name="Records a day" value={q.eventsPerDay < 10 ? q.eventsPerDay.toFixed(1) : formatCount(q.eventsPerDay)}>for the person in the middle, usually {minutes(q.gapMinutes)} apart</Stat>
          <Stat name="Hours with a record" value={percent(100 * q.hoursSeen)}>on days on which the phone was seen at all</Stat>
          <Stat name="To the next tower" value={Number.isNaN(q.spacing) ? "–" : kilometres(q.spacing)}>{plural(q.sites, "tower")}. A place cannot be known much better than half of that.</Stat>
        </dl>
        <Notes view={view} />
      </section>

      <section aria-labelledby="map" className="space-y-5">
        <h2 id="map" className="text-3xl font-bold">Where people were</h2>
        <div className="panel p-3 pb-6 sm:p-4 sm:pb-6">
          <div className="relative">
            <div className="mb-3 lg:absolute lg:top-4 lg:left-4 lg:z-10 lg:mb-0"><Segments quiet legend="Show" name="layer" options={LAYERS} value={layer} onChange={setLayer} className="rounded-full sm:w-md lg:shadow-float" /></div>
            <div className="relative isolate h-[28rem] rounded-3xl bg-ground has-[[role=dialog]]:z-20 lg:h-[40rem]">{drawable ? <PhoneMap scene={scene} pick={pick} detail={detail} onDetail={onDetail} /> : <PhonePlan scene={scene} pick={pick} detail={detail} onDetail={onDetail} />}</div>
          </div>
          <div className="mt-5 space-y-5 px-3">
            {squares && (
              <div className="flex flex-wrap gap-x-8 gap-y-4">
                <Segments legend="Side of a square" name="km" options={SQUARES.map((v) => [v, `${v} km`] as const)} value={km} onChange={setKm} className="w-64" />
                <Segments legend="Hide fewer people than" name="least" options={LEAST.map((v) => [v, v] as const)} value={least} onChange={setLeast} className="w-56" />
              </div>
            )}
            {layer === "RECORDS" && <p>The larger a circle, the more records its tower has. Towers that share a place count as one.</p>}
            {layer === "HOMES" && homes.value && <p><Swatch color={SQUARE} />A home is the tower that somebody used on the most nights, between 22:00 and 6:00, and on three at least. That gives {formatCount(withHome)} of {plural(q.people, "person", "people")} one. {homes.value.hidden > 0 && `${plural(homes.value.hidden, "person lives", "people live")} in squares with fewer than ${least} people and ${homes.value.hidden === 1 ? "is" : "are"} not drawn.`}</p>}
            {layer === "FLOWS" && flows.value && <p><Swatch color={FLOW} />{plural(flows.value.trips, "trip")} between squares, each from one stay of ten minutes or more to the next. {flows.value.flows.length > 300 ? "The 300 largest flows are drawn." : `${plural(flows.value.flows.length, "flow")} ${flows.value.flows.length === 1 ? "is" : "are"} drawn.`} {flows.value.hiddenFlows > 0 && `${plural(flows.value.hiddenFlows, "flow")} of fewer than ${least} people, with ${plural(flows.value.hiddenTrips, "trip")}, ${flows.value.hiddenFlows === 1 ? "is" : "are"} held back: a flow of one person is that person.`}</p>}
            {layer === "PERSON" && <p><Swatch color={HOUR_COLOR.HOME} />Home <span className="mr-4" /><Swatch color={HOUR_COLOR.WORK} />Work. The line joins {someone.name}&apos;s places hour by hour. The table below shows the same hours.</p>}
          </div>
        </div>
      </section>

      <section aria-labelledby="hours" className="space-y-5">
        <div>
          <h2 id="hours" className="text-3xl font-bold">One person, hour by hour</h2>
          <p className="mt-3 max-w-[72ch]">Most hours of a life leave no record. Here they are filled in from the records around them and from the person&apos;s habits.</p>
        </div>
        <div className="panel space-y-7 p-5 sm:p-8">
          <div className="flex flex-wrap gap-5">
            <label className="min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-0"><span className="mb-2 block font-semibold">Person</span>
              <select value={index} onChange={(e) => setIndex(Number(e.target.value))} className={cn(controlStyles, "h-11")}>{people.slice(0, MOST_NAMES).map((p, i) => <option key={p.name} value={i}>{p.name}, {plural(p.records, "record")}</option>)}</select>
              {people.length > MOST_NAMES && <span className="mt-2 block text-sm text-muted">The first {MOST_NAMES} of {formatCount(people.length)}. All of them are in the CSV file.</span>}
            </label>
            <label className="min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-0"><span className="mb-2 block font-semibold">Filled in with</span>
              <select value={fill} onChange={(e) => setFill(e.target.value as Fill)} className={cn(controlStyles, "h-11")}>{FILLS.toReversed().map((f) => <option key={f} value={f}>{FILL_NAME[f]}</option>)}</select>
            </label>
          </div>
          {person.value && <div className={cn("transition-opacity", person.busy && "opacity-60")}><HourGrid person={person.value} cards={hourCards(person.value, about)} /><p className="mt-5 text-muted">The network saw {someone.name} in {percent(100 * person.value.seenShare)} of these hours. {!someone.home && "On fewer than three nights at one tower, so no home is named. "}{someone.home && !someone.work && "No other tower was used on three weekdays between 9:00 and 17:00, so no place of work is named."}</p></div>}
          <FormMessage>{person.problem}</FormMessage>
        </div>
      </section>

      <section aria-labelledby="fill" className="space-y-5">
        <div>
          <h2 id="fill" className="text-3xl font-bold">How good is the filling?</h2>
          <p className="mt-3 max-w-[74ch]">Half of all stretches of {hours === "1" ? "one hour" : `${hours} hours`} are hidden, and each method has to say where the phone was. The answer is compared with the tower that was really used, on your file and in your browser.</p>
        </div>
        <Segments legend="Hide stretches of" name="hours" options={HOURS.map((h) => [h, h === "1" ? "1 hour" : `${h} hours`] as const)} value={hours} onChange={setHours} className="w-full sm:w-96" />
        {test.value && <FillTable test={test.value} busy={test.busy} />}
        {!test.busy && test.value === null && !test.problem && <p className="text-muted">Nobody in this file has enough records for this test.</p>}
        <p className="max-w-[76ch] text-sm text-muted">&ldquo;ACGI-2 with habits&rdquo; is an experiment of this site. It weighs three things by how likely they are: still at the last tower or already at the next one, on the way between them, and where this person usually is at this hour. The longer the gap, the more the habits count. It was designed on the simulated files and has never been tried on real phone records.{example && " So the numbers here say how it works, not how good it is."}</p>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        {unique.value && unique.value.length > 0 && (
          <section aria-labelledby="unique" className="panel p-6 sm:p-8">
            <h2 id="unique" className="text-2xl font-bold">How many moments give someone away?</h2>
            <p className="mt-3">Take some records of one person, only the tower and the hour. In how many cases does nobody else in this file fit them all?</p>
            <ol className="mt-6 space-y-3">
              {unique.value.map((u) => (
                <li key={u.points} className="grid grid-cols-[6.5rem_minmax(0,1fr)_3.2rem] items-center gap-3">
                  <span>{plural(u.points, "record")}</span>
                  <span className="h-6 overflow-hidden rounded-full bg-ground" aria-hidden><span className="block h-full rounded-full bg-danger" style={{ width: `${Math.max(3, 100 * u.share)}%` }} /></span>
                  <b className="num text-right">{percent(100 * u.share)}</b>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-muted">In 1.5 million people, four such moments were enough for 95% (<a href="https://doi.org/10.1038/srep01376" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">de Montjoye and others, 2013</a>). A code in place of a name does not make such a file anonymous.</p>
          </section>
        )}
        <section aria-labelledby="take" className="panel space-y-5 p-6 sm:p-8">
          <h2 id="take" className="text-2xl font-bold">Take it with you</h2>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" disabled={saving !== null} onClick={() => void download("flows.geojson", "application/geo+json", () => call("flowsGeoJson", Number(km), Number(least)))}>{saving === "flows.geojson" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}Flows as GeoJSON</Button>
            <Button variant="outline" disabled={saving !== null} onClick={() => void download("hours.csv", "text/csv", () => call("hoursCsv", fill))}>{saving === "hours.csv" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Download aria-hidden />}Every hour as CSV</Button>
          </div>
          <FormMessage>{problem}</FormMessage>
          <p className="text-muted">The flows are squares of {km} km and hold no flow of fewer than {least === "1" ? "one person" : `${least} people`}. The hours name everyone in the file, so they need the same care as the file itself.</p>
          {check.value && (
            <div className="border-t pt-5">
              <h3 className="font-bold">Checked against the simulation</h3>
              <p className="mt-1.5">Of {check.value.homes.found} homes that were named, {check.value.homes.right} lie within 1.5 km of the real one. {check.value.homes.all - check.value.homes.found > 0 && `${check.value.homes.all - check.value.homes.found} of ${check.value.homes.all} people left too few records at night. `}Of {check.value.works.all} places of work, {check.value.works.right} were found.</p>
              <p className="mt-2 text-sm text-muted">Real people are harder. On French call records, the choice of the rule alone moved the home of up to 40% of users (<a href="https://doi.org/10.2478/jos-2018-0046" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Vanhoof and others, 2018</a>).</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const Stat = ({ name, value, children }: { name: string; value: string; children: ReactNode }) => (
  <div className="panel p-6"><dt className="text-muted">{name}</dt><dd><span className="num mt-1 block text-4xl font-bold tracking-[-0.04em]">{value}</span><span className="mt-2 block text-sm text-muted">{children}</span></dd></div>
);
const Swatch = ({ color }: { color: string }) => <span className="mr-2 inline-block size-3.5 rounded align-[-0.1em]" style={{ background: color }} aria-hidden />;

function Notes({ view }: { view: PhoneView }) {
  const { left, repeated, jumps, unknownTowers } = view;
  const notes = [
    left.withoutTime > 0 && `${plural(left.withoutTime, "row")} without a time that could be read ${left.withoutTime === 1 ? "was" : "were"} left out.`,
    unknownTowers > 0 ? `${plural(unknownTowers, "row")} with a tower that is not in the list ${unknownTowers === 1 ? "was" : "were"} left out.` : left.withoutPlace > 0 && `${plural(left.withoutPlace, "row")} without a valid place ${left.withoutPlace === 1 ? "was" : "were"} left out.`,
    repeated > 0 && `${plural(repeated, "record")} from the same second as another of the same person ${repeated === 1 ? "was" : "were"} left out.`,
    jumps > 0 && `${plural(jumps, "record")} ${jumps === 1 ? "was" : "were"} taken as a jump to another tower and back within five minutes, without a move, and not used below.`,
  ].filter(Boolean);
  return notes.length > 0 && <ul className="max-w-[80ch] space-y-1 text-sm text-muted">{notes.map((n) => <li key={String(n)}>{n}</li>)}</ul>;
}

function FillTable({ test, busy }: { test: FillTest; busy: boolean }) {
  const order = FILLS.toReversed();
  const [least, most] = [Math.min(...order.map((f) => test.results[f].error)), Math.max(...order.map((f) => test.results[f].error))];
  const nearest = Math.max(...order.map((f) => test.results[f].near));
  return (
    <div role="region" aria-label="Test of the methods" tabIndex={0} className={cn("sheet transition-opacity", busy && "opacity-60")}>
      <table className="w-full min-w-160 text-left">
        <caption className="pb-3 text-left"><b>Mean error over {plural(test.people, "person", "people")}</b> <span className="text-muted">{plural(test.hidden, "hidden record")}</span></caption>
        <thead><tr className="border-y text-sm text-muted">{["Method", "Mean error", "Within 1 km", "ACGI-2 with habits is closer for"].map((h, i) => <th key={h} scope="col" className={cn("py-2 pr-4 font-medium", i === 1 && "w-2/5")}>{h}</th>)}</tr></thead>
        <tbody>
          {order.map((f) => {
            const { error, near } = test.results[f];
            return (
              <tr key={f} className="border-b">
                <th scope="row" className="py-3 pr-4 font-normal whitespace-nowrap">{FILL_NAME[f]}</th>
                <td className="py-3 pr-6"><span className={cn("num", error === least && "font-bold")}>{metres(error)}</span><span className="mt-1.5 block h-2" aria-hidden><span className={cn("block h-full rounded-full", f === "MIX" ? "bg-ink" : "bg-[#a3b1ca]")} style={{ width: `${(100 * error) / most}%` }} /></span></td>
                <td className={cn("py-3 pr-4", near === nearest && "font-bold")}>{percent(100 * near)}</td>
                <td className="py-3">{f === "MIX" ? "" : `${test.closer[f]} of ${plural(test.people, "person", "people")}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
