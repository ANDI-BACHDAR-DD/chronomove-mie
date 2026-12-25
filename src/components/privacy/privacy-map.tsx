"use client";

import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LngLat } from "@/lib/geo/coords";
import { INK, openMap, zoomed } from "../map/base-map";
import { circlesOf, lineOf, linksOf, pointsOf, roomAround } from "./privacy-lines";
import { SENT } from "./style";

export type Scene = { truth: LngLat[]; sent: LngLat[]; circles: { at: LngLat; metres: number }[]; home: LngLat | null; guess: LngLat | null };
const EMPTY = { type: "FeatureCollection" as const, features: [] };

export default function PrivacyMap({ scene }: { scene: Scene }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const { truth } = scene;

  useEffect(() => {
    const m = openMap(box.current!, roomAround(truth), (m) => {
      for (const id of ["circles", "truth", "links", "sent", "guess", "home"]) m.addSource(id, { type: "geojson", data: EMPTY });
      m.addLayer({ id: "circle-fill", type: "fill", source: "circles", paint: { "fill-color": SENT, "fill-opacity": 0.06 } });
      m.addLayer({ id: "circle-line", type: "line", source: "circles", paint: { "line-color": SENT, "line-width": 1.4, "line-dasharray": [3, 2] } });
      m.addLayer({ id: "links", type: "line", source: "links", paint: { "line-color": SENT, "line-opacity": 0.16, "line-width": 1 } });
      m.addLayer({ id: "truth", type: "line", source: "truth", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": INK, "line-width": zoomed(2, 4) } });
      m.addLayer({ id: "sent", type: "circle", source: "sent", paint: { "circle-color": SENT, "circle-opacity": 0.7, "circle-radius": zoomed(2, 4.5) } });
      m.addLayer({ id: "home", type: "circle", source: "home", paint: { "circle-color": "#ffffff", "circle-radius": 7, "circle-stroke-color": INK, "circle-stroke-width": 4 } });
      m.addLayer({ id: "guess-ring", type: "circle", source: "guess", paint: { "circle-color": "#ffffff", "circle-radius": 9, "circle-stroke-color": "#ab1230", "circle-stroke-width": 3 } });
      m.addLayer({ id: "guess", type: "circle", source: "guess", paint: { "circle-color": "#ab1230", "circle-radius": 3.5 } });
      setReady(true);
    });
    map.current = m;
    return () => {
      map.current = null;
      setReady(false);
      m.remove();
    };
  }, [truth]);

  const data = useMemo(() => ({ circles: circlesOf(scene.circles), truth: lineOf(scene.truth), links: linksOf(scene.truth, scene.sent), sent: pointsOf(scene.sent), home: pointsOf(scene.home ? [scene.home] : []), guess: pointsOf(scene.guess ? [scene.guess] : []) }), [scene]);
  useEffect(() => {
    if (ready) for (const [id, value] of Object.entries(data)) map.current?.getSource<GeoJSONSource>(id)?.setData(value);
  }, [ready, data]);

  return <div ref={box} className="size-full" role="region" aria-label="Map of the true positions and of what was sent instead" />;
}
