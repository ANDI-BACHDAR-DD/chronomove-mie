"use client";

import { ChevronLeft, ChevronRight, LoaderCircle, Shuffle } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { deleteRun, saveRun } from "@/app/dashboard/reconstruction/actions";
import { Corridor } from "@/components/charts/corridor";
import { Button } from "@/components/ui/button";
import { controlStyles, FormMessage } from "@/components/ui/field";
import { pathOf } from "@/lib/charts/plan";
import { CITIES, type City } from "@/lib/dataset/modes";
import { CITY_NAME, duration, metres, percent, timeIn } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { chainage, type LngLat } from "@/lib/geo/coords";
import type { Benchmark, Track } from "@/lib/lab/benchmark";
import { DROPOUT_PATTERNS, type DropoutPattern } from "@/lib/lab/dropout";
import { pickLab, type LabDetail } from "@/lib/lab/pick";
import { METHODS, type Method } from "@/lib/lab/reconstruct";
import { drawOf, DRAWS, queryOf, RATE, type LabSetup } from "@/lib/lab/setup";
import { METHOD_NAME, PATTERN_NAME } from "@/lib/lab/summary";
import type { Pick } from "@/lib/traces/detail";
import type { TrackChoice } from "@/lib/workspace";
import { cn, plural } from "@/lib/utils";
import { canDraw } from "../map/can-draw";
import { ExportButtons } from "./export-buttons";
import { boxOfGap, methodLines } from "./map-lines";
import { METHOD_STYLE, MethodMark } from "./method-style";
import { Scorecard } from "./scorecard";
import { useLab, type Shown } from "./use-lab";

const LabMap = dynamic(() => import("./lab-map"), { ssr: false, loading: () => <p role="status" className="grid h-full place-items-center text-muted">Loading the map.</p> });

export type SavedRun = { id: string; rate: number; pattern: DropoutPattern; seed: string; metrics: Benchmark["metrics"]; ago: string };
type Props = {
  choices: TrackChoice[]; chosen: TrackChoice; seedKey: string; start: LabSetup; saved: SavedRun[];
  /** Seconds, longitude, latitude and whether the person was on the move, to keep the page small. */
  points: [t: number, lng: number, lat: number, moving: 0 | 1][]; streets: LngLat[][];
};

const PATTERN_HINT: Record<DropoutPattern, string> = { RANDOM: "Every point is lost by itself, as with a weak signal.", BLACKOUT_BLOCKS: "Points in a row are lost together, as in a tunnel or a street canyon." };

export function Lab({ choices, chosen, seedKey, start, saved, points, streets }: Props) {
  const router = useRouter();
  const [setup, setSetup] = useState(start);
  const [lines, setLines] = useState<readonly Method[]>(["ACGI2", "MAP_MATCH", "LINEAR"]);
  const [gap, setGap] = useState<{ of: Shown; index: number } | null>(null);
  const [drawable] = useState(canDraw);
  const [leaving, leave] = useTransition();
  // Kept for as long as the lab is open: saving renders the page again, and a new array would start the worker and map again.
  const [track] = useState<Track>(() => points.map(([t, lng, lat, moving]) => ({ t, at: [lng, lat], moving: moving === 1 })));
  const { shown, busy, failed } = useLab(chosen.city, seedKey, track, setup);
  const view = shown?.view ?? null;
  // A gap belongs to one choice of hidden points. With the next one it is gone.
  const index = gap && gap.of === shown ? gap.index : null;
  const [picked, setPicked] = useState<{ of: Shown; detail: LabDetail } | null>(null);
  const detail = picked && picked.of === shown ? picked.detail : null;
  const pick = useMemo((): Pick => (view ? pickLab({ track, view, shown: lines, city: chosen.city, label: chosen.label, simulated: chosen.simulated, colorOf: (m) => METHOD_STYLE[m].color }) : () => null), [track, view, lines, chosen]);
  const onDetail = (d: LabDetail | null) => {
    if (!shown) return;
    setPicked(d && { of: shown, detail: d });
    if (d?.gap !== undefined) setGap({ of: shown, index: d.gap });
  };

  // The address always says what is on the screen, so it can be sent to someone or opened again.
  const query = queryOf(chosen.id, setup);
  useEffect(() => {
    const later = setTimeout(() => window.history.replaceState(null, "", query), 200);
    return () => clearTimeout(later);
  }, [query]);
  const open = (id: string) => leave(() => router.push(queryOf(id, { ...setup, draw: 1 }), { scroll: false }));
  const first = (city: City) => choices.find((c) => c.city === city)!;

  return (
    <div className="space-y-12">
      <div className="grid items-start gap-5 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="panel space-y-7 p-6">
          <div className="space-y-3">
            <div role="group" aria-label="City" className="seg grid-cols-2">
              {CITIES.map((c) => <button key={c} type="button" aria-pressed={c === chosen.city} onClick={() => c !== chosen.city && open(first(c).id)} className={cn("seg-item", c === chosen.city && "seg-on")}>{CITY_NAME[c]}</button>)}
            </div>
            <label className="block"><span className="sr-only">Trajectory</span>
              <select value={chosen.id} onChange={(e) => open(e.target.value)} className={cn(controlStyles, "h-11")}>
                {([["Simulated days", true], ["Your tracks", false]] as const).map(([name, simulated]) => {
                  const group = choices.filter((c) => c.city === chosen.city && c.simulated === simulated);
                  return group.length > 0 && <optgroup key={name} label={name}>{group.map((c) => <option key={c.id} value={c.id}>{c.label}, {c.title}</option>)}</optgroup>;
                })}
              </select>
            </label>
            <p className="text-sm text-muted">{chosen.simulated ? "A simulated day on real streets. " : "Your own track. "}<Link href={`/dashboard/trajectories/${chosen.id}`} className="underline underline-offset-4">See the whole day</Link></p>
          </div>
          <div>
            <label htmlFor="rate" className="flex items-baseline justify-between font-semibold">Points hidden <output htmlFor="rate" className="num text-2xl font-bold">{percent(setup.rate)}</output></label>
            <input id="rate" type="range" min={RATE.min} max={RATE.max} value={setup.rate} onChange={(e) => setSetup({ ...setup, rate: Number(e.target.value) })} className="slider slider-plain mt-1 w-full" />
            <p className="flex justify-between text-sm text-muted" aria-hidden><span>{RATE.min}%</span><span>{RATE.max}%</span></p>
          </div>
          <fieldset>
            <legend className="font-semibold">How they are lost</legend>
            <div className="mt-2 seg grid-cols-2">
              {DROPOUT_PATTERNS.map((p) => (
                <label key={p} className={cn("seg-item", p === setup.pattern && "seg-on")}>
                  <input type="radio" name="pattern" value={p} checked={p === setup.pattern} onChange={() => setSetup({ ...setup, pattern: p })} className="sr-only" />{PATTERN_NAME[p]}
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted">{PATTERN_HINT[setup.pattern]}</p>
          </fieldset>
          <div className="flex items-center gap-4">
            <Button variant="outline" onClick={() => setSetup({ ...setup, draw: (setup.draw % DRAWS) + 1 })}><Shuffle aria-hidden />Hide other points</Button>
            <span className="num text-sm text-muted">Draw {setup.draw}{setup.draw > 1 && <button type="button" onClick={() => setSetup({ ...setup, draw: 1 })} className="block underline underline-offset-4">Back to 1</button>}</span>
          </div>
        </div>

        <div className="panel min-w-0 p-3 pb-6 sm:p-4 sm:pb-6">
          <div aria-busy={busy || leaving} className="relative isolate h-[28rem] rounded-3xl bg-ground has-[[role=dialog]]:z-20 lg:h-[38rem]">
            {drawable ? <LabMap track={track} view={view} shown={lines} gap={index} pick={pick} detail={detail} onDetail={onDetail} /> : <Drawing track={track} view={view} lines={lines} gap={index} streets={streets} pick={pick} detail={detail} onDetail={onDetail} />}
            {(busy || leaving) && <p role="status" className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-paper px-3 py-1.5 text-sm shadow-sm"><LoaderCircle className="size-4 animate-spin" aria-hidden />Calculating</p>}
          </div>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2.5 px-3">
            {METHODS.toReversed().map((m) => (
              <li key={m}><label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={lines.includes(m)} onChange={() => setLines(lines.includes(m) ? lines.filter((l) => l !== m) : [...lines, m])} className="size-4 accent-ink" /><MethodMark method={m} />{METHOD_NAME[m]}</label></li>
            ))}
          </ul>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 px-3 text-sm text-muted">
            <li className="flex items-center gap-2"><svg viewBox="0 0 34 12" className="h-3 w-8.5" aria-hidden><path d="M5 6H29" stroke="var(--color-ink)" strokeOpacity="0.24" strokeWidth="9" strokeLinecap="round" /></svg>The way {chosen.simulated ? "in the simulation" : "in your file"}</li>
            <li className="flex items-center gap-2"><svg viewBox="0 0 12 12" className="size-3" aria-hidden><circle cx="6" cy="6" r="4.5" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="1.3" /></svg>Points that were left</li>
          </ul>
        </div>
      </div>

      {failed && <FormMessage>The calculation stopped. Reload the page to start it again.</FormMessage>}
      {shown && view && (
        <div className={cn("space-y-12 transition-opacity", busy && "opacity-60")}>
          <Gaps key={view.seed} track={track} view={view} city={chosen.city} index={index} onGap={(i) => setGap(i === null ? null : { of: shown, index: i })} />
          <Scorecard view={view} />
          <section aria-labelledby="take" className="panel space-y-6 p-6 sm:p-8">
            <h2 id="take" className="text-3xl font-bold">Take it with you</h2>
            <ExportButtons track={track} view={view} about={{ label: chosen.label, title: chosen.title, simulated: chosen.simulated, rate: shown.setup.rate / 100, pattern: shown.setup.pattern, seed: view.seed }} />
            <Saved saved={saved} trajectory={chosen.id} setup={shown.setup} seed={view.seed} busy={busy} onOpen={setSetup} />
          </section>
        </div>
      )}
      {!shown && !failed && <p role="status" className="text-muted">Five methods are bringing the hidden points back.</p>}
    </div>
  );
}

/** Without WebGL there is no map, but the lines can still be drawn. */
function Drawing({ track, view, lines, gap, streets, ...picking }: { track: Track; view: Shown["view"] | null; lines: readonly Method[]; gap: number | null; streets: LngLat[][]; pick: Pick; detail: LabDetail | null; onDetail: (detail: LabDetail | null) => void }) {
  const all = track.map((p) => p.at);
  const chosen = view && gap !== null ? view.gaps[gap]! : null;
  const box = chosen ? boxOfGap(track, view!, gap!, lines) : null;
  const focus: LngLat[] = box ? [[box[0], box[1]], [box[2], box[3]]] : all;
  return (
    <div className="fit-box">
      <Corridor streets={streets} focus={focus} label={chosen ? "Plan of the chosen gap and the reconstructions" : "Plan of the track and the reconstructions"} width={760} maxHeight={640} picking={{ ...picking, hint: true }}>
        {(f) => (
          <>
            <path d={pathOf(f, all)} fill="none" stroke="var(--color-ink)" strokeOpacity="0.24" strokeWidth="7" strokeLinejoin="round" />
            {chosen && <path d={pathOf(f, all.slice(Math.max(0, chosen.from - 1), chosen.to + 2))} fill="none" stroke="var(--color-now)" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />}
            {view && (["ACGI2", "NEAREST", "ACGI", "LINEAR", "MAP_MATCH"] as const).filter((m) => lines.includes(m)).map((m) => {
              const { color, dash, width } = METHOD_STYLE[m];
              const own = methodLines(track, view, m).features.filter((l) => gap === null || l.properties?.gap === gap);
              const d = own.map((l) => (l.geometry.type === "LineString" ? pathOf(f, l.geometry.coordinates as unknown as LngLat[]) : "")).join("");
              return <path key={m} d={d} fill="none" stroke={color} strokeWidth={width * 0.8} strokeDasharray={dash?.map((v) => v * width * 0.8).join(" ")} />;
            })}
            {view && track.map((p, i) => { if (!view.visible[i]) return null; const [x, y] = f.at(p.at); return <circle key={i} cx={x} cy={y} r={chosen ? 5 : 2.6} fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth={chosen ? 1.3 : 0.8} />; })}
          </>
        )}
      </Corridor>
    </div>
  );
}

/** One gap at a time, chosen on the map or with the buttons. */
function Gaps({ track, view, city, index, onGap }: { track: Track; view: Shown["view"]; city: City; index: number | null; onGap: (index: number | null) => void }) {
  const travelled = view.gaps.flatMap((g, i) => (g.moving ? [i] : []));
  const place = index === null ? -1 : travelled.indexOf(index);
  const gap = place < 0 ? null : view.gaps[index!]!;
  const longest = () => travelled.reduce((a, b) => (view.gaps[b]!.moving > view.gaps[a]!.moving ? b : a));
  if (travelled.length === 0) return null;
  const [before, after] = gap ? [track[gap.from - 1] ?? track[gap.from]!, track[gap.to + 1] ?? track[gap.to]!] : [];
  const time = (t: number) => timeIn(city, new Date(t * 1000));
  const way = gap ? chainage(track.slice(Math.max(0, gap.from - 1), gap.to + 2).map((p) => p.at)).at(-1)! : 0;
  const errors = gap ? METHODS.toReversed().map((m) => [m, gap.error[m]] as const) : [];
  const [least, most] = [Math.min(...errors.map(([, e]) => e ?? Infinity)), Math.max(1, ...errors.map(([, e]) => e ?? 0))];
  return (
    <section aria-labelledby="gaps" className="panel p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 id="gaps" className="text-3xl font-bold">Gap by gap</h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Gap before" disabled={place === 0} onClick={() => onGap(place < 0 ? travelled.at(-1)! : travelled[place - 1]!)}><ChevronLeft aria-hidden /></Button>
          <span className="num min-w-24 text-center">{gap ? `${place + 1} of ${travelled.length}` : plural(travelled.length, "gap")}</span>
          <Button variant="outline" size="icon" aria-label="Next gap" disabled={place === travelled.length - 1} onClick={() => onGap(travelled[place + 1]!)}><ChevronRight aria-hidden /></Button>
        </div>
        <Button variant="link" size="inline" onClick={() => onGap(longest())}>The longest one</Button>
        {gap && <Button variant="link" size="inline" onClick={() => onGap(null)}>Whole track</Button>}
      </div>
      {gap && before && after ? (
        <div className="mt-5 grid gap-x-12 gap-y-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]" aria-live="polite">
          <p><b className="num block text-xl">{time(before.t)} to {time(after.t)}</b>{duration(after.t - before.t)} and {metres(way)} with {plural(gap.to - gap.from + 1, "hidden point")}{gap.moving <= gap.to - gap.from && <>, {gap.moving} of them on the move</>}.</p>
          <dl className="space-y-1.5">
            {errors.map(([m, e]) => (
              <div key={m} className="grid grid-cols-[9.5rem_4.5rem_minmax(0,1fr)] items-center gap-3">
                <dt className="flex items-center gap-2 whitespace-nowrap"><span className="size-2.5 shrink-0 rounded-full" style={{ background: METHOD_STYLE[m].color }} aria-hidden />{METHOD_NAME[m]}</dt>
                <dd className={cn("num text-right", e === least && "font-bold")}>{e === null ? "no answer" : metres(e)}</dd>
                <dd aria-hidden><span className="block h-2.5 rounded-r-[4px]" style={{ width: `${((e ?? 0) / most) * 100}%`, background: METHOD_STYLE[m].color }} /></dd>
              </div>
            ))}
          </dl>
        </div>
      ) : <p className="mt-3 max-w-[70ch] text-muted">Step through the gaps, or click a stretch on the map, to see how far off each method is there. Gaps in which nobody moved are left out.</p>}
    </section>
  );
}

function Saved({ saved, trajectory, setup, seed, busy, onOpen }: { saved: SavedRun[]; trajectory: string; setup: LabSetup; seed: string; busy: boolean; onOpen: (setup: LabSetup) => void }) {
  const [pending, run] = useTransition();
  const [message, setMessage] = useState<FormState>({});
  const already = saved.some((s) => s.seed === seed);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button disabled={pending || busy || already} onClick={() => run(async () => setMessage(await saveRun({ trajectory, ...setup })))}>{pending && <LoaderCircle className="animate-spin" aria-hidden />}{already ? "This experiment is saved" : "Save this experiment"}</Button>
        <p className="text-sm text-muted">The server hides the same points and calculates the results itself.</p>
      </div>
      <FormMessage tone={message.error ? "error" : "success"}>{message.error ?? message.success}</FormMessage>
      {saved.length > 0 && (
        <div role="region" aria-label="Saved experiments" tabIndex={0} className="sheet">
          <table className="w-full min-w-160 text-left">
            <caption className="pb-3 text-left font-bold">Saved with this trajectory</caption>
            <thead><tr className="border-y text-sm text-muted">{["Points hidden", "Draw", "ACGI-2, on the move", "Map matching", "Straight line", "Saved"].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-medium">{h}</th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {saved.map((s) => (
                <tr key={s.id} className="border-b">
                  <th scope="row" className="py-2 pr-4 font-normal whitespace-nowrap"><button type="button" onClick={() => onOpen({ rate: Math.round(s.rate * 100), pattern: s.pattern, draw: drawOf(s.seed) })} className="underline underline-offset-4">{percent(s.rate * 100)}, {PATTERN_NAME[s.pattern].toLowerCase()}</button></th>
                  <td className="py-2 pr-4">{drawOf(s.seed)}</td>
                  {(["ACGI2", "MAP_MATCH", "LINEAR"] as const).map((m) => <td key={m} className="py-2 pr-4">{metres(s.metrics[m].movingMaeM)}</td>)}
                  <td className="py-2 pr-4 text-muted">{s.ago}</td>
                  <td className="py-2 text-right"><button type="button" disabled={pending} onClick={() => run(async () => setMessage(await deleteRun(s.id)))} className="text-sm text-danger underline underline-offset-4">Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
