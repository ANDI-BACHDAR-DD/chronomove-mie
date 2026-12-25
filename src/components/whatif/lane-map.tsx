"use client";

import { useMemo, useState } from "react";
import { pathOf } from "@/lib/charts/plan";
import { kilometres } from "@/lib/format";
import { chainage, closestOnSegment, haversine, insidePolygon, type LngLat } from "@/lib/geo/coords";
import { position, type Detail, type Pick } from "@/lib/traces/detail";
import { placeDetail, type TracePlace } from "@/lib/traces/trace";
import { Corridor } from "../charts/corridor";

type Props = { name: string; label: string; lane: LngLat[]; zone: { name: string; ring: LngLat[] }; streets: LngLat[][]; places: TracePlace[] };

/** Where the measures are: the cycle lane and the zone without cars. */
export function LaneMap({ name, label, lane, zone, streets, places }: Props) {
  const [detail, onDetail] = useState<Detail | null>(null);
  const focus = useMemo(() => [...lane, ...zone.ring], [lane, zone]);
  const pick = useMemo((): Pick => {
    const along = chainage(lane);
    const source = { kind: "MAP", text: "Streets and outlines from OpenStreetMap. No measured traffic." } as const;
    return (at, within) => {
      const place = places.find((p) => haversine(p.at, at) <= within * 0.8);
      if (place) return placeDetail(place, []);
      let near: [i: number, d: number] = [0, Infinity];
      for (let i = 1; i < lane.length; i++) { const { distance } = closestOnSegment(at, lane[i - 1]!, lane[i]!); if (distance < near[1]) near = [i, distance]; }
      if (near[1] <= within) return { at: lane[near[0]]!, title: "Protected cycle lane", about: name, head: kilometres(along.at(-1)!), mark: { color: "var(--color-bike)" }, line: lane, facts: [["Up to here", kilometres(along[near[0]]!)], ["Position", position(lane[near[0]]!)]], source };
      return insidePolygon(at, zone.ring) ? { at, title: "Car-free campus", head: zone.name, mark: { color: "var(--color-car)" }, facts: [["Measure", "Cars and motorcycles stay out"], ["Position", position(at)]], source } : null;
    };
  }, [lane, zone, places, name]);
  return (
    <Corridor streets={streets} zones={[zone]} places={places} focus={focus} width={420} maxHeight={420} label={label} picking={{ pick, detail, onDetail, hint: true }}>
      {(f) => <><path d={`${pathOf(f, zone.ring)}Z`} fill="var(--color-car)" fillOpacity="0.14" stroke="var(--color-car)" strokeWidth="2" strokeDasharray="6 4" /><path d={pathOf(f, lane)} fill="none" stroke="var(--color-bike)" strokeWidth="4.500" strokeLinejoin="round" /></>}
    </Corridor>
  );
}
