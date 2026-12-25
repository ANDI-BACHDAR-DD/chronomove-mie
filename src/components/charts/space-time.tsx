"use client";

import { useId, useMemo, useState } from "react";
import { clock, hourMarks, projector, runsUntil, whereAt, type Cube } from "@/lib/charts/cube";
import { MODE_NAME } from "@/lib/dataset/modes";
import { cn } from "@/lib/utils";
import { MODE_STYLE, strokeOf } from "../mode";

const SIZE: [number, number] = [520, 500];

/** One or more cities' days, all at the same hour. */
export function SpaceTime({ cubes, from = 5 * 3600, to = 20 * 3600, start = 18 * 3600, className }: { cubes: Cube[]; from?: number; to?: number; start?: number; className?: string }) {
  const [time, setTime] = useState(start);
  const [turn, setTurn] = useState(-32);
  const id = useId();
  return (
    <div className={className}>
      <div className={cn("grid gap-x-8 gap-y-6", cubes.length > 1 && "sm:grid-cols-2")}>
        {cubes.map((cube) => <CubeDrawing key={cube.name} cube={cube} {...{ time, turn, from, to }} />)}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
        <label htmlFor={`${id}-time`} className="flex min-w-64 flex-1 items-center gap-3">
          <span className="w-24 shrink-0">Time <b className="num text-base">{clock(time)}</b></span>
          <input id={`${id}-time`} type="range" min={from} max={to} step={to - from > 7200 ? 300 : 60} value={time} onChange={(e) => setTime(Number(e.target.value))} aria-valuetext={clock(time)} className="slider flex-1" />
        </label>
        <label htmlFor={`${id}-turn`} className="flex min-w-52 flex-1 items-center gap-3 sm:max-w-72">
          Turn
          <input id={`${id}-turn`} type="range" min={-180} max={180} step={2} value={turn} onChange={(e) => setTurn(Number(e.target.value))} aria-valuetext={`${turn} degrees`} className="slider slider-plain flex-1" />
        </label>
      </div>
    </div>
  );
}

export function CubeDrawing({ cube, time, turn, from, to }: { cube: Cube; time: number; turn: number; from: number; to: number }) {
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

  return (
    <figure>
      <figcaption className="font-bold">{cube.name}</figcaption>
      <svg viewBox={`0 0 ${SIZE[0]} ${SIZE[1]}`} className="h-auto w-full" role="img" aria-label={`Space-time cube of ${cube.name} until ${clock(time)}. ${people.map(({ path, here }) => `${path.label}: ${here ? MODE_NAME[here[2]].toLowerCase() : "not on the way"}`).join(". ")}.`}>
        <polygon points={floor(from)} fill="var(--color-ground)" stroke="var(--color-line)" />
        {cube.streets.map((street, i) => <path key={i} d={line(street.map(([x, y]) => [x, y, from] as const))} fill="none" stroke="#a9b5c4" strokeWidth="1" />)}
        {/* The shadow of each path on the map. */}
        {cube.paths.map((path) => runsUntil(path, time).map((run, i) => <path key={`${path.label}-${i}`} d={line(run.points.map(([x, y]) => [x, y, from] as const))} fill="none" stroke="#66758a" strokeWidth="1.6" />))}
        {ticks.map((t) => {
          const [x, y] = project(axis[0], axis[1], t);
          return <g key={t}><path d={`M${x} ${y}h-6`} stroke="var(--color-muted)" /><text x={x - 10} y={y + 4.5} textAnchor="end" fontSize="14" fill="var(--color-muted)">{clock(t)}</text></g>;
        })}
        <path d={line([[axis[0], axis[1], from], [axis[0], axis[1], to]])} stroke="var(--color-muted)" />
        {cube.paths.map((path) => runsUntil(path, time).map((run, i) => <path key={`${path.label}-${i}`} d={line(run.points)} {...strokeOf(run.mode)} />))}
        <polygon points={floor(time)} fill="var(--color-now)" fillOpacity="0.22" stroke="#b98f00" strokeWidth="1.200" />
        {spread.map(({ label, at: [x, y], color, side, lift }) => (
          <g key={label}>
            <circle cx={x} cy={y} r="5.500" fill={color} stroke="#fff" strokeWidth="2" />
            <text x={x + side * 10} y={y + 5 - lift} textAnchor={side > 0 ? "start" : "end"} fontSize="14" fontWeight="600" fill="var(--color-ink)" stroke="#fff" strokeWidth="3.500" paintOrder="stroke">{label}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** Labels that would lie on each other go to opposite sides first, and then above one another. */
function labelled(items: { label: string; at: [number, number]; color: string }[]) {
  const placed: { label: string; at: [number, number]; color: string; side: 1 | -1; lift: number }[] = [];
  for (const item of [...items].sort((a, b) => a.at[1] - b.at[1])) {
    const [x, y] = item.at;
    const free = (side: 1 | -1, lift: number) => (side > 0 ? x <= SIZE[0] - 70 : x >= 70) && !placed.some((p) => p.side === side && Math.abs(p.at[1] - p.lift - y + lift) < 15 && Math.abs(p.at[0] - x) < 70);
    let lift = 0;
    while (!free(1, lift) && !free(-1, lift) && lift < 160) lift += 16;
    placed.push({ ...item, side: free(1, lift) ? 1 : -1, lift });
  }
  return placed;
}
