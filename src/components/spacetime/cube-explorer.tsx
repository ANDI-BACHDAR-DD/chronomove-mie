"use client";

import { Pause, Play } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CubeDrawing } from "@/components/charts/space-time";
import { Button } from "@/components/ui/button";
import { clock, type Cube } from "@/lib/charts/cube";
import { MODES, type City, type PointMode } from "@/lib/dataset/modes";
import { duration, kilometres } from "@/lib/format";
import type { LngLat } from "@/lib/geo/coords";
import { findMeetings, type Meeting } from "@/lib/spacetime/meetings";
import { flowsOf, type Person } from "@/lib/spacetime/people";
import { FOUND_NAME } from "@/lib/semantics/infer";
import type { Detail } from "@/lib/traces/detail";
import { cn, plural } from "@/lib/utils";
import { canDraw } from "../map/can-draw";
import { ModeLegend, ModeMark } from "../mode";
import { Segments } from "../ui/segments";
import type { Angle, Bounds, CubeScene } from "./cube-map";

const CubeMap = dynamic(() => import("./cube-map"), { ssr: false, loading: () => <p role="status" className="grid h-full place-items-center text-muted">Loading the map.</p> });

type Show = "PATHS" | "FLOWS";
type Trail = "SO_FAR" | "HOUR" | "ALL";
const TRAILS = [["SO_FAR", "So far"], ["HOUR", "Last hour"], ["ALL", "All day"]] as const satisfies readonly (readonly [Trail, string])[];
const REACH = [100, 250, 500] as const;
/** Someone who only passes by is no company. */
const LEAST = 300;
/** Seconds of the day for each second of playing. */
const PACE = 1500;

export function CubeExplorer({ people, cube, places, streets, bounds }: { city: City; people: Person[]; cube: Cube; places: { name: string; at: LngLat }[]; streets: LngLat[][]; bounds: Bounds }) {
  const [day] = useState((): [number, number] => {
    const [from, to] = [Math.min(...people.map((p) => p.path.points[0]![2])), Math.max(...people.map((p) => p.path.points.at(-1)![2]))];
    return [Math.floor(from / 3600) * 3600, Math.ceil(to / 3600) * 3600];
  });
  const [time, setTime] = useState(() => Math.min(day[1], Math.max(day[0], 15 * 3600)));
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const [show, setShow] = useState<Show>("PATHS");
  const [trail, setTrail] = useState<Trail>("SO_FAR");
  const [reach, setReach] = useState<number>(REACH[0]);
  const [chosen, setChosen] = useState<Meeting | null>(null);
  const [angle, setAngle] = useState<{ name: Angle; asked: number }>({ name: "TILTED", asked: 0 });
  const [turn, setTurn] = useState(-32);
  const [playing, setPlaying] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [drawable] = useState(canDraw);

  const shown = useMemo(() => people.filter((p) => !hidden.includes(p.id)), [people, hidden]);
  const traces = useMemo(() => shown.map((p) => p.trace), [shown]);
  // Whoever looks at something wants it to hold still.
  const onDetail = useCallback((d: Detail | null) => { setPlaying(false); setDetail(d); }, []);
  const meetings = useMemo(() => findMeetings(shown.map((p) => p.path), { metres: reach, least: LEAST }), [shown, reach]);
  const trips = useMemo(() => shown.flatMap((p) => p.trips).sort((a, b) => a.leaves - b.leaves), [shown]);
  const scene = useMemo((): CubeScene => ({
    paths: shown.map((p) => p.path), time, day, meetings, chosen,
    window: trail === "ALL" ? day : [trail === "HOUR" ? time - 3600 : day[0], time],
    flows: show === "FLOWS" ? flowsOf(trips.filter((t) => t.leaves <= time)) : null,
  }), [shown, time, day, meetings, chosen, trail, show, trips]);

  const last = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const step = (now: number) => {
      const passed = last.current ? Math.min(0.1, (now - last.current) / 1000) : 0;
      last.current = now;
      setTime((t) => Math.min(day[1], t + passed * PACE));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); last.current = 0; };
  }, [playing, day]);
  // The end of the day stops it.
  if (playing && time >= day[1]) setPlaying(false);

  const modes = MODES.filter((m) => shown.some((p) => p.path.points.some((x) => (x[3] as PointMode) === m)));
  const placeOf = (m: Meeting) => {
    const [a, b] = [m.path[0]!, m.path.at(-1)!];
    const far = (p: readonly number[], q: readonly number[]) => Math.hypot((p[0]! - q[0]!) * 0.7, p[1]! - q[1]!) * 111_000;
    if (far(a, b) > 400) return "on the way";
    const near = places.reduce((x, y) => (far(y.at, a) < far(x.at, a) ? y : x));
    return far(near.at, a) < 400 ? `near ${near.name}` : "away from every known place";
  };

  return (
    <div className="space-y-12">
      <div className="panel p-3 pb-6 sm:p-4 sm:pb-6">
        <div className="relative">
        <div className="mb-3 flex flex-wrap items-center gap-3 lg:absolute lg:top-4 lg:left-4 lg:z-10 lg:mb-0">
          {drawable && <Segments quiet legend="Show" name="show" options={[["PATHS", "Days"], ["FLOWS", "Trips"]]} value={show} onChange={(v) => { setShow(v); setDetail(null); }} className="w-full rounded-full sm:w-48 lg:shadow-float" />}
          {show === "PATHS" && drawable && <Segments quiet legend="Lines" name="trail" options={TRAILS} value={trail} onChange={setTrail} className="w-full rounded-full sm:w-72 lg:shadow-float" />}
          {drawable && (
            <div role="group" aria-label="Look at it" className="flex flex-wrap gap-2">
              {([["TILTED", "Tilted"], ["ABOVE", "From above"], ["SIDE", "From the south"]] as const).map(([name, text]) => <Button key={name} variant="outline" size="sm" className="h-10 lg:shadow-float" onClick={() => setAngle({ name, asked: angle.asked + 1 })}>{text}</Button>)}
            </div>
          )}
        </div>
        <div className={cn("relative isolate rounded-3xl bg-ground has-[[role=dialog]]:z-20", drawable ? "h-[34rem] lg:h-[46rem]" : "p-4")}>
          {drawable ? <CubeMap scene={scene} traces={traces} streets={streets} bounds={bounds} angle={angle} detail={detail} onDetail={onDetail} /> : (
            <div className="mx-auto max-w-2xl"><CubeDrawing cube={{ ...cube, paths: cube.paths.filter((p) => shown.some((s) => s.label === p.label)) }} time={time} turn={turn} from={day[0]} to={day[1]} traces={traces} detail={detail} onDetail={onDetail} hint /></div>
          )}
        </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 px-3">
          <Button variant="outline" size="icon" aria-label={playing ? "Pause" : "Play the day"} onClick={() => { if (!playing && time >= day[1]) setTime(day[0]); setPlaying(!playing); }}>{playing ? <Pause aria-hidden /> : <Play aria-hidden />}</Button>
          <label htmlFor="moment" className="flex min-w-64 flex-1 items-center gap-3"><b className="num w-16 shrink-0 text-2xl tracking-tight"><span className="sr-only">Time </span>{clock(time)}</b>
            <input id="moment" type="range" min={day[0]} max={day[1]} step={60} value={time} aria-valuetext={clock(time)} onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)); }} className="slider flex-1" />
          </label>
          {!drawable && <label htmlFor="cube-turn" className="flex min-w-52 items-center gap-3">Turn<input id="cube-turn" type="range" min={-180} max={180} step={2} value={turn} aria-valuetext={`${turn} degrees`} onChange={(e) => setTurn(Number(e.target.value))} className="slider slider-plain flex-1" /></label>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-3">
          <ModeLegend modes={modes} stays={show === "PATHS"} />
          <p className="text-sm text-muted">{drawable ? "Drag to move. Hold the right button or Ctrl to turn, on a phone use two fingers." : "This browser cannot draw in 3D (WebGL), so this is a flat drawing without the street map."}</p>
        </div>
      </div>

      <fieldset>
        <legend className="mb-5 text-3xl font-bold">Who is in it</legend>
        <div className="panel grid p-6 gap-x-8 gap-y-1 sm:grid-cols-2">
          {people.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-start gap-3 py-1.5">
              <input type="checkbox" checked={!hidden.includes(p.id)} disabled={shown.length === 1 && shown[0] === p} onChange={() => { setHidden(hidden.includes(p.id) ? hidden.filter((h) => h !== p.id) : [...hidden, p.id]); setChosen(null); }} className="mt-1 size-4.5 shrink-0 accent-ink" />
              <span><b className="font-semibold">{p.label}</b>, {p.title}{!p.simulated && <span className="text-muted"> (your track)</span>}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="together" className="space-y-5">
        <div>
          <h2 id="together" className="text-3xl font-bold">Together in time and space</h2>
          <p className="mt-3 max-w-[74ch]">Hägerstrand called it a bundle: paths that run side by side because people are at one place at the same time. In the cube, a grey shade marks them. All days are laid on top of each other by the time of day.</p>
        </div>
        <Segments legend="Counts as together within" name="reach" options={REACH.map((m) => [String(m), `${m} m`] as const)} value={String(reach)} onChange={(v) => { setReach(Number(v)); setChosen(null); }} className="sm:w-80" />
        {meetings.length === 0 ? <p className="text-muted">Nobody is within {reach} m of anybody else for five minutes or more.{reach < 500 && " Try a wider circle."}</p> : (
          <ul className="panel max-w-4xl divide-y overflow-hidden">
            {meetings.map((m) => {
              const here = chosen !== null && m.from === chosen.from && m.who.join() === chosen.who.join();
              return (
                <li key={`${m.from}-${m.who.join()}`}>
                  <button type="button" aria-pressed={here} onClick={() => { setPlaying(false); setChosen(here ? null : m); if (!here) { setTime(m.to); setShow("PATHS"); } }} className={cn("grid w-full gap-x-6 px-6 py-3.5 text-left sm:grid-cols-[9rem_minmax(0,1fr)_auto]", here ? "bg-ground" : "hover:bg-ground")}>
                    <span className="num text-muted">{clock(m.from)} to {clock(m.to)}</span>
                    <span><b className="font-semibold">{new Intl.ListFormat("en").format(m.who)}</b>, {placeOf(m)}</span>
                    <span className="num">{duration(m.to - m.from)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="trips" className="space-y-5">
        <div>
          <h2 id="trips" className="text-3xl font-bold">From where to where</h2>
          <p className="mt-3 max-w-[74ch]">{plural(trips.length, "trip")} between stays of ten minutes or more. Places and modes were found from positions and times, as under Activities, so they carry the same mistakes.{drawable && <> Choose &ldquo;Trips&rdquo; above to see them as arcs.</>}</p>
        </div>
        <div role="region" aria-label="Trips" tabIndex={0} className="sheet">
          <table className="w-full min-w-170 text-left">
            <thead><tr className="border-y text-sm text-muted">{["Who", "Leaves", "From", "To", "By", "Way"].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{trips.map((t) => (
              <tr key={`${t.label}-${t.leaves}`} className={cn("border-b", t.leaves > time && "text-muted")}>
                <th scope="row" className="py-2 pr-4 font-semibold whitespace-nowrap">{t.label}</th><td className="py-2 pr-4">{clock(t.leaves)}</td><td className="py-2 pr-4">{t.from.name}</td><td className="py-2 pr-4">{t.to.name}</td>
                <td className="py-2 pr-4"><span className="flex items-center gap-2 whitespace-nowrap"><ModeMark mode={t.mode} />{FOUND_NAME[t.mode]}</span></td><td className="py-2 whitespace-nowrap">{kilometres(t.metres)}, {duration(t.arrives - t.leaves)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
