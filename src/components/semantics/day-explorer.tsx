"use client";

import { useMemo, useState } from "react";
import { MODE_STYLE, ModeMark, strokeOf } from "@/components/mode";
import { clock, hourMarks } from "@/lib/charts/cube";
import type { PointMode } from "@/lib/dataset/modes";
import { duration, kilometres, percent } from "@/lib/format";
import type { LngLat } from "@/lib/geo/coords";
import { ACTIVITY_NAME, FOUND_NAME, type Leg, type Stay } from "@/lib/semantics/infer";
import type { Detail } from "@/lib/traces/detail";
import type { Trace } from "@/lib/traces/trace";
import { cn } from "@/lib/utils";
import { TraceField } from "../traces/trace-field";

export type Entry = (Stay | Leg) & { /** Seconds since midnight of the first day. */ starts: number; ends: number; right: boolean | null; truth: string | null };
export type TrueRun = { mode: PointMode; starts: number; ends: number };
type Props = { entries: Entry[]; /** The same day with the times of its points. */ trace: Trace; line: LngLat[]; streets: LngLat[][]; places: { name: string; category: "HOME" | "WORK_EDU" | "TRANSIT_HUB" | "RECREATION" | "LANDMARK"; at: LngLat; salience: number }[]; truth: TrueRun[] | null; from: number; to: number };

const [W, LEFT] = [1040, 92];

export function DayExplorer({ entries, trace, line, streets, places, truth, from, to }: Props) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const known = useMemo(() => places.filter((p) => p.category !== "HOME"), [places]);
  const traces = useMemo(() => [trace], [trace]);
  /** A click on the plan opens the same part in the list. */
  const onDetail = (d: Detail | null) => {
    setDetail(d);
    const t = d?.moment?.t;
    if (t !== undefined) setChosen(Math.max(0, entries.findLastIndex((e) => e.starts <= t)));
  };
  const mark = useMemo(() => (chosen === null ? undefined : line.slice(Math.max(0, entries[chosen]!.from - 1), entries[chosen]!.to + 2)), [chosen, entries, line]);
  const choose = (i: number | null) => { setChosen(i); setDetail(null); };
  const x = (t: number) => LEFT + ((t - from) / (to - from)) * (W - LEFT - 26);
  const rows = [{ name: "Found", y: 14, runs: entries.map((e) => ({ mode: (e.kind === "STAY" ? "STAY" : e.mode) as PointMode, starts: e.starts, ends: e.ends })) }, ...(truth ? [{ name: "Simulated", y: 62, runs: truth }] : [])];
  const height = truth ? 128 : 80;
  return (
    <div className="space-y-5">
      <figure className="panel p-5 sm:p-7">
        <div role="region" aria-label="Timeline" tabIndex={0} className="sheet">
          <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full min-w-180" role="img" aria-label={`The day from ${clock(from)} to ${clock(to)}: ${entries.map((e) => `${clock(e.starts)} ${e.kind === "STAY" ? ACTIVITY_NAME[e.activity] : FOUND_NAME[e.mode]}`).join(", ")}`}>
            {hourMarks(from, to).map((t) => <g key={t}><path d={`M${x(t)} 6V${height - 24}`} stroke="var(--color-line)" /><text x={x(t)} y={height - 6} textAnchor="middle" fontSize="14" fill="var(--color-muted)">{clock(t)}</text></g>)}
            {rows.map((row, r) => (
              <g key={row.name}>
                <text x="0" y={row.y + 21} fontSize="15" fontWeight="600" fill="var(--color-ink)">{row.name}</text>
                {row.runs.map((run, i) => {
                  const [a, b] = [x(run.starts), Math.max(x(run.starts) + 2, x(run.ends))];
                  const stays = run.mode === "STAY";
                  const e = r === 0 ? entries[i]! : null;
                  const name = e?.kind === "STAY" ? ACTIVITY_NAME[e.activity] : "";
                  return (
                    <g key={i} {...(e && { onClick: () => choose(chosen === i ? null : i), className: "cursor-pointer" })}>
                      {e && <title>{`${clock(run.starts)} to ${clock(run.ends)}, ${name || FOUND_NAME[(e as Leg).mode]}`}</title>}
                      {e && chosen === i && <rect x={a - 4} y={row.y - 5} width={b - a + 8} height="40" rx="4" fill="var(--color-now)" />}
                      {stays ? <rect x={a} y={row.y} width={b - a} height="30" rx="3" fill={r === 0 ? "var(--color-ink)" : "#8593a5"} /> : <><rect x={a} y={row.y} width={b - a} height="30" fill={MODE_STYLE[run.mode].color} fillOpacity="0.16" /><path d={`M${a} ${row.y + 15}H${b}`} {...strokeOf(run.mode, 1.5)} /></>}
                      {stays && name && b - a > name.length * 7.6 + 12 && <text x={a + 8} y={row.y + 20} fontSize="14" fontWeight="600" fill="#fff">{name}</text>}
                    </g>
                  );
                })}
              </g>
            ))}
          </svg>
        </div>
      </figure>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
        <ol className="panel divide-y overflow-hidden">
          {entries.map((e, i) => (
            <li key={i} className={cn(i === chosen && "bg-ground")}>
              <button type="button" aria-expanded={i === chosen} onClick={() => choose(i === chosen ? null : i)} className="grid w-full grid-cols-[3.4rem_1.9rem_1fr] items-center gap-3 px-5 py-3 text-left">
                <span className="num text-sm text-muted">{clock(e.starts)}</span>
                <span className="flex justify-center"><ModeMark mode={e.kind === "STAY" ? "STAY" : e.mode} vertical={e.kind === "STAY"} /></span>
                <span>
                  {e.kind === "STAY" ? <><b>{ACTIVITY_NAME[e.activity]}</b>{e.place && e.activity !== "HOME" && `, ${e.place.place.name}`}, {duration(e.ends - e.starts)}</> : <><b>{FOUND_NAME[e.mode]}</b>, {kilometres(e.metres)} in {duration(e.seconds)}</>}
                  {e.right === false && <span className="ml-2 rounded-full bg-danger-soft px-2.5 py-0.5 text-sm text-danger">wrong</span>}
                </span>
              </button>
              {i === chosen && <div className="px-5 pb-5 pl-[7.3rem] text-sm">{e.kind === "STAY" ? <p>{e.why}</p> : <Evidence leg={e} />}{e.truth && <p className="mt-2">{e.right ? "The simulation agrees" : "In the simulation"}: {e.truth}.</p>}</div>}
            </li>
          ))}
        </ol>
        <figure className="panel p-3 pb-5 sm:p-4 sm:pb-6 xl:sticky xl:top-6">
          <TraceField traces={traces} places={known} streets={streets} label="Map of the day as it was found" detail={detail} onDetail={onDetail} {...(mark && { mark })} className="h-[24rem] lg:h-[32rem]" />
          <figcaption className="mt-4 flex px-3 flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {[...new Set(entries.flatMap((e) => (e.kind === "LEG" ? [e.mode] : [])))].map((m) => <span key={m} className="flex items-center gap-2"><ModeMark mode={m} />{FOUND_NAME[m]}</span>)}
            <span className="flex items-center gap-2"><svg viewBox="0 0 12 12" className="size-3" aria-hidden><circle cx="6" cy="6" r="6" fill="var(--color-ink)" /></svg>Stay of ten minutes or more</span>
          </figcaption>
        </figure>
      </div>
    </div>
  );
}

/** What was measured on a leg. Medians over its ticks. */
function Evidence({ leg }: { leg: Leg }) {
  const items: [string, string][] = [
    ["Usual speed", `${leg.speed.toFixed(1)} m/s, or ${Math.round(leg.speed * 3.6)} km/h`], ["Top speed", `${leg.top.toFixed(1)} m/s`],
    ["Change of speed", `${leg.change.toFixed(2)} m/s²`], ["Straightness", percent(leg.straight * 100)],
    ...(leg.onRails === null ? [] : [["On a known rail line", percent(leg.onRails * 100)] as [string, string]]),
  ];
  return <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">{items.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num">{v}</dd></div>)}</dl>;
}
