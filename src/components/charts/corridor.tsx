import type { ReactNode } from "react";
import { frame, pathOf, scaleBar, type Frame } from "@/lib/charts/plan";
import type { Mode, PlaceCategory, PointMode } from "@/lib/dataset/modes";
import type { LngLat } from "@/lib/geo/coords";
import type { Detail, Pick } from "@/lib/traces/detail";
import { cn } from "@/lib/utils";
import { Pickable } from "../detail/pickable";
import { strokeOf } from "../mode";

export type PlanPlace = { name: string; category: PlaceCategory; at: LngLat; salience: number };
export type PlanZone = { name: string; ring: LngLat[] };
export type PlanTrack = { label: string; runs: { mode: PointMode; line: LngLat[] }[] };

type Props = {
  streets: LngLat[][]; zones?: PlanZone[]; places?: PlanPlace[]; tracks?: PlanTrack[]; label: string;
  width?: number; maxHeight?: number; /** What the drawing has to show. Everything else may be cut off at its edge. */ focus?: LngLat[]; children?: (f: Frame) => ReactNode;
  /** On the night-blue ground of the landing page. */ dark?: boolean;
  /** A stretch to light up. */ mark?: readonly LngLat[];
  /** In a client component: what lies under a click, and what is open. */ picking?: { pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void; hint?: boolean };
};

/** A corridor from above, drawn from the data alone. */
export function Corridor({ streets, zones = [], places = [], tracks = [], label, width = 640, maxHeight = 620, focus, dark = false, mark, picking, children }: Props) {
  const f = frame(focus ?? [...streets.flat(), ...tracks.flatMap((t) => t.runs.flatMap((r) => r.line))], { width, maxHeight, margin: 24 });
  const bar = scaleBar(f);
  const look = cn("rounded-3xl", dark ? "bg-night-soft" : "bg-ground");
  const lit = picking?.detail?.line ?? mark;
  const drawing = (
    <>
      {zones.map((z) => <path key={z.name} d={`${pathOf(f, z.ring)}Z`} fill="#d5e0ef" />)}
      {streets.map((line, i) => <path key={i} d={pathOf(f, line)} fill="none" stroke={dark ? "#2b3868" : "#fff"} strokeWidth="5" strokeLinejoin="round" />)}
      {streets.map((line, i) => <path key={i} d={pathOf(f, line)} fill="none" stroke={dark ? "#3f4d80" : "#aebbd2"} strokeWidth="1.2" strokeLinejoin="round" />)}
      {lit && lit.length > 1 && <path d={pathOf(f, lit)} fill="none" stroke="var(--color-now)" strokeWidth="13" strokeLinejoin="round" strokeLinecap="round" />}
      {tracks.map((t) => t.runs.map((run, i) => <path key={`${t.label}-${i}`} d={pathOf(f, run.line)} {...strokeOf(run.mode, 1.1)} />))}
      {children?.(f)}
      {named(f, places).map(({ place, x, y, side }) => (
        <g key={place.name} data-spot={`${x} ${y}`}>
          <circle cx={x} cy={y} r="4.500" fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth="2" />
          {side !== 0 && <text x={x + side * 9} y={y + 4.500} textAnchor={side > 0 ? "start" : "end"} fontSize="13.500" fontWeight="600" fill="var(--color-ink)" stroke="#fff" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke">{place.name}</text>}
        </g>
      ))}
      <g transform={`translate(${f.width - bar.pixels - 14} ${f.height - 14})`}>
        <path d={`M0 -5V0H${bar.pixels}V-5`} fill="none" stroke={dark ? "#b4bfdd" : "var(--color-ink)"} strokeWidth="1.500" />
        <text x={bar.pixels / 2} y={-6} textAnchor="middle" fontSize="12.500" fill={dark ? "#b4bfdd" : "var(--color-ink)"}>{bar.metres >= 1000 ? `${bar.metres / 1000} km` : `${bar.metres} m`}</text>
      </g>
    </>
  );
  if (!picking) return <svg viewBox={`0 0 ${f.width} ${f.height}`} className={cn("h-auto w-full", look)} role="img" aria-label={label}>{drawing}</svg>;
  const { pick, detail, onDetail, hint = false } = picking;
  return (
    <Pickable size={[f.width, f.height]} label={label} className={look} find={(x, y, within) => pick(f.back(x, y), within * f.metresPerPixel)} detail={detail} onDetail={onDetail} anchor={detail && f.at(detail.at)} hint={hint}>{drawing}</Pickable>
  );
}

/** Names where they fit, the best known places first. A place whose name does not fit keeps its dot. */
function named(f: Frame, places: readonly PlanPlace[]) {
  const spots = places.map((p) => f.at(p.at));
  const boxes: [number, number, number, number][] = [];
  const free = (b: [number, number, number, number]) => b[0] > 2 && b[2] < f.width - 2 && b[1] > 2 && b[3] < f.height - 2 && !spots.some(([x, y]) => x + 5 > b[0] && x - 5 < b[2] && y + 5 > b[1] && y - 5 < b[3]) && !boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  return [...places].sort((a, b) => b.salience - a.salience).map((place) => {
    const [x, y] = f.at(place.at);
    const length = place.name.length * 7.200 + 14;
    const side = ([1, -1] as const).find((s) => free(s > 0 ? [x + 6, y - 9, x + length, y + 9] : [x - length, y - 9, x - 6, y + 9])) ?? 0;
    if (side) boxes.push(side > 0 ? [x - 6, y - 9, x + length, y + 9] : [x - length, y - 9, x + 6, y + 9]);
    return { place, x, y, side };
  });
}

/** Cuts a line of points into runs of one way of travelling, for drawing. */
export function runsOf(points: readonly { lng: number; lat: number; mode: PointMode }[]): PlanTrack["runs"] {
  const runs: PlanTrack["runs"] = [];
  let last: LngLat | undefined;
  for (const p of points) {
    if (p.mode === "STAY") continue;
    const at: LngLat = [p.lng, p.lat];
    const run = runs.at(-1);
    if (run?.mode === p.mode) run.line.push(at);
    else runs.push({ mode: p.mode as Mode, line: last ? [last, at] : [at] });
    last = at;
  }
  return runs;
}
