"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Track } from "@/lib/lab/benchmark";
import { METHODS, type Method } from "@/lib/lab/reconstruct";
import type { LabView } from "@/lib/lab/view";
import { boxOf, boxOfGap, gapLines, methodLines, seenPoints, truthLine } from "./map-lines";
import { METHOD_STYLE } from "./method-style";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const [INK, NOW] = ["#16202e", "#ffd028"];
const zoomed = (far: number, near: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 10, far, 16, near];
const ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"];
/** A quiet street map from open data, without a key. If its tiles do not arrive, the tracks are still drawn. */
const STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { land: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": "#edf1f6" } },
    { id: "wood", type: "fill", source: "land", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]], paint: { "fill-color": "#dfe9df", "fill-opacity": 0.8 } },
    { id: "water", type: "fill", source: "land", "source-layer": "water", paint: { "fill-color": "#c6d8e8" } },
    { id: "rivers", type: "line", source: "land", "source-layer": "waterway", paint: { "line-color": "#c6d8e8", "line-width": zoomed(0.6, 3) } },
    { id: "buildings", type: "fill", source: "land", "source-layer": "building", minzoom: 14, paint: { "fill-color": "#dde3eb" } },
    { id: "paths", type: "line", source: "land", "source-layer": "transportation", minzoom: 13, filter: ["in", ["get", "class"], ["literal", ["path", "track"]]], paint: { "line-color": "#c3ccd8", "line-width": 1, "line-dasharray": [2, 1.5] } },
    { id: "roads", type: "line", source: "land", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ROADS]], layout: { "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": zoomed(0.7, 7) } },
    { id: "rails", type: "line", source: "land", "source-layer": "transportation", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]], paint: { "line-color": "#b4bfcd", "line-width": zoomed(0.6, 1.6) } },
    { id: "streets", type: "symbol", source: "land", "source-layer": "transportation_name", minzoom: 14.5, layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11 }, paint: { "text-color": "#66748a", "text-halo-color": "#ffffff", "text-halo-width": 1.4 } },
    { id: "names", type: "symbol", source: "land", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "quarter", "neighbourhood"]]], layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": zoomed(11, 14), "text-max-width": 8 }, paint: { "text-color": "#566273", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } },
  ],
};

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
    const phone = window.matchMedia("(max-width: 1023px)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const m = new maplibregl.Map({
      container: box.current!, style: STYLE, bounds: boxOf(track.map((p) => p.at)), fitBoundsOptions: { padding: 36 }, maxZoom: 18.5,
      // Where the page scrolls, one finger scrolls it and two move the map.
      cooperativeGestures: phone, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, ...(calm && { fadeDuration: 0 }),
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 110 }), "bottom-left");
    // Missing tiles are no reason to fill the console: the tracks do not depend on them.
    m.on("error", () => {});
    m.on("style.load", () => {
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
