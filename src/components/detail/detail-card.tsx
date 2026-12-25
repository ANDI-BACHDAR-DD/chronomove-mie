"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight, MapPinned, PhoneCall, RadioTower, Satellite, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type Ref } from "react";
import { createPortal } from "react-dom";
import type { Detail, SourceKind } from "@/lib/traces/detail";
import { cn } from "@/lib/utils";
import { ModeMark } from "../mode";

const SOURCE: Record<SourceKind, { icon: LucideIcon; name: string; look: string }> = {
  GPS: { icon: Satellite, name: "GPS", look: "bg-[#e1eafc] text-[#17459f]" },
  CDR: { icon: PhoneCall, name: "CDR", look: "bg-[#fdebd2] text-[#7d4a00]" },
  MPD: { icon: RadioTower, name: "MPD", look: "bg-[#ece3fa] text-[#53209b]" },
  MAP: { icon: MapPinned, name: "Map", look: "bg-ok-soft text-ok" },
};
export const SourceBadge = ({ kind }: { kind: SourceKind }) => {
  const { icon: Icon, name, look } = SOURCE[kind];
  return <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold", look)}><Icon className="size-3.5" aria-hidden />{name}</span>;
};

const NARROW = "(max-width: 639px)";
/** The bar at the top of a phone, in pixels. */
const HEADER = 64;
const watch = (change: () => void) => { const m = window.matchMedia(NARROW); m.addEventListener("change", change); return () => m.removeEventListener("change", change); };
const useNarrow = () => useSyncExternalStore(watch, () => window.matchMedia(NARROW).matches, () => false);

type Props = { detail: Detail | null; /** Where it points, in percent of the drawing. Null when that is out of sight. */ at: readonly [x: number, y: number] | null; onDetail: (detail: Detail | null) => void };

/** The card beside a point or line that was clicked, and the yellow dot it points to. On a phone the card is a sheet at the bottom. */
export function DetailCard({ detail, at, onDetail }: Props) {
  const narrow = useNarrow();
  const open = detail !== null;
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") onDetail(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, onDetail]);
  const pin = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  // The point and its card are both to be seen: the page moves when the card would hide the one or leave the window.
  useEffect(() => {
    if (!detail || !card.current) return;
    // Not returned: newer browsers answer with a promise, and an effect may only return a function.
    if (!narrow) { void card.current.scrollIntoView({ block: "nearest" }); return; }
    const [point, sheet] = [pin.current?.getBoundingClientRect(), card.current.getBoundingClientRect()];
    if (!point) return;
    const [top, bottom] = [HEADER + 24, sheet.top - 24];
    if (point.top < top || point.bottom > bottom) window.scrollBy({ top: point.top - (top + bottom) / 2 });
  }, [detail, narrow]);
  if (!detail) return null;

  const inside = at !== null && at[0] >= -1 && at[0] <= 101 && at[1] >= -1 && at[1] <= 101;
  const [x, y] = at ?? [50, 50];
  // Towards the side with more room, and never over the edge to the left or right.
  const beside: CSSProperties = { left: `clamp(0.5rem, calc(${x.toFixed(2)}% - 10rem), calc(100% - 20.5rem))`, ...(y > 50 ? { bottom: `calc(${(100 - y).toFixed(2)}% + 1.25rem)` } : { top: `calc(${y.toFixed(2)}% + 1.25rem)` }) };
  const content = <Card ref={card} detail={detail} onDetail={onDetail} style={narrow ? undefined : beside} className={narrow ? "fixed inset-x-3 bottom-3 z-50 max-h-[70dvh]" : "absolute z-20 w-80"} />;
  return (
    <>
      {inside && <span ref={pin} className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }} aria-hidden><span className="absolute -inset-2 animate-ping rounded-full bg-now/70 [animation-iteration-count:2]" /><span className="relative block size-4.5 rounded-full border-[3px] border-ink bg-now shadow-float" /></span>}
      {narrow ? createPortal(content, document.body) : inside && content}
    </>
  );
}

function Card({ ref, detail: d, onDetail, className, style }: { ref: Ref<HTMLDivElement>; detail: Detail; onDetail: Props["onDetail"]; className: string; style?: CSSProperties | undefined }) {
  const step = "grid size-9 place-items-center rounded-full bg-ground transition-colors hover:bg-line disabled:opacity-40";
  const outside = d.href?.startsWith("https://");
  return (
    // Keeps its place in the page while the content changes, so that the arrows stay under the finger.
    <div ref={ref} role="dialog" aria-label={`${d.title}, ${d.head}`} style={style} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} className={cn("animate-[pop_0.22s_var(--ease-out)] cursor-default overflow-y-auto rounded-3xl bg-paper p-5 text-left text-base shadow-float ring-1 ring-ink/5", className)}>
      <div className="flex items-start gap-2.5">
        {d.mark && <span className="mt-2 flex w-7.5 shrink-0 justify-center">{"mode" in d.mark ? <ModeMark mode={d.mark.mode} vertical={d.mark.mode === "STAY"} /> : <span className="size-3.5 rounded-full" style={{ background: d.mark.color }} />}</span>}
        <p className="min-w-0 flex-1 text-sm leading-snug"><b>{d.title}</b>{d.about && <span className="block text-muted">{d.about}</span>}</p>
        <button type="button" aria-label="Close" onClick={() => onDetail(null)} className="-mt-1.5 -mr-1.5 grid size-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ground hover:text-ink"><X className="size-4.5" aria-hidden /></button>
      </div>
      <p className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3" aria-live="polite"><b className="num text-2xl leading-tight tracking-tight">{d.head}</b>{d.note && <span className="text-sm text-muted">{d.note}</span>}</p>
      {d.text && <p className="font-medium">{d.text}</p>}
      <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-sm">{d.facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num text-right font-medium">{v}</dd></div>)}</dl>
      <div className="mt-3 flex items-start gap-2.5 border-t pt-3 text-sm leading-snug text-muted"><SourceBadge kind={d.source.kind} /><p className="pt-0.5">{d.source.text}</p></div>
      {d.also && <div className="mt-3 flex items-start gap-3"><p className="shrink-0 pt-1 text-sm text-muted">{d.alsoName ?? "Also here"}</p><ul className="flex flex-wrap gap-1.5">{d.also.map((a) => <li key={a.text}><button type="button" onClick={() => onDetail(a.open())} className="num rounded-full bg-ground px-3 py-1 text-sm font-medium transition-colors hover:bg-line">{a.text}</button></li>)}</ul></div>}
      {(d.step || d.href) && (
        <div className="mt-3 flex items-center justify-between gap-3">
          {d.step ? <div className="flex items-center gap-2"><button type="button" aria-label="Part before" disabled={!d.before} onClick={() => d.before && onDetail(d.before())} className={step}><ChevronLeft className="size-4.5" aria-hidden /></button><span className="num text-sm whitespace-nowrap text-muted">{d.step}</span><button type="button" aria-label="Next part" disabled={!d.after} onClick={() => d.after && onDetail(d.after())} className={step}><ChevronRight className="size-4.5" aria-hidden /></button></div> : <span />}
          {d.href && (outside ? <a href={d.href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-semibold hover:underline hover:underline-offset-4">OpenStreetMap<ArrowUpRight className="size-4" aria-hidden /></a> : <Link href={d.href} className="flex items-center gap-1 text-sm font-semibold hover:underline hover:underline-offset-4">Whole day<ArrowUpRight className="size-4" aria-hidden /></Link>)}
        </div>
      )}
    </div>
  );
}

/** Tells that there is something to click, until something was. */
export const ClickHint = ({ show, children = "Click a line or a point for its details" }: { show: boolean; children?: string }) => show && (
  <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink/85 px-4 py-1.5 text-sm font-medium whitespace-nowrap text-white backdrop-blur">{children}</p>
);
