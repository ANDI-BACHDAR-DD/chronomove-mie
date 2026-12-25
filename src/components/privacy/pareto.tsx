import type { PrivacyCurve } from "@/lib/dataset/build";
import type { Outcome, PrivacySetup } from "@/lib/privacy/sandbox";
import { SENT, SENT_ONCE } from "./style";

const [W, H, LEFT, TOP, BOTTOM] = [620, 400, 52, 14, 48];
const COLOR = { EACH_POINT: SENT, ONE_PER_PLACE: SENT_ONCE } as const;
export const curveName = (c: { reporting: PrivacyCurve["reporting"]; adaptive: boolean }) => `${c.reporting === "EACH_POINT" ? "Fresh noise each time" : "One answer per place"}, ${c.adaptive ? "adaptive" : "uniform"}`;

/** Risk against usefulness. Every curve runs through the same thirteen values of ε. */
export function Pareto({ curves, setup, now }: { curves: PrivacyCurve[]; setup: PrivacySetup; now: Outcome | null }) {
  const x = (v: number) => LEFT + (v / 100) * (W - LEFT - 14);
  const y = (v: number) => TOP + (1 - v / 100) * (H - TOP - BOTTOM);
  const chosen = curves.find((c) => c.reporting === setup.reporting && c.adaptive === setup.adaptive);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Risk of finding the home against usefulness of the data, for four ways of adding noise. The numbers are in the table below.">
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <path d={`M${LEFT} ${y(v)}H${W - 14}M${x(v)} ${TOP}V${H - BOTTOM}`} stroke="var(--color-line)" />
            <text x={LEFT - 8} y={y(v) + 4.5} textAnchor="end" fontSize="13" fill="var(--color-muted)">{v}%</text>
            <text x={x(v)} y={H - BOTTOM + 18} textAnchor={v === 100 ? "end" : "middle"} fontSize="13" fill="var(--color-muted)">{v}%</text>
          </g>
        ))}
        <text x={x(50)} y={H - 6} textAnchor="middle" fontSize="13.5" fill="var(--color-ink)">Usefulness kept</text>
        <text transform={`translate(13 ${y(50)}) rotate(-90)`} textAnchor="middle" fontSize="13.5" fill="var(--color-ink)">Homes found</text>
        {[...curves].sort((a) => (a === chosen ? 1 : -1)).map((c) => (
          <g key={curveName(c)} opacity={c === chosen ? 1 : 0.55}>
            <path d={`M${c.points.map((p) => `${x(p.utilityPct).toFixed(1)} ${y(p.riskPct).toFixed(1)}`).join("L")}`} fill="none" stroke={COLOR[c.reporting]} strokeWidth={c === chosen ? 3.5 : 2.2} strokeDasharray={c.adaptive ? "9 5" : undefined} strokeLinejoin="round" />
            {c.points.map((p) => <circle key={p.epsilon} cx={x(p.utilityPct)} cy={y(p.riskPct)} r="8" fill="transparent"><title>{`${curveName(c)}, ε = ${p.epsilon} per metre: ${p.riskPct.toFixed(0)}% of homes found, ${p.utilityPct.toFixed(0)}% of usefulness kept`}</title></circle>)}
          </g>
        ))}
        {now && <circle cx={x(now.utilityPct)} cy={y(now.riskPct)} r="9" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="3" />}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {curves.map((c) => <span key={curveName(c)} className="flex items-center gap-2"><svg viewBox="0 0 34 8" className="h-2 w-8.5" aria-hidden><path d="M1 4H33" stroke={COLOR[c.reporting]} strokeWidth="3" strokeDasharray={c.adaptive ? "8 5" : undefined} /></svg>{curveName(c)}</span>)}
        <span className="flex items-center gap-2"><svg viewBox="0 0 14 14" className="size-3.5" aria-hidden><circle cx="7" cy="7" r="5" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2" /></svg>Your setting</span>
      </figcaption>
    </figure>
  );
}
