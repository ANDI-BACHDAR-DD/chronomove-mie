"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { clock, hourMarks, projector, runsBetween, runsUntil, whereAt, type Cube } from "@/lib/charts/cube";
import { skyAt, skyGradient } from "@/lib/charts/sky";
import { MODE_NAME } from "@/lib/dataset/modes";
import type { Detail } from "@/lib/traces/detail";
import { closestMoment, legAt, momentOf, type Trace } from "@/lib/traces/trace";
import { cn } from "@/lib/utils";
import { Pickable } from "../detail/pickable";
import { MODE_STYLE, strokeOf } from "../mode";

const SIZE: [number, number] = [520, 500];

type Range = { from?: number; to?: number };
const DAY = { from: 5 * 3600, to: 20 * 3600 };
/** Seconds of the day for each second of playing. */
const PACE = 3000;

/** Runs once through the day when it is first seen, unless motion is not wanted. Any touch of the slider ends it, and the button starts it again. */
function useDay({ start, end, from, to }: { start: number; end: number } & Required<Range>) {
  const [time, setTime] = useState(start);
  const [playing, setPlaying] = useState(false);
  const frame = useRef(0);
  const stop = () => { cancelAnimationFrame(frame.current); setPlaying(false); };
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    const step = (now: number) => {
      const f = calm ? 1 : Math.min(1, (now - began) / 9000);
      setTime(Math.round((start + (end - start) * (1 - (1 - f) ** 1.7)) / 60) * 60);
      if (f < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [start, end]);
  /** From where it stands to the end of the day, at one pace. At the end it begins again. */
  const play = () => {
    stop();
    if (playing) return;
    const first = time >= to ? from : time;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(to, first + ((now - began) / 1000) * PACE);
      setTime(Math.round(t / 60) * 60);
      if (t < to) frame.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    setPlaying(true);
    frame.current = requestAnimationFrame(step);
  };
  return { time, playing, play, stop, setTime: (t: number) => { stop(); setTime(t); } };
}

/** The time of day for everything on a stage, on frosted glass. */
function TimeBar({ time, turn, playing, onPlay, onTime, onTurn, from, to }: Required<Range> & { time: number; turn: number; playing: boolean; onPlay: () => void; onTime: (t: number) => void; onTurn: (t: number) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-1 rounded-[1.75rem] bg-white/65 py-3 pr-6 pl-3 shadow-float backdrop-blur-xl">
      <div className="flex min-w-60 flex-[3] items-center gap-3">
      <button type="button" aria-label={playing ? "Pause" : "Play the day"} onClick={onPlay} className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-white transition duration-200 hover:bg-brand-dark active:scale-95">{playing ? <Pause className="size-4.5" aria-hidden /> : <Play className="ml-0.5 size-4.5" aria-hidden />}</button>
      <label htmlFor={`${id}-time`} className="flex min-w-0 flex-1 items-center gap-4">
        <b className="num w-16 shrink-0 text-2xl tracking-tight"><span className="sr-only">Time </span>{clock(time)}</b>
        <input id={`${id}-time`} type="range" min={from} max={to} step={to - from > 7200 ? 300 : 60} value={time} onChange={(e) => onTime(Number(e.target.value))} aria-valuetext={clock(time)} className="slider min-w-0 flex-1" />
      </label>
      </div>
      <label htmlFor={`${id}-turn`} className="flex min-w-44 flex-1 items-center gap-3 pl-3 font-medium sm:pl-0">
        Turn
        <input id={`${id}-turn`} type="range" min={-180} max={180} step={2} value={turn} onChange={(e) => onTurn(Number(e.target.value))} aria-valuetext={`${turn} degrees`} className="slider slider-plain flex-1" />
      </label>
    </div>
  );
}

/** Both cities under one sky, which follows the time of day. */
export function SkyStage({ cubes, traces, legend, from = DAY.from, to = DAY.to, end = 18 * 3600, detail: given, onDetail: give }: Range & { cubes: Cube[]; traces: Trace[]; legend?: ReactNode; /** Where the day stops running by itself. */ end?: number; /** When something else on the page shows the same moment. */ detail?: Detail | null; onDetail?: (detail: Detail | null) => void }) {
  const { time, playing, play, stop, setTime } = useDay({ start: from, end, from, to });
  const [turn, setTurn] = useState(-32);
  const [own, setOwn] = useState<Detail | null>(null);
  const detail = given === undefined ? own : given;
  // Whoever looks at something wants it to hold still.
  const onDetail = (d: Detail | null) => { stop(); (give ?? setOwn)(d); };
  return (
    <div className="rounded-[2rem] p-4 shadow-panel sm:p-8" style={{ background: skyGradient(skyAt(time)) }}>
      <div className={cn("grid gap-x-8 gap-y-6", cubes.length > 1 && "sm:grid-cols-2")}>{cubes.map((cube, i) => <CubeDrawing key={cube.name} cube={cube} traces={traces} {...{ from, to, time, turn, detail, onDetail }} hint={i === 0} titled={cubes.length > 1} />)}</div>
      <div className="mt-4"><TimeBar {...{ from, to, playing }} onPlay={play} time={time} turn={turn} onTime={setTime} onTurn={setTurn} /></div>
      {legend && <div className="mt-5 px-2">{legend}</div>}
    </div>
  );
}

/** The first thing a visitor sees: a day passing over a city. */
export function SkyHero({ cubes, traces, legend, header, children }: { cubes: Cube[]; traces: Trace[]; legend: ReactNode; header: ReactNode; children: ReactNode }) {
  const { time, playing, play, stop, setTime } = useDay({ start: 5.5 * 3600, end: 17.5 * 3600, ...DAY });
  const [detail, setDetail] = useState<Detail | null>(null);
  const [turn, setTurn] = useState(-32);
  const [index, setIndex] = useState(0);
  const name = useId();
  return (
    <div className="rounded-b-[2.5rem] pb-10 sm:rounded-b-[3.5rem]" style={{ background: skyGradient(skyAt(time)) }}>
      {header}
      <section className="mx-auto grid max-w-7xl items-center gap-x-8 px-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <div className="animate-[rise_0.9s_var(--ease-out)] pt-8 lg:pt-0 lg:pb-16">{children}</div>
        <div>
          <fieldset className="mx-auto mt-10 w-64 lg:mt-0 lg:mr-0">
            <legend className="sr-only">City</legend>
            <div className="seg grid-cols-2 bg-white/50 shadow-none backdrop-blur-xl">
              {cubes.map((c, i) => <label key={c.name} className={cn("seg-item", i === index && "seg-on")}><input type="radio" name={name} checked={i === index} onChange={() => { setIndex(i); setDetail(null); }} className="sr-only" />{c.name}</label>)}
            </div>
          </fieldset>
          <CubeDrawing cube={cubes[index]!} traces={traces} {...DAY} {...{ time, turn, detail }} onDetail={(d) => { stop(); setDetail(d); }} hint titled={false} />
        </div>
      </section>
      <div className="mx-auto mt-2 max-w-7xl px-5 sm:px-8">
        <TimeBar {...DAY} {...{ time, turn, playing }} onPlay={play} onTime={setTime} onTurn={setTurn} />
        <div className="mt-6 px-2">{legend}</div>
      </div>
    </div>
  );
}

export function CubeDrawing({ cube, time, turn, from, to, titled = true, traces, detail = null, onDetail, hint = false }: Required<Range> & { cube: Cube; time: number; turn: number; titled?: boolean; /** What is known about the paths. Without it, the drawing is only a picture. */ traces?: readonly Trace[]; detail?: Detail | null; onDetail?: (detail: Detail | null) => void; hint?: boolean }) {
  const { project, floor, ticks, axis } = useMemo(() => {
    const project = projector(cube, { turn, from, to, size: SIZE });
    const [w, d] = cube.half;
    const corners = [[-w, -d], [w, -d], [w, d], [-w, d]] as const;
    const plane = (t: number) => corners.map(([x, y]) => project(x, y, t).map((v) => v.toFixed(1)).join()).join(" ");
    // The hours stand at the corner that is furthest to the left.
    const axis = [...corners].sort((a, b) => project(a[0], a[1], from)[0] - project(b[0], b[1], from)[0])[0]!;
    return { project, floor: plane, axis, ticks: hourMarks(from, to) };
  }, [cube, turn, from, to]);
  const line = (points: readonly (readonly [number, number, number])[]) => `M${points.map((p) => project(...p).map((v) => v.toFixed(1)).join(" ")).join("L")}`;
  const people = cube.paths.map((path) => ({ path, here: whereAt(path, time) }));
  const spread = labelled(people.flatMap(({ path, here }) => (here ? [{ label: path.label, at: project(here[0], here[1], time), color: MODE_STYLE[here[2]].color }] : [])));
  // A moment that the day has not reached yet has no line to stand on.
  const moment = detail?.moment && detail.moment.t <= time ? detail.moment : null;
  const chosen = moment && cube.paths.find((p) => p.label === moment.label);
  const on = chosen && whereAt(chosen, Math.max(chosen.points[0]![2], moment.t));
  const trace = chosen && traces?.find((t) => t.label === chosen.label);
  const leg = trace && trace.legs[legAt(trace, moment.t)];
  const label = `Space-time cube of ${cube.name} until ${clock(time)}. ${people.map(({ path, here }) => `${path.label}: ${here ? MODE_NAME[here[2]].toLowerCase() : "not on the way"}`).join(". ")}.`;
  const find = (x: number, y: number, within: number) => {
    const drawn = cube.paths.map((path) => ({ label: path.label, points: runsUntil(path, time).flatMap((r) => r.points).map((p) => [...project(...p), p[2]] as const) }));
    const hit = closestMoment(drawn, [x, y], within);
    const of = hit && traces?.find((t) => t.label === hit.label);
    return of ? momentOf(of, hit.t) : null;
  };

  const drawing = (
      <>
        <polygon points={floor(from)} fill="#fff" fillOpacity="0.55" stroke="#fff" />
        {cube.streets.map((street, i) => <path key={i} d={line(street.map(([x, y]) => [x, y, from] as const))} fill="none" stroke="#8fa0bd" strokeOpacity="0.7" strokeWidth="1" />)}
        {/* The shadow of each path on the map. */}
        {cube.paths.map((path) => runsUntil(path, time).map((run, i) => <path key={`${path.label}-${i}`} d={line(run.points.map(([x, y]) => [x, y, from] as const))} fill="none" stroke="#5a6787" strokeWidth="1.6" />))}
        {ticks.map((t) => {
          const [x, y] = project(axis[0], axis[1], t);
          return <g key={t}><path d={`M${x} ${y}h-6`} stroke="var(--color-muted)" /><text x={x - 10} y={y + 4.5} textAnchor="end" fontSize="14" fill="var(--color-muted)">{clock(t)}</text></g>;
        })}
        <path d={line([[axis[0], axis[1], from], [axis[0], axis[1], to]])} stroke="var(--color-muted)" />
        {chosen && leg && runsBetween(chosen, leg.from, Math.min(time, leg.to)).map((run, i) => <path key={i} d={line(run.points)} fill="none" stroke="var(--color-now)" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />)}
        {cube.paths.map((path) => runsUntil(path, time).map((run, i) => <path key={`${path.label}-${i}`} d={line(run.points)} {...strokeOf(run.mode)} />))}
        <polygon points={floor(time)} fill="var(--color-now)" fillOpacity="0.34" stroke="#b98f00" strokeWidth="1.200" strokeLinejoin="round" />
        {spread.map(({ label, at: [x, y], color, side, lift }) => (
          <g key={label} data-spot={`${x} ${y}`}>
            <circle cx={x} cy={y} r="5.500" fill={color} stroke="#fff" strokeWidth="2" />
            <text x={x + side * 10} y={y + 5 - lift} textAnchor={side > 0 ? "start" : "end"} fontSize="14" fontWeight="600" fill="var(--color-ink)" stroke="#fff" strokeWidth="3.500" paintOrder="stroke">{label}</text>
          </g>
        ))}
      </>
  );
  return (
    <figure>
      <figcaption className={cn("text-lg font-bold", !titled && "sr-only")}>{cube.name}</figcaption>
      {traces && onDetail
        ? <Pickable size={SIZE} label={label} find={find} detail={on ? detail : null} onDetail={onDetail} anchor={on ? project(on[0], on[1], moment!.t) : null} hint={hint}>{drawing}</Pickable>
        : <svg viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} className="h-auto w-full" role="img" aria-label={label}>{drawing}</svg>}
    </figure>
  );
}

/** Labels that would lie on each other go to opposite sides first, and then above one another. */
function labelled(items: { label: string; at: [number, number]; color: string }[]) {
  const placed: { label: string; at: [number, number]; color: string; side: 1 | -1; lift: number }[] = [];
  for (const item of [...items].sort((a, b) => a.at[1] - b.at[1])) {
    const [x, y] = item.at;
    const free = (side: 1 | -1, lift: number) => (side > 0 ? x <= SIZE[0] - 70 : x >= 70) && !placed.some((p) => p.side === side && Math.abs(p.at[1] - p.lift - y + lift) < 15 && Math.abs(p.at[0] - x) < 70)
      // Nor over the dot of somebody else.
      && !items.some((o) => o !== item && Math.abs(o.at[1] - y + lift) < 12 && (o.at[0] - x) * side > 3 && (o.at[0] - x) * side < 66);
    let lift = 0;
    while (!free(1, lift) && !free(-1, lift) && lift < 160) lift += 16;
    placed.push({ ...item, side: free(1, lift) ? 1 : -1, lift });
  }
  return placed;
}
