"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { LngLat } from "@/lib/geo/coords";
import { pickTrace, legLine } from "@/lib/traces/trace";
import { cn } from "@/lib/utils";
import { Corridor } from "../charts/corridor";
import { useCanDraw } from "../map/can-draw";
import type { TraceMapProps } from "./trace-map";

const Wait = () => <p role="status" className="grid size-full place-items-center rounded-3xl bg-ground text-muted">Loading the map.</p>;
const TraceMap = dynamic(() => import("./trace-map"), { ssr: false, loading: Wait });

/** Days on a street map, or on a plan where the browser cannot draw a map. */
export function TraceField({ className, ...props }: Omit<TraceMapProps, "pick" | "focus"> & { focus?: LngLat[]; className?: string }) {
  const drawable = useCanDraw();
  const { traces, places, zones, streets, label, detail, onDetail, lit, mark } = props;
  const pick = useMemo(() => pickTrace(traces, places), [traces, places]);
  const focus = useMemo(() => props.focus ?? traces.flatMap((t) => t.points.map((p): LngLat => [p[1], p[2]])), [props.focus, traces]);
  if (drawable !== false) return <div className={cn("relative isolate rounded-3xl bg-ground has-[[role=dialog]]:z-20", className)}>{drawable ? <TraceMap {...props} focus={focus} pick={pick} /> : <Wait />}</div>;
  return (
    <Corridor streets={streets} {...(zones && { zones })} places={places} focus={focus} label={label} maxHeight={760} {...(mark && { mark })} picking={{ pick, detail, onDetail, hint: true }}
      tracks={traces.filter((t) => !lit || t.label === lit).map((t) => ({ label: t.label, runs: t.legs.filter((l) => l.mode !== "STAY").map((l) => ({ mode: l.mode, line: legLine(t, l) })) }))} />
  );
}
