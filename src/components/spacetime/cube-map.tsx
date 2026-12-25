"use client";

import { WebMercatorViewport } from "@deck.gl/core";
import { PathStyleExtension } from "@deck.gl/extensions";
import { ArcLayer, PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clock, hourMarks, runsBetween, whereAt, type CubePath } from "@/lib/charts/cube";
import type { PointMode } from "@/lib/dataset/modes";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import type { Meeting } from "@/lib/spacetime/meetings";
import type { FlowArc, Spot } from "@/lib/spacetime/people";
import { kilometres } from "@/lib/format";
import { position, type Detail } from "@/lib/traces/detail";
import { closestMoment, legAt, momentOf, type Trace } from "@/lib/traces/trace";
import { plural } from "@/lib/utils";
import { ClickHint, DetailCard } from "../detail/detail-card";
import { reachOf } from "../detail/pickable";
import { openMap } from "../map/base-map";
import { MODE_STYLE } from "../mode";
import { FOUND_NAME } from "@/lib/semantics/infer";

export type Angle = "TILTED" | "ABOVE" | "SIDE";
const ANGLES: Record<Angle, { pitch: number; bearing: number }> = { TILTED: { pitch: 58, bearing: -24 }, ABOVE: { pitch: 0, bearing: 0 }, SIDE: { pitch: 76, bearing: 0 } };
/** The day is this much as high as the ground is wide. */
const TALL = 0.6;

/** Where the camera has to be so that the whole cube fits, which `fitBounds` does not know: it only sees the ground. */
function lookFrom(map: MapLibre, [w, s, e, n]: Bounds, name: Angle, duration: number) {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  if (name === "ABOVE") return map.fitBounds([w, s, e, n], { ...ANGLES.ABOVE, padding: Math.min(width, height) * 0.16, duration });
  const metres = Math.max(haversine([w, s], [e, s]), haversine([w, s], [w, n]));
  const pixels = // Close to the horizon, whatever is in front looks much bigger.
    name === "SIDE" ? Math.min(width * 0.32, height * 0.42) : Math.min(width * (width < 600 ? 0.48 : 0.62), height * 0.6);
  const metresPerPixel = 40_075_017 * Math.cos((((s + n) / 2) * Math.PI) / 180) / 512;
  map.easeTo({ center: [(w + e) / 2, (s + n) / 2], zoom: Math.log2((metresPerPixel * pixels) / metres), ...ANGLES[name], offset: [0, height * (name === "SIDE" ? 0.24 : 0.17)], duration });
}

export type CubeScene = {
  paths: CubePath[]; /** The part of the day whose lines are drawn. */ window: [from: number, to: number]; time: number; /** The whole height. */ day: [from: number, to: number];
  meetings: Meeting[]; chosen: Meeting | null; flows: FlowArc[] | null;
};
export type Bounds = [west: number, south: number, east: number, north: number];
type Color = [number, number, number, number];
type Line = { path: [number, number, number][]; color: Color; width: number; dash: [number, number] };

const tallOf = ([w, s, e, n]: Bounds) => TALL * Math.max(haversine([w, s], [e, s]), haversine([w, s], [w, n]));
/** What deck.gl sees, so that a place in the air can be found on the screen. */
const viewOf = (map: MapLibre) => {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const { lng, lat } = map.getCenter();
  return new WebMercatorViewport({ width, height, longitude: lng, latitude: lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() });
};

type Props = { scene: CubeScene; traces: Trace[]; streets: LngLat[][]; bounds: Bounds; angle: { name: Angle; asked: number }; detail: Detail | null; onDetail: (detail: Detail | null) => void };

/** The space-time cube over a street map: height is the time of day. */
export default function CubeMap({ scene, traces, streets, bounds, angle, detail, onDetail }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const overlay = useRef<MapboxOverlay | null>(null);
  const [live, setLive] = useState<MapLibre | null>(null);
  const ready = live !== null;
  const [used, setUsed] = useState(false);
  const [w, s, e, n] = bounds;

  useEffect(() => {
    const deck = new MapboxOverlay({ interleaved: false, layers: [] });
    const m = openMap(box.current!, [w, s, e, n], (styled) => setLive(styled), true);
    m.addControl(deck);
    lookFrom(m, [w, s, e, n], "TILTED", 0);
    map.current = m;
    overlay.current = deck;
    return () => {
      map.current = overlay.current = null;
      setLive(null);
      m.remove();
    };
  }, [w, s, e, n]);

  useEffect(() => {
    if (angle.asked > 0 && map.current) lookFrom(map.current, [w, s, e, n], angle.name, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1100);
  }, [angle, w, s, e, n]);

  const theme = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    const rgb = (css: string, alpha = 255): Color => {
      const hex = css.startsWith("var(") ? style.getPropertyValue(css.slice(4, -1)).trim() : css;
      return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(alpha) as Color;
    };
    return { rgb, font: getComputedStyle(document.body).fontFamily };
  }, []);

  const moment = detail?.moment && detail.moment.t >= scene.window[0] && detail.moment.t <= scene.window[1] && !scene.flows ? detail.moment : null;
  const layers = useMemo(() => {
    const { rgb, font } = theme;
    const [dayFrom, dayTo] = scene.day;
    const tall = tallOf([w, s, e, n]);
    const height = (t: number) => ((t - dayFrom) / (dayTo - dayFrom)) * tall;
    const lift = (p: readonly [number, number, number]): [number, number, number] => [p[0], p[1], height(p[2])];
    const [low, high] = [shift([w, s], -300, -300), shift([e, n], 300, 300)];
    const corners: LngLat[] = [low, [high[0], low[1]], high, [low[0], high[1]]];
    const plane = (t: number) => corners.map((c): [number, number, number] => [c[0], c[1], height(t)]);
    const INK = rgb("var(--color-ink)");
    const labels = { fontFamily: font, fontWeight: 600, characterSet: "auto" as const, fontSettings: { sdf: true, radius: 10 }, outlineWidth: 3, outlineColor: [255, 255, 255, 255] as Color, getColor: INK };

    // The part of the day that the card is about.
    const about = moment && scene.paths.find((p) => p.label === moment.label);
    const trace = about && traces.find((t) => t.label === about.label);
    const leg = trace?.legs[legAt(trace, moment!.t)];
    const lit = scene.flows || !about || !leg ? [] : runsBetween(about, Math.max(leg.from, scene.window[0]), Math.min(leg.to, scene.window[1])).map((r) => r.points.map(lift));

    const runs = scene.flows ? [] : scene.paths.flatMap((path) => runsBetween(path, ...scene.window));
    const line = (mode: PointMode, points: [number, number, number][]): Line => {
      const { color, dash, width } = MODE_STYLE[mode];
      const [on, off] = (dash ?? "1 0").split(" ").map(Number) as [number, number];
      // Counted in half widths. Round ends reach one of them beyond each dash, so dashes are shorter and gaps wider by two.
      return { path: points.map(lift), color: rgb(color), width: width * 1.15, dash: dash ? [Math.max((2 * on) / width - 2, 0.1), (2 * off) / width + 2] : [0, 0] };
    };
    const lines = runs.map((r) => line(r.mode, r.points));
    const here = scene.paths.flatMap((path) => {
      const at = whereAt(path, scene.time);
      return at ? [{ label: path.label, at: [at[0], at[1]] as LngLat, mode: at[2] }] : [];
    });
    // Who stands where somebody else stands gets a line of text of their own.
    const people = here.map((p, i) => ({ ...p, row: here.slice(0, i).filter((q) => haversine(q.at, p.at) < tall / 14).length }));
    const axis = hourMarks(dayFrom, dayTo).map((t) => ({ at: lift([low[0], low[1], t]), text: clock(t) }));
    const spots = [...new Map(scene.flows?.flatMap((f) => [f.from, f.to]).map((spot) => [spot.key, spot])).values()];
    // Where places lie close together, the one with the most trips keeps its name. The table has all of them.
    const busy = (key: string) => scene.flows?.reduce((sum, f) => sum + (f.from.key === key || f.to.key === key ? f.trips.length : 0), 0) ?? 0;
    const named = [...spots].sort((a, b) => busy(b.key) - busy(a.key)).reduce<Spot[]>((kept, spot) => (kept.some((k) => haversine(k.at, spot.at) < tall / 9) ? kept : [...kept, spot]), []);

    return [
      // The street map comes from another server and may be missing. These lines are always there.
      new PathLayer<LngLat[]>({ id: "streets", data: streets, getPath: (d) => d as unknown as [number, number][], getColor: rgb("#9fadbe", 150), getWidth: 1.2, widthUnits: "pixels", jointRounded: true }),
      new PathLayer<Line>({ id: "shadows", data: runs.map((r) => ({ path: r.points.map(([x, y]) => [x, y, 0]), color: rgb("#5d6b80", 150), width: 1.6, dash: [0, 0] })), getPath: (d) => d.path, getColor: (d) => d.color, getWidth: (d) => d.width, widthUnits: "pixels", jointRounded: true }),
      new PathLayer<Meeting>({ id: "meetings", data: scene.flows ? [] : scene.meetings.filter((m) => m.from <= scene.time), getPath: (m) => m.path.filter((p, i) => p[2] <= scene.time || i === 0).concat(m.to > scene.time ? [[m.path[0]![0], m.path[0]![1], scene.time]] : []).map(lift), getColor: (m) => (m === scene.chosen ? rgb("var(--color-ink)", 120) : rgb("var(--color-ink)", 48)), getWidth: 20, widthUnits: "pixels", billboard: true, capRounded: true, jointRounded: true, updateTriggers: { getPath: [scene.time, tall], getColor: scene.chosen } }),
      new PathLayer<[number, number, number][]>({ id: "lit", data: lit, getPath: (d) => d, getColor: rgb("var(--color-now)"), getWidth: 12, widthUnits: "pixels", billboard: true, capRounded: true, jointRounded: true }),
      new PathLayer<Line, { getDashArray: (d: Line) => [number, number]; dashJustified: boolean }>({ id: "paths", data: lines, getPath: (d) => d.path, getColor: (d) => d.color, getWidth: (d) => d.width, widthUnits: "pixels", billboard: true, jointRounded: true, capRounded: true, getDashArray: (d) => d.dash, dashJustified: false, extensions: [new PathStyleExtension({ highPrecisionDash: true })] }),
      new ArcLayer<FlowArc>({ id: "flows", pickable: true, data: scene.flows ?? [], getSourcePosition: (f) => [...f.from.at] as [number, number], getTargetPosition: (f) => [...f.to.at] as [number, number], getSourceColor: (f) => rgb(MODE_STYLE[f.mode].color, 110), getTargetColor: (f) => rgb(MODE_STYLE[f.mode].color), getWidth: (f) => 1.5 + 2.5 * f.trips.length, getHeight: 0.6, getTilt: (f) => (f.from.key < f.to.key ? 12 : -12), widthUnits: "pixels", greatCircle: false }),
      new ScatterplotLayer<Spot>({ id: "spots", data: spots, getPosition: (spot) => [...spot.at] as [number, number], getRadius: 5, radiusUnits: "pixels", stroked: true, getFillColor: [255, 255, 255, 255], getLineColor: INK, getLineWidth: 2.5, lineWidthUnits: "pixels", billboard: true }),
      new TextLayer<Spot>({ ...labels, id: "spot-names", data: named, getPosition: (spot) => [...spot.at] as [number, number], getText: (spot) => spot.name, getSize: 14, getTextAnchor: "start", getPixelOffset: [10, 0] }),
      ...(scene.flows ? [] : [
        new PathLayer<{ path: [number, number, number][] }>({ id: "axis", data: [{ path: [lift([low[0], low[1], dayFrom]), lift([low[0], low[1], dayTo])] }], getPath: (d) => d.path, getColor: rgb("var(--color-muted)"), getWidth: 1.5, widthUnits: "pixels", billboard: true }),
        new TextLayer<{ at: [number, number, number]; text: string }>({ ...labels, id: "hours", data: axis, getPosition: (d) => d.at, getText: (d) => d.text, getSize: 13, getTextAnchor: "end", getPixelOffset: [-9, 0], getColor: rgb("var(--color-muted)") }),
        new PolygonLayer<{ ring: [number, number, number][] }>({ id: "now", data: [{ ring: plane(scene.time) }], getPolygon: (d) => d.ring, getFillColor: rgb("var(--color-now)", 56), getLineColor: [185, 143, 0, 255], getLineWidth: 1.5, lineWidthUnits: "pixels", parameters: { depthWriteEnabled: false } }),
        new ScatterplotLayer<(typeof people)[number]>({ id: "people", data: people, getPosition: (p) => lift([p.at[0], p.at[1], scene.time]), getRadius: 6.5, radiusUnits: "pixels", stroked: true, getFillColor: (p) => rgb(MODE_STYLE[p.mode].color), getLineColor: [255, 255, 255, 255], getLineWidth: 2, lineWidthUnits: "pixels", billboard: true, parameters: { depthCompare: "always" } }),
        new TextLayer<(typeof people)[number]>({ ...labels, id: "names", data: people, getPosition: (p) => lift([p.at[0], p.at[1], scene.time]), getText: (p) => p.label, getSize: 14, getTextAnchor: "start", getPixelOffset: (p) => [12, -17 * p.row], updateTriggers: { getPixelOffset: people.map((p) => p.row).join() }, parameters: { depthCompare: "always" } }),
      ]),
    ];
  }, [scene, streets, theme, w, s, e, n, moment, traces]);

  useEffect(() => {
    if (ready) overlay.current?.setProps({ layers });
  }, [layers, ready]);

  const heightAt = useCallback((t: number) => ((t - scene.day[0]) / (scene.day[1] - scene.day[0])) * tallOf([w, s, e, n]), [scene.day, w, s, e, n]);
  useEffect(() => {
    if (!live) return;
    const look = ({ point: { x, y } }: MapMouseEvent): Detail | null => {
      const reach = reachOf();
      if (scene.flows) {
        const arc = overlay.current?.pickObject({ x, y, radius: reach, layerIds: ["flows"] })?.object as FlowArc | undefined;
        return arc ? flowDetail(arc) : null;
      }
      const view = viewOf(live);
      const drawn = scene.paths.map((path) => ({ label: path.label, points: runsBetween(path, ...scene.window).flatMap((r) => r.points).map(([lng, lat, t]) => { const [px, py] = view.project([lng, lat, heightAt(t)]); return [px!, py!, t] as const; }) }));
      const hit = closestMoment(drawn, [x, y], reach);
      const trace = hit && traces.find((t) => t.label === hit.label);
      return trace ? momentOf(trace, hit.t) : null;
    };
    const click = (event: MapMouseEvent) => { const found = look(event); if (found) setUsed(true); onDetail(found); };
    const move = (event: MapMouseEvent) => { if (!live.isMoving()) live.getCanvas().style.cursor = look(event) ? "pointer" : ""; };
    live.on("click", click);
    live.on("mousemove", move);
    return () => { live.off("click", click); live.off("mousemove", move); };
  }, [live, scene, traces, heightAt, onDetail]);

  // The card stands beside its point in the air, also while the map turns.
  const at = useMemo((): [number, number, number] | null => {
    if (!detail) return null;
    if (scene.flows) return detail.moment ? null : [detail.at[0], detail.at[1], 0];
    const path = moment && scene.paths.find((p) => p.label === moment.label);
    const on = path && whereAt(path, Math.max(path.points[0]![2], moment.t));
    return on ? [on[0], on[1], heightAt(moment.t)] : null;
  }, [detail, moment, scene.flows, scene.paths, heightAt]);
  const watch = useCallback((change: () => void) => { live?.on("move", change); live?.on("resize", change); return () => { live?.off("move", change); live?.off("resize", change); }; }, [live]);
  const spot = useSyncExternalStore(watch, () => {
    if (!live || !at) return "";
    const view = viewOf(live);
    const [x, y] = view.project(at);
    return `${((100 * x!) / view.width).toFixed(2)} ${((100 * y!) / view.height).toFixed(2)}`;
  }, () => "");

  return (
    <div className="relative size-full">
      <div ref={box} className="size-full overflow-hidden rounded-3xl" />
      <ClickHint show={ready && !used && !detail}>{scene.flows ? "Click an arc for its details" : undefined}</ClickHint>
      <DetailCard detail={spot ? detail : null} at={spot ? (spot.split(" ").map(Number) as [number, number]) : null} onDetail={onDetail} />
    </div>
  );
}

/** One arc: everyone who went from the one place to the other by the same means. */
const flowDetail = ({ from, to, mode, trips }: FlowArc): Detail => ({
  at: to.at, title: `${from.name} to ${to.name}`, head: plural(trips.length, "trip"), text: FOUND_NAME[mode], mark: { mode },
  facts: [...trips.slice(0, 4).map((t) => [t.label, `${clock(t.leaves)} to ${clock(t.arrives)}, ${kilometres(t.metres)}`] as const), ["Arrives at", position(to.at)]],
  source: { kind: "GPS", text: "Places and ways of travelling were worked out from GPS positions and times." },
});
