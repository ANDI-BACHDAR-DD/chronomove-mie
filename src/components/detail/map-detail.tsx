"use client";

import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Detail, Pick } from "@/lib/traces/detail";
import { ClickHint, DetailCard } from "./detail-card";
import { reachOf } from "./pickable";

/** The layer with names of places, on maps that have one. */
export const PLACE_NAMES = "place-names";

type Props = { map: MapLibre | null; pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void; hint?: string };

/** Makes everything on a map answer to a click, and keeps the card beside its point while the map moves. */
export function MapDetail({ map, pick, detail, onDetail, hint }: Props) {
  const [used, setUsed] = useState(false);
  useEffect(() => {
    if (!map) return;
    const look = (e: MapMouseEvent) => {
      const reach = reachOf();
      const within = e.lngLat.distanceTo(map.unproject([e.point.x + reach, e.point.y]));
      // A name answers for the place it stands beside.
      const name = map.getLayer(PLACE_NAMES) && map.queryRenderedFeatures(e.point, { layers: [PLACE_NAMES] })[0]?.geometry;
      if (name && name.type === "Point") return pick([name.coordinates[0]!, name.coordinates[1]!], within);
      return pick([e.lngLat.lng, e.lngLat.lat], within);
    };
    const click = (e: MapMouseEvent) => { const found = look(e); if (found) setUsed(true); onDetail(found); };
    const move = (e: MapMouseEvent) => { if (!map.isMoving()) map.getCanvas().style.cursor = look(e) ? "pointer" : ""; };
    map.on("click", click);
    map.on("mousemove", move);
    return () => { map.off("click", click); map.off("mousemove", move); };
  }, [map, pick, onDetail]);

  const at = detail?.at;
  const watch = useCallback((change: () => void) => { map?.on("move", change); map?.on("resize", change); return () => { map?.off("move", change); map?.off("resize", change); }; }, [map]);
  // As text, because the same place has to be the same value.
  const spot = useSyncExternalStore(watch, () => {
    if (!map || !at) return "";
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const { x, y } = map.project([at[0], at[1]]);
    return `${((100 * x) / w).toFixed(2)} ${((100 * y) / h).toFixed(2)}`;
  }, () => "");
  return (
    <>
      <ClickHint show={map !== null && !used && !detail}>{hint}</ClickHint>
      <DetailCard detail={detail} at={spot ? (spot.split(" ").map(Number) as [number, number]) : null} onDetail={onDetail} />
    </>
  );
}
