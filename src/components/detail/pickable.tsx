"use client";

import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { Detail } from "@/lib/traces/detail";
import { cn } from "@/lib/utils";
import { ClickHint, DetailCard } from "./detail-card";

/** Fingers are wider than arrows. In pixels of the screen. */
export const REACH = { mouse: 10, touch: 20 } as const;
export const reachOf = () => (window.matchMedia("(pointer: coarse)").matches ? REACH.touch : REACH.mouse);

type Props = {
  size: readonly [width: number, height: number]; label: string; className?: string; children: ReactNode;
  /** What lies at a place of the drawing. `within` is in the units of the drawing. */ find: (x: number, y: number, within: number) => Detail | null;
  detail: Detail | null; onDetail: (detail: Detail | null) => void; /** Where the card points, in the units of the drawing. */ anchor: readonly [number, number] | null; hint?: boolean;
};

/**
 * A drawing in which points and lines can be clicked. It fills its box, so that percent of the one are percent of the other.
 * A name stands beside its point: whatever has `data-spot="x y"` answers for the point at that place.
 */
export function Pickable({ size: [w, h], label, className, children, find, detail, onDetail, anchor, hint = false }: Props) {
  const [hot, setHot] = useState(false);
  const [used, setUsed] = useState(false);
  const look = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = w / box.width;
    const [x, y] = (e.target as Element).closest("[data-spot]")?.getAttribute("data-spot")?.split(" ").map(Number) ?? [];
    if (x !== undefined && y !== undefined) return find(x, y, reachOf() * scale);
    return find((e.clientX - box.left) * scale, (e.clientY - box.top) * scale, reachOf() * scale);
  };
  return (
    <div className="relative" style={{ "--ratio": w / h } as CSSProperties}>
      <svg viewBox={`0 0 ${w} ${h}`} role="group" aria-label={label} className={cn("block h-auto w-full", hot && "cursor-pointer", className)} onMouseMove={(e) => setHot(look(e) !== null)} onMouseLeave={() => setHot(false)} onClick={(e) => { const found = look(e); if (found) setUsed(true); onDetail(found); }}>{children}</svg>
      <ClickHint show={hint && !used && !detail} />
      <DetailCard detail={detail} at={anchor && [(100 * anchor[0]) / w, (100 * anchor[1]) / h]} onDetail={onDetail} />
    </div>
  );
}
