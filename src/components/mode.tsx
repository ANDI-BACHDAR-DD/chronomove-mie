import { MODE_NAME, type Mode, type PointMode } from "@/lib/dataset/modes";

/** Colour and stroke of a way of travelling. The stroke says the same as the colour, for print and for colour-blind readers. */
export const MODE_STYLE: Record<PointMode, { color: string; dash?: string; width: number }> = {
  WALK: { color: "var(--color-foot)", dash: "0.1 5", width: 3 },
  TRAIL_RUN: { color: "var(--color-foot)", dash: "6 5", width: 2.6 },
  BIKE: { color: "var(--color-bike)", dash: "11 4", width: 2.8 },
  RAIL_TRANSIT: { color: "var(--color-rail)", width: 3.6 },
  CAR: { color: "var(--color-car)", width: 2.4 },
  MOTORCYCLE: { color: "var(--color-moto)", dash: "14 3 2 3", width: 2.8 },
  STAY: { color: "var(--color-ink)", width: 1.6 },
};

export const strokeOf = (mode: PointMode, scale = 1) => {
  const { color, dash, width } = MODE_STYLE[mode];
  return { stroke: color, strokeWidth: width * scale, strokeDasharray: dash?.split(" ").map((d) => Number(d) * scale).join(" "), strokeLinecap: dash?.startsWith("0") ? ("round" as const) : ("butt" as const), strokeLinejoin: "round" as const, fill: "none" };
};

export const ModeMark = ({ mode, vertical = false }: { mode: PointMode; vertical?: boolean }) => (
  <svg viewBox={vertical ? "0 0 12 26" : "0 0 30 8"} className={vertical ? "h-6 w-3 shrink-0" : "h-2 w-7.5 shrink-0"} aria-hidden>
    {vertical ? <path d="M6 1V25" {...strokeOf(mode)} /> : <path d="M2 4H28" {...strokeOf(mode)} />}
  </svg>
);

export const ModeLegend = ({ modes, stays = false }: { modes: readonly Mode[]; stays?: boolean }) => (
  <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
    {modes.map((mode) => <li key={mode} className="flex items-center gap-2"><ModeMark mode={mode} />{MODE_NAME[mode]}</li>)}
    {stays && <li className="flex items-center gap-2"><ModeMark mode="STAY" vertical />Stays in one place</li>}
  </ul>
);
