"use client";

import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { MODES } from "@/lib/dataset/modes";
import type { LngLat } from "@/lib/geo/coords";
import type { Detail, Pick } from "@/lib/traces/detail";
import { legLine, type Trace, type TracePlace } from "@/lib/traces/trace";
import type { PlanZone } from "../charts/corridor";
import { MapDetail, PLACE_NAMES } from "../detail/map-detail";
import { boxOf } from "../lab/map-lines";
import { INK, NOW, openMap, plainColor, zoomed } from "../map/base-map";
import { MODE_STYLE } from "../mode";

export type TraceMapProps = { traces: Trace[]; places: TracePlace[]; zones?: PlanZone[]; streets: LngLat[][]; focus: LngLat[]; label: string; pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void; /** The one track to look at. The others grow faint. */ lit?: string | null; /** A stretch to light up without a card. */ mark?: readonly LngLat[] };
const collection = (features: FeatureCollection["features"]): FeatureCollection => ({ type: "FeatureCollection", features });
const line = (points: readonly LngLat[], properties: Record<string, unknown> = {}) => ({ type: "Feature" as const, properties, geometry: { type: "LineString" as const, coordinates: points.map((p) => [...p]) } });
const point = (at: LngLat, properties: Record<string, unknown> = {}) => ({ type: "Feature" as const, properties, geometry: { type: "Point" as const, coordinates: [...at] } });

/** Whole days on a street map: every line and every stay answers to a click. */
export default function TraceMap({ traces, places, zones, streets, focus, label, pick, detail, onDetail, lit = null, mark }: TraceMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [ground] = useState({ zones, streets, focus, places });

  useEffect(() => {
    const m = openMap(box.current!, boxOf(ground.focus), (m) => {
      const round = { "line-join": "round", "line-cap": "round" } as const;
      const empty = { type: "geojson" as const, data: collection([]) };
      m.addSource("zones", { type: "geojson", data: collection((ground.zones ?? []).map((z) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [z.ring.map((p) => [...p])] } }))) });
      m.addSource("streets", { type: "geojson", data: collection(ground.streets.map((s) => line(s))) });
      m.addSource("places", { type: "geojson", data: collection(ground.places.map((p) => point(p.at, { name: p.name, rank: -p.salience }))) });
      for (const id of ["chosen", "legs", "stays"]) m.addSource(id, empty);
      m.addLayer({ id: "zones", type: "fill", source: "zones", paint: { "fill-color": "#8fb0de", "fill-opacity": 0.24 } });
      m.addLayer({ id: "own-streets", type: "line", source: "streets", layout: round, paint: { "line-color": "#aebbd2", "line-width": 1, "line-opacity": 0.6 } });
      m.addLayer({ id: "chosen", type: "line", source: "chosen", layout: round, paint: { "line-color": NOW, "line-width": zoomed(11, 20) } });
      m.addLayer({ id: "casing", type: "line", source: "legs", layout: round, paint: { "line-color": "#ffffff", "line-width": zoomed(5, 10), "line-opacity": 0.75 } });
      for (const mode of MODES) {
        const { color, dash, width } = MODE_STYLE[mode];
        const parts = dash?.split(" ").map((d) => Number(d) / width);
        m.addLayer({ id: `legs-${mode}`, type: "line", source: "legs", filter: ["==", ["get", "mode"], mode], layout: { "line-join": "round", "line-cap": dash?.startsWith("0") ? "round" : "butt" }, paint: { "line-color": plainColor(color), "line-width": zoomed(width, width * 1.8), ...(parts && { "line-dasharray": parts }) } });
      }
      m.addLayer({ id: "stays", type: "circle", source: "stays", paint: { "circle-color": INK, "circle-radius": zoomed(5, 9), "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
      m.addLayer({ id: "places", type: "circle", source: "places", paint: { "circle-color": "#ffffff", "circle-radius": zoomed(3.6, 6), "circle-stroke-color": INK, "circle-stroke-width": 2 } });
      m.addLayer({ id: PLACE_NAMES, type: "symbol", source: "places", layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": zoomed(11.5, 14), "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.8, "text-justify": "auto", "text-max-width": 12, "symbol-sort-key": ["get", "rank"] }, paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 1.8 } });
      setMap(m);
    });
    return () => { setMap(null); m.remove(); };
  }, [ground]);

  const data = useMemo(() => ({
    legs: collection(traces.flatMap((t) => t.legs.flatMap((l) => (l.mode === "STAY" ? [] : [line(legLine(t, l), { mode: l.mode, label: t.label })])))),
    stays: collection(traces.flatMap((t) => t.legs.flatMap((l) => (l.mode === "STAY" && l.to - l.from >= 600 ? [point(legLine(t, l)[0]!, { label: t.label })] : [])))),
  }), [traces]);
  useEffect(() => { if (map) for (const id of ["legs", "stays"] as const) map.getSource<GeoJSONSource>(id)?.setData(data[id]); }, [map, data]);
  const chosen = detail?.line ?? mark;
  useEffect(() => { map?.getSource<GeoJSONSource>("chosen")?.setData(collection(chosen && chosen.length > 1 ? [line(chosen)] : [])); }, [map, chosen]);
  useEffect(() => {
    if (!map) return;
    const faint = (rest: number) => (lit === null ? 1 : ["case", ["==", ["get", "label"], lit], 1, rest]) as number;
    for (const mode of MODES) map.setPaintProperty(`legs-${mode}`, "line-opacity", faint(0.14));
    map.setPaintProperty("stays", "circle-opacity", faint(0.14));
    map.setPaintProperty("stays", "circle-stroke-opacity", faint(0.14));
  }, [map, lit]);

  return (
    <div className="relative size-full">
      <div ref={box} className="size-full overflow-hidden rounded-3xl" role="region" aria-label={label} />
      <MapDetail map={map} pick={pick} detail={detail} onDetail={onDetail} />
    </div>
  );
}
