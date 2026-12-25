"use client";

import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Track } from "@/lib/lab/benchmark";
import { METHODS, type Method } from "@/lib/lab/reconstruct";
import type { LabView } from "@/lib/lab/view";
import { INK, NOW, openMap, zoomed } from "../map/base-map";
import { boxOf, boxOfGap, gapLines, methodLines, seenPoints, truthLine } from "./map-lines";
import { METHOD_STYLE } from "./method-style";

/** From the bottom up: the wide solid line first and the dashed ones on it, so that two methods that agree are both seen. */
const ORDER: Method[] = ["ACGI2", "NEAREST", "ACGI", "LINEAR", "MAP_MATCH"];
const EMPTY = { type: "FeatureCollection" as const, features: [] };

type Props = { track: Track; view: LabView | null; shown: readonly Method[]; gap: number | null; onGap: (gap: number) => void };

export default function LabMap({ track, view, shown, gap, onGap }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const pick = useRef(onGap);
  useEffect(() => { pick.current = onGap; }, [onGap]);

  useEffect(() => {
    const m = openMap(box.current!, boxOf(track.map((p) => p.at)), (m) => {
      const round = { "line-join": "round", "line-cap": "round" } as const;
      m.addSource("truth", { type: "geojson", data: truthLine(track) });
      m.addLayer({ id: "truth", type: "line", source: "truth", layout: round, paint: { "line-color": INK, "line-opacity": 0.24, "line-width": zoomed(6, 14) } });
      m.addSource("gaps", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "chosen", type: "line", source: "gaps", filter: ["==", ["get", "gap"], -1], layout: round, paint: { "line-color": NOW, "line-width": zoomed(9, 18) } });
      for (const method of ORDER) {
        const { color, dash, width } = METHOD_STYLE[method];
        m.addSource(method, { type: "geojson", data: EMPTY });
        m.addLayer({ id: method, type: "line", source: method, layout: { "line-join": "round", visibility: "none" }, paint: { "line-color": color, "line-width": zoomed(width * 0.75, width * 1.5), ...(dash && { "line-dasharray": dash }) } });
      }
      m.addSource("seen", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "seen", type: "circle", source: "seen", paint: { "circle-color": NOW, "circle-radius": zoomed(2.4, 6), "circle-stroke-color": INK, "circle-stroke-width": zoomed(0.8, 1.6) } });
      // Wider than the line, so that a finger can hit it.
      m.addLayer({ id: "hit", type: "line", source: "gaps", paint: { "line-color": INK, "line-opacity": 0, "line-width": 22 } });
      setReady(true);
    });
    m.on("click", "hit", (e) => {
      const index = e.features?.[0]?.properties?.gap as number | undefined;
      if (index !== undefined) pick.current(index);
    });
    m.on("mouseenter", "hit", () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", "hit", () => { m.getCanvas().style.cursor = ""; });
    map.current = m;
    return () => {
      map.current = null;
      setReady(false);
      m.remove();
    };
  }, [track]);

  const data = useMemo(() => view && { seen: seenPoints(track, view), gaps: gapLines(track, view), methods: METHODS.map((m) => [m, methodLines(track, view, m)] as const) }, [track, view]);
  useEffect(() => {
    if (!ready || !data) return;
    const put = (id: string, value: GeoJSON.FeatureCollection) => map.current?.getSource<GeoJSONSource>(id)?.setData(value);
    put("seen", data.seen);
    put("gaps", data.gaps);
    for (const [method, lines] of data.methods) put(method, lines);
  }, [ready, data]);

  useEffect(() => {
    if (ready) for (const m of METHODS) map.current?.setLayoutProperty(m, "visibility", shown.includes(m) ? "visible" : "none");
  }, [ready, shown]);

  const target = useMemo(() => (view && gap !== null ? boxOfGap(track, view, gap, shown) : null), [track, view, gap, shown]);
  useEffect(() => {
    if (!ready) return;
    map.current?.setFilter("chosen", ["==", ["get", "gap"], gap ?? -1]);
    // Where a track passes twice, the lines of the other gaps would hide the chosen one.
    const faint: ExpressionSpecification | number = gap === null ? 1 : ["case", ["==", ["get", "gap"], gap], 1, 0.12];
    for (const m of METHODS) map.current?.setPaintProperty(m, "line-opacity", faint);
    map.current?.fitBounds(target ?? boxOf(track.map((p) => p.at)), { padding: target ? 70 : 36, maxZoom: 17, duration: 900 });
  }, [ready, gap, target, track]);

  return <div ref={box} className="size-full" role="region" aria-label="Map of the recorded track, the points that were left and the reconstructions" />;
}
