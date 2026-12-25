"use client";

import { useState } from "react";
import type { Cube } from "@/lib/charts/cube";
import { clock } from "@/lib/charts/cube";
import { MODE_NAME, MODES } from "@/lib/dataset/modes";
import { duration, kilometres } from "@/lib/format";
import type { LngLat } from "@/lib/geo/coords";
import type { Detail } from "@/lib/traces/detail";
import { legAt, legDetail, momentOf, type Trace, type TracePlace } from "@/lib/traces/trace";
import { cn } from "@/lib/utils";
import { SkyStage } from "../charts/space-time";
import { Pickable } from "../detail/pickable";
import { ModeLegend, ModeMark } from "../mode";
import { TraceField } from "./trace-field";

type Props = { trace: Trace; cube: Cube; places: TracePlace[]; streets: LngLat[][]; from: number; to: number };
type Shown = { where: "MAP" | "CUBE" | "HEIGHT"; detail: Detail };

/** One day four times: on the map, in the cube, as a list and as a line of heights. What is chosen in one is chosen in all. */
export function DayView({ trace, cube, places, streets, from, to }: Props) {
  const [shown, setShown] = useState<Shown | null>(null);
  const show = (where: Shown["where"]) => (detail: Detail | null) => setShown(detail && { where, detail });
  const modes = MODES.filter((m) => trace.legs.some((l) => l.mode === m));
  const on = shown?.detail.moment ? legAt(trace, shown.detail.moment.t) : null;
  const only = (where: Shown["where"]) => (shown?.where === where ? shown.detail : null);
  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <figure className="panel p-3 pb-5 sm:p-4 sm:pb-6">
          <TraceField traces={[trace]} places={places} streets={streets} label={`Map of the way of ${trace.label}`} detail={only("MAP")} onDetail={show("MAP")} className="h-[28rem] lg:h-[42rem]" />
          <figcaption className="mt-4 px-3"><ModeLegend modes={modes} /></figcaption>
        </figure>
        <section aria-labelledby="day" className="panel p-3 pt-7 sm:p-4 sm:pt-8">
          <h2 id="day" className="px-4 text-3xl font-bold">The day in order</h2>
          <p className="mt-1.5 px-4 text-muted">Choose a part to see it on the map.</p>
          <ol className="mt-3">
            {trace.legs.map((leg, i) => (
              <li key={leg.from}>
                <button type="button" aria-pressed={on === i} onClick={() => setShown(on === i ? null : { where: "MAP", detail: legDetail(trace, i) })} className={cn("grid w-full grid-cols-[3.2rem_1.9rem_1fr] items-center gap-3 rounded-2xl px-4 py-2 text-left transition-colors", on === i ? "bg-ground" : "hover:bg-ground/70")}>
                  <span className="num text-sm text-muted">{clock(leg.from)}</span>
                  <span className="flex justify-center"><ModeMark mode={leg.mode} vertical={leg.mode === "STAY"} /></span>
                  <span>{leg.mode === "STAY" ? <><b>{leg.place ?? "No known place within 400 m"}</b>, {duration(leg.to - leg.from)}</> : <>{MODE_NAME[leg.mode]}, {kilometres(leg.metres)} in {duration(leg.to - leg.from)}</>}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <SkyStage cubes={[cube]} traces={[trace]} from={from} to={to} end={to} detail={only("CUBE")} onDetail={show("CUBE")} />
        <Heights trace={trace} detail={only("HEIGHT")} onDetail={show("HEIGHT")} />
      </div>
    </div>
  );
}

const [W, H] = [440, 130];
const [LEFT, TOP] = [54, 14];
/** Height over distance. A click says when somebody was up there. */
function Heights({ trace, detail, onDetail }: { trace: Trace; detail: Detail | null; onDetail: (detail: Detail | null) => void }) {
  const points = trace.points;
  const total = points.at(-1)![4] || 1;
  const [low, high] = points.reduce(([a, b], p) => [Math.min(a, p[3]), Math.max(b, p[3])] as [number, number], [Infinity, -Infinity] as [number, number]);
  // At least 100 m of height, or a flat ride through town would look like a mountain stage.
  const span = Math.max(100, high - low);
  const x = (metres: number) => LEFT + (metres / total) * W;
  const y = (ele: number) => TOP + H - ((ele - low) / span) * H;
  const climb = points.reduce((sum, p, i) => sum + Math.max(0, i ? p[3] - points[i - 1]![3] : 0), 0);
  const line = points.map((p) => `${x(p[4]).toFixed(1)} ${y(p[3]).toFixed(1)}`).join("L");
  const nearest = (metres: number) => points.reduce((a, b) => (Math.abs(b[4] - metres) < Math.abs(a[4] - metres) ? b : a));
  const here = detail?.moment && points.find((p) => p[0] === detail.moment!.t);
  return (
    <section aria-labelledby="height" className="panel p-6 sm:p-8">
      <h2 id="height" className="text-3xl font-bold">Height along the way</h2>
      <p className="mt-2 mb-4 text-muted">Between {low} m and {high} m, about {Math.round(climb / 10) * 10} m of climbing in all.</p>
      <Pickable size={[LEFT + W + 8, TOP + H + 28]} label={`Height profile from ${low} to ${high} metres over ${kilometres(trace.metres)}`} detail={detail} onDetail={onDetail} anchor={here ? [x(here[4]), y(here[3])] : null}
        find={(px, py) => (px < LEFT - 6 || px > LEFT + W + 6 || py > TOP + H + 6 ? null : momentOf(trace, nearest(((px - LEFT) / W) * total)[0]))}>
        <path d={`M${LEFT} ${TOP + H}L${line}L${LEFT + W} ${TOP + H}Z`} fill="#d5e0ef" />
        <path d={`M${line}`} fill="none" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d={`M${LEFT} ${TOP + H}h${W}`} stroke="var(--color-muted)" />
        <text x={LEFT - 8} y={TOP + H + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{low} m</text>
        {high > low && <text x={LEFT - 8} y={y(high) + 4} textAnchor="end" fontSize="13" fill="var(--color-muted)">{high} m</text>}
        <text x={LEFT} y={TOP + H + 22} fontSize="13" fill="var(--color-muted)">0</text>
        <text x={LEFT + W} y={TOP + H + 22} textAnchor="end" fontSize="13" fill="var(--color-muted)">{kilometres(trace.metres)}</text>
      </Pickable>
    </section>
  );
}
