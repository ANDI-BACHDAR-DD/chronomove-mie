"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, LngLatBoundsLike, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export const INK = "#131b33";
export const NOW = "#ffd028";
/** Two widths, for far away and for close by. */
export const zoomed = (far: number, near: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 10, far, 16, near];
const ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"];
/** A quiet street map from open data, without a key. If its tiles do not arrive, the tracks are still drawn. */
const STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { land: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": "#edf2f9" } },
    { id: "wood", type: "fill", source: "land", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]], paint: { "fill-color": "#dcebdd", "fill-opacity": 0.8 } },
    { id: "water", type: "fill", source: "land", "source-layer": "water", paint: { "fill-color": "#b9d6f5" } },
    { id: "rivers", type: "line", source: "land", "source-layer": "waterway", paint: { "line-color": "#b9d6f5", "line-width": zoomed(0.6, 3) } },
    { id: "buildings", type: "fill", source: "land", "source-layer": "building", minzoom: 14, paint: { "fill-color": "#dde5f1" } },
    { id: "paths", type: "line", source: "land", "source-layer": "transportation", minzoom: 13, filter: ["in", ["get", "class"], ["literal", ["path", "track"]]], paint: { "line-color": "#bfcadd", "line-width": 1, "line-dasharray": [2, 1.5] } },
    { id: "roads", type: "line", source: "land", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ROADS]], layout: { "line-cap": "round" }, paint: { "line-color": "#ffffff", "line-width": zoomed(0.7, 7) } },
    { id: "rails", type: "line", source: "land", "source-layer": "transportation", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]], paint: { "line-color": "#aebbd2", "line-width": zoomed(0.6, 1.6) } },
    { id: "streets", type: "symbol", source: "land", "source-layer": "transportation_name", minzoom: 14.5, layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11 }, paint: { "text-color": "#5f6b86", "text-halo-color": "#ffffff", "text-halo-width": 1.4 } },
    { id: "names", type: "symbol", source: "land", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "quarter", "neighbourhood"]]], layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": zoomed(11, 14), "text-max-width": 8 }, paint: { "text-color": "#525d76", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } },
  ],
};

/** A colour of the theme as the map wants it, which knows no CSS variables. */
export const plainColor = (css: string) => (css.startsWith("var(") ? getComputedStyle(document.documentElement).getPropertyValue(css.slice(4, -1)).trim() : css);

/** The map that every page with one starts from. `tilted`: it may be turned and tilted. Sources go in on `style.load`, which also comes when the tiles do not. */
export function openMap(container: HTMLElement, bounds: LngLatBoundsLike, onStyle: (map: MapLibre) => void, tilted = false): MapLibre {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const map = new maplibregl.Map({
    container, style: STYLE, bounds, fitBoundsOptions: { padding: 36 }, maxZoom: 18.5, ...(tilted && { maxPitch: 85 }),
    // Where the page scrolls, one finger scrolls it and two move the map.
    cooperativeGestures: window.matchMedia("(max-width: 1023px)").matches, attributionControl: { compact: true }, dragRotate: tilted, pitchWithRotate: tilted, ...(calm && { fadeDuration: 0 }),
  });
  if (!tilted) map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: tilted, visualizePitch: tilted }), "top-right");
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 110 }), "bottom-left");
  // Missing tiles are no reason to fill the console: what matters does not depend on them.
  map.on("error", () => {});
  map.on("style.load", () => onStyle(map));
  return map;
}
