import { metres, pValue, signed } from "@/lib/format";
import { BASELINES } from "@/lib/lab/benchmark";
import { METHODS } from "@/lib/lab/reconstruct";
import { deltaSize } from "@/lib/lab/stats";
import { ALPHA, comparable, coverage, METHOD_NAME } from "@/lib/lab/summary";
import type { LabView, Spread } from "@/lib/lab/view";
import { cn, plural } from "@/lib/utils";
import { METHOD_STYLE } from "./method-style";

const COLUMNS = [
  ["movingMaeM", "Mean error, on the move", metres, 1], ["maeM", "Mean error, all points", metres, 1], ["medianM", "Median error", metres, 1],
  ["dtwM", "Shape (DTW)", metres, 1], ["tqi", "TQI, 0 to 100", (v: number) => v.toFixed(1), -1], ["coveragePct", "Coverage", coverage, 0],
] as const;
const ORDER = METHODS.toReversed();

export function Scorecard({ view }: { view: LabView }) {
  const { result, spread } = view;
  const complete = comparable(result.metrics);
  const fewest = Math.min(...BASELINES.map((b) => result.tests[b].gaps));
  const best = Object.fromEntries(COLUMNS.map(([key, , , sign]) => [key, Math.min(...complete.map((m) => sign * result.metrics[m][key]))]));
  return (
    <section aria-labelledby="score" className="space-y-10">
      <div>
        <h2 id="score" className="text-2xl font-bold tracking-tight">Scorecard</h2>
        <p className="mt-2 max-w-[72ch] text-muted">{plural(result.hidden, "point")} hidden in {plural(result.gaps, "gap")}. Bold is the best in its column{complete.length < ORDER.length && ", among the methods that placed at least 99% of the points"}.</p>
        <div role="region" aria-label="Scorecard" tabIndex={0} className="relative mt-5 overflow-x-auto">
          <table className="w-full min-w-190 text-left">
            <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">Method</th>{COLUMNS.map(([key, name]) => <th key={key} scope="col" className="py-2 pr-4 font-medium">{name}</th>)}</tr></thead>
            <tbody>
              {ORDER.map((m) => (
                <tr key={m} className="border-b">
                  <th scope="row" className="py-2.5 pr-4 font-normal whitespace-nowrap"><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: METHOD_STYLE[m].color }} aria-hidden />{METHOD_NAME[m]}</th>
                  {COLUMNS.map(([key, , format, sign]) => { const v = result.metrics[m][key]; const top = sign !== 0 && complete.includes(m) && sign * v === best[key]; return <td key={key} className={cn("py-2.5 pr-4", top && "font-bold")}>{format(v)}{top && <span className="sr-only"> (best)</span>}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-[80ch] text-sm text-muted">DTW is dynamic time warping, in metres per step: it compares the shape and forgives a position that is right but early or late. TQI is defined on this site: 50 parts for the mean error, 30 for the shape, 20 for the coverage.</p>
      </div>
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-2">
        {spread && <SpreadPlot spread={spread} />}
        <div>
          <h3 className="text-xl font-bold tracking-tight">Is ACGI-2 different?</h3>
          <p className="mt-2 text-muted">Two-sided Wilcoxon signed-rank test, one mean error for each gap with movement. Cliff&apos;s delta below zero means that ACGI-2 is closer.</p>
          <dl className="mt-4 divide-y border-y">
            {BASELINES.toReversed().map((b) => {
              const { p, r, delta, gaps, meanDifferenceM } = result.tests[b];
              return (
                <div key={b} className="py-3">
                  <dt className="font-semibold">Against {METHOD_NAME[b].startsWith("ACGI") ? METHOD_NAME[b] : METHOD_NAME[b].toLowerCase()}: {p === null ? "the same in every gap" : p >= ALPHA ? "no clear difference" : r < 0 ? "closer" : "further off"}</dt>
                  {p !== null && <dd className="text-sm text-muted"><i>p</i>{pValue(p).slice(1)}, δ = {signed(delta)} ({deltaSize(delta)}), {plural(gaps, "gap")}. On average {metres(Math.abs(meanDifferenceM))} {meanDifferenceM < 0 ? "closer" : "further off"} per gap.</dd>}
                </div>
              );
            })}
          </dl>
          {fewest < 6 && <p className="mt-3 text-sm">With fewer than six gaps, this test cannot reach p &lt; .05, however large the difference is.</p>}
          <p className="mt-3 text-sm text-muted">Whoever hides other points often enough will find a significant result by chance. Settle on a setup before you look at p.</p>
        </div>
      </div>
    </section>
  );
}

const TICKS = [1, 10, 100, 1000, 10_000];
/** Errors below a metre are all the same for this question, so the axis starts there. */
const ROW = 46;
function SpreadPlot({ spread }: { spread: Record<string, Spread> }) {
  const most = Math.max(...ORDER.map((m) => spread[m]!.p90));
  const last = TICKS.find((t) => t >= most) ?? TICKS.at(-1)!;
  const [W, LEFT, H] = [460, 128, ROW * ORDER.length];
  const x = (v: number) => LEFT + (Math.log10(Math.min(last, Math.max(1, v))) / Math.max(1, Math.log10(last))) * (W - LEFT - 26);
  const text = (s: Spread) => `median ${metres(s.p50)}, half of them between ${metres(s.p25)} and ${metres(s.p75)}, 80% between ${metres(s.p10)} and ${metres(s.p90)}`;
  return (
    <figure>
      <h3 className="text-xl font-bold tracking-tight">How the errors spread</h3>
      <figcaption className="mt-2 text-muted">Hidden points on the move. The box holds the middle half of the errors with the median marked, the line the middle 80%. Each step of the scale is ten times the one before.</figcaption>
      <svg viewBox={`0 0 ${W} ${H + 34}`} className="mt-4 h-auto w-full" role="img" aria-label={`Spread of the errors. ${ORDER.map((m) => `${METHOD_NAME[m]}: ${text(spread[m]!)}`).join(". ")}.`}>
        {TICKS.filter((t) => t <= last).map((t) => <g key={t}><path d={`M${x(t)} 0V${H}`} stroke="var(--color-line)" /><text x={x(t)} y={H + 20} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{t >= 1000 ? `${t / 1000} km` : `${t} m`}</text></g>)}
        {ORDER.map((m, i) => {
          const [s, y, { color }] = [spread[m]!, i * ROW + ROW / 2, METHOD_STYLE[m]];
          return (
            <g key={m}>
              <title>{`${METHOD_NAME[m]}: ${text(s)}`}</title>
              <rect x="0" y={y - ROW / 2} width={W} height={ROW} fill="transparent" />
              <text x="0" y={y + 5} fontSize="14" fill="var(--color-ink)">{METHOD_NAME[m]}</text>
              <path d={`M${x(s.p10)} ${y}H${x(s.p90)}`} stroke={color} strokeWidth="2" />
              <rect x={x(s.p25)} y={y - 9} width={Math.max(2, x(s.p75) - x(s.p25))} height="18" rx="3" fill={color} />
              <path d={`M${x(s.p50)} ${y - 9}V${y + 9}`} stroke="#fff" strokeWidth="3" />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
