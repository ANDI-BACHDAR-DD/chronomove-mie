"use client";

import Link from "next/link";
import { useState } from "react";
import { MODES } from "@/lib/dataset/modes";
import type { LngLat } from "@/lib/geo/coords";
import { duration, kilometres } from "@/lib/format";
import type { Detail } from "@/lib/traces/detail";
import type { Trace, TracePlace } from "@/lib/traces/trace";
import { cn, formatCount } from "@/lib/utils";
import type { PlanZone } from "../charts/corridor";
import { SourceBadge } from "../detail/detail-card";
import { ModeLegend, ModeMark } from "../mode";
import { TraceField } from "./trace-field";

/** The way of travelling that took somebody furthest. */
const mainMode = (t: Trace) => t.legs.reduce((a, b) => (b.mode !== "STAY" && (a.mode === "STAY" || b.metres > a.metres) ? b : a)).mode;

/** All days of a city on its map, and beside it the people. Pointing at a person lights up their way. */
export function CityExplorer({ name, traces, places, zones, streets }: { name: string; traces: Trace[]; places: TracePlace[]; zones: PlanZone[]; streets: LngLat[][] }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const modes = MODES.filter((m) => traces.some((t) => t.legs.some((l) => l.mode === m)));
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <figure className="panel p-3 pb-5 sm:p-4 sm:pb-6">
        <TraceField traces={traces} places={places} zones={zones} streets={streets} label={`Map of the ${name} with ${traces.length} trajectories and ${places.length} places`} detail={detail} onDetail={setDetail} lit={pointed} className="h-[30rem] lg:h-[44rem]" />
        <figcaption className="mt-4 px-3"><ModeLegend modes={modes} /></figcaption>
      </figure>
      <section aria-labelledby="who" className="panel p-3 pt-7 sm:p-4 sm:pt-8">
        <h2 id="who" className="px-4 text-3xl font-bold">Trajectories</h2>
        <ul className="mt-4 space-y-1" onMouseLeave={() => setPointed(null)}>
          {traces.map((t) => (
            <li key={t.id ?? t.label} onMouseEnter={() => setPointed(t.label)}>
              <Link href={`/dashboard/trajectories/${t.id}`} onFocus={() => setPointed(t.label)} onBlur={() => setPointed(null)} className={cn("block rounded-2xl px-4 py-3.5 transition-colors", pointed === t.label && "bg-ground")}>
                <span className="flex items-center gap-3 text-sm"><ModeMark mode={mainMode(t)} /><b>{t.label}</b><span className="flex-1 text-muted">{t.day}</span><SourceBadge kind="GPS" /></span>
                <span className="mt-1 block text-lg leading-snug font-semibold">{t.title}</span>
                <span className="mt-1 block text-sm text-muted">{kilometres(t.metres)} in {duration(t.legs.at(-1)!.to - t.legs[0]!.from)} with all stays, {formatCount(t.count)} points{!t.simulated && ", your track"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
