"use client";

import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { LngLat } from "@/lib/geo/coords";
import type { Detail, Pick } from "@/lib/traces/detail";
import { MapDetail } from "../detail/map-detail";
import { INK, NOW, openMap, zoomed } from "../map/base-map";
import { boxOfTowers, FLOW, HOUR_COLOR, SQUARE, type PhoneScene } from "./phone-scene";

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const feature = (geometry: GeoJSON.Geometry, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({ type: "Feature", properties, geometry });
const point = (at: LngLat, properties: GeoJSON.GeoJsonProperties = {}) => feature({ type: "Point", coordinates: [...at] }, properties);
const line = (points: readonly LngLat[], properties: GeoJSON.GeoJsonProperties = {}) => feature({ type: "LineString", coordinates: points.map((p) => [...p]) }, properties);

export default function PhoneMap({ scene, pick, detail, onDetail }: { scene: PhoneScene; pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const [live, setLive] = useState<MapLibre | null>(null);
  const ready = live !== null;
  // The towers of a file stay the same, so the map only looks for its place once.
  const [bounds] = useState(() => boxOfTowers(scene));

  useEffect(() => {
    const m = openMap(box.current!, bounds, (m) => {
      const empty = { type: "geojson" as const, data: collection([]) };
      for (const id of ["chosen", "squares", "flows", "way", "towers", "marks"]) m.addSource(id, empty);
      m.addLayer({ id: "squares", type: "fill", source: "squares", paint: { "fill-color": SQUARE, "fill-opacity": ["+", 0.12, ["*", 0.6, ["get", "share"]]] } });
      m.addLayer({ id: "squares-edge", type: "line", source: "squares", paint: { "line-color": "#fff", "line-width": 1.5 } });
      m.addLayer({ id: "flows", type: "line", source: "flows", layout: { "line-cap": "round" }, paint: { "line-color": FLOW, "line-opacity": ["+", 0.3, ["*", 0.55, ["get", "share"]]], "line-width": ["+", 1.5, ["*", 11, ["get", "share"]]] } });
      m.addLayer({ id: "chosen", type: "line", source: "chosen", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": NOW, "line-width": 5 } });
      m.addLayer({ id: "way", type: "line", source: "way", layout: { "line-join": "round" }, paint: { "line-color": INK, "line-width": 1.4, "line-opacity": 0.45 } });
      m.addLayer({ id: "towers", type: "circle", source: "towers", paint: { "circle-color": INK, "circle-opacity": 0.75, "circle-radius": ["+", 2.2, ["*", 13, ["get", "size"]]], "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });
      m.addLayer({ id: "marks", type: "circle", source: "marks", paint: { "circle-color": ["get", "color"], "circle-radius": zoomed(8, 14), "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
      setLive(m);
    });
    map.current = m;
    return () => { map.current = null; setLive(null); m.remove(); };
  }, [bounds]);

  useEffect(() => {
    if (!ready) return;
    const put = (id: string, features: GeoJSON.Feature[]) => map.current?.getSource<GeoJSONSource>(id)?.setData(collection(features));
    put("squares", scene.squares.map((s) => feature({ type: "Polygon", coordinates: [s.ring.map((p) => [...p])] }, { share: s.share })));
    put("flows", scene.flows.map((f) => line(f.line, { share: f.share })));
    put("way", scene.way.length > 1 ? [line(scene.way.map((w) => w.at))] : []);
    put("towers", scene.towers.map((t) => point(t.at, { size: t.size })));
    put("marks", [...(scene.work ? [point(scene.work, { color: HOUR_COLOR.WORK })] : []), ...(scene.home ? [point(scene.home, { color: HOUR_COLOR.HOME })] : [])]);
  }, [ready, scene]);

  const chosen = detail?.line;
  useEffect(() => { live?.getSource<GeoJSONSource>("chosen")?.setData(collection(chosen ? [line(chosen)] : [])); }, [live, chosen]);

  return (
    <div className="relative size-full">
      <div ref={box} className="size-full overflow-hidden rounded-3xl" role="region" aria-label="Map of the towers and of what was found" />
      <MapDetail map={live} pick={pick} detail={detail} onDetail={onDetail} hint="Click a tower, a line or a square for its details" />
    </div>
  );
}
