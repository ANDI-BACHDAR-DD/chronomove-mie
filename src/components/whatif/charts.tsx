import { cn } from "@/lib/utils";
import { MEASURES, UNKNOWNS, type Result, type Setup, type Swing } from "@/lib/whatif/model";
import { amount, change, points, share, spread, TRAVEL_NAME } from "@/lib/whatif/report";
import { TRAVEL, type Travel } from "@/lib/whatif/sources";

const COLOR: Record<Travel, string> = { CAR: "var(--color-car)", MOTO: "var(--color-moto)", PT: "var(--color-rail)", BIKE: "var(--color-bike)", WALK: "var(--color-foot)" };
const [LESS, MORE] = ["var(--color-ok)", "var(--color-danger)"];
/** A round step so that the axis gets about four marks. */
function marks(max: number): number[] {
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * power).find((v) => v >= rough)!;
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
}

/** From today's CO2 to the one after, measure by measure. */
export function Waterfall(props: { setup: Setup; result: Result }) {
  return (
    <figure>
      <Steps {...props} />
      <Steps {...props} narrow />
      <figcaption className="mt-1 text-sm text-muted">Kilograms of CO2 a day, mean of all draws. The mark on &ldquo;After&rdquo; holds 90% of them.</figcaption>
    </figure>
  );
}

/** Drawn once for wide and once for narrow screens, so that the letters keep their size. */
function Steps({ setup, result, narrow = false }: { setup: Setup; result: Result; narrow?: boolean }) {
  const [W, H, LEFT, TOP, BOTTOM] = narrow ? [350, 330, 42, 26, 42] : [660, 350, 58, 26, 30];
  const steps = MEASURES.filter((m) => setup.on[m]);
  /** Where the sum stands after some of the steps. */
  const level = (count: number) => steps.slice(0, count).reduce((sum, m) => sum + result.parts[m].mean, result.today.kg.mean);
  const bars = [
    { name: "Today", from: 0, to: level(0), total: true },
    ...steps.map((m, i) => ({ name: { ZONE: "Car-free campus", TRANSIT: "Public transport", BIKE: "Cycle lane" }[m], from: level(i), to: level(i + 1), total: false })),
    { name: "After", from: 0, to: result.after.kg.mean, total: true },
  ];
  const max = Math.max(...bars.map((b) => Math.max(b.from, b.to)), result.after.kg.high) * 1.04;
  const y = (v: number) => TOP + (1 - v / max) * (H - TOP - BOTTOM);
  const slot = (W - LEFT) / bars.length;
  const width = Math.min(92, slot * 0.66);
  return (
      <svg viewBox={`0 0 ${W} ${H}`} className={cn("h-auto w-full", narrow ? "sm:hidden" : "hidden sm:block")} role="img" aria-label={`CO2 a day: ${bars.map((b) => `${b.name} ${b.total ? amount(b.to) : change(b.to - b.from)} kg`).join(", ")}.`}>
        {marks(max).map((v) => <g key={v}><path d={`M${LEFT} ${y(v)}H${W}`} stroke="var(--color-line)" /><text x={LEFT - 8} y={y(v) + 4.5} textAnchor="end" fontSize="13" fill="var(--color-muted)">{new Intl.NumberFormat("en-US").format(v)}</text></g>)}
        {bars.map((b, i) => {
          const x = LEFT + slot * i + (slot - width) / 2;
          const [top, bottom] = [y(Math.max(b.from, b.to)), y(Math.min(b.from, b.to))];
          const next = bars[i + 1];
          return (
            <g key={b.name}>
              <rect x={x} y={top} width={width} height={Math.max(2, bottom - top)} fill={b.total ? "var(--color-ink)" : b.to <= b.from ? LESS : MORE} />
              {next && <path d={`M${x + width} ${y(b.to)}H${LEFT + slot * (i + 1) + (slot - width) / 2}`} stroke="var(--color-muted)" strokeDasharray="3 3" />}
              {b.name === "After" && <path d={`M${x + width / 2} ${y(result.after.kg.low)}V${y(result.after.kg.high)}m-7 0h14M${x + width / 2 - 7} ${y(result.after.kg.low)}h14`} stroke="#8fa0b5" strokeWidth="2.5" fill="none" />}
              <text x={x + width / 2} y={(b.name === "After" ? Math.min(top, y(result.after.kg.high)) : top) - 8} textAnchor="middle" fontSize={narrow ? 13.5 : 15} fontWeight="700" fill="var(--color-ink)">{b.total ? amount(b.to) : change(b.to - b.from)}</text>
              <text x={x + width / 2} y={H - BOTTOM + 20} textAnchor="middle" fontSize={narrow ? 12.5 : 13.5} fill="var(--color-ink)">{narrow ? b.name.split(" ").map((word, line) => <tspan key={word} x={x + width / 2} dy={line * 15}>{word}</tspan>) : b.name}</text>
            </g>
          );
        })}
      </svg>
  );
}

export function ModeShift({ result }: { result: Result }) {
  const modes = TRAVEL.filter((m) => result.today.trips[m] > 0 || result.after.trips[m].mean > 0.0005);
  const max = Math.max(...modes.flatMap((m) => [result.today.trips[m], result.after.trips[m].high]));
  return (
    <div role="region" aria-label="Trips by mode" tabIndex={0} className="relative overflow-x-auto">
      <table className="w-full text-left">
        <thead><tr className="border-y text-sm text-muted">{["Mode", "Today above, after below", "Today", "After", "Change in points"].map((h, i) => <th key={h} scope="col" className={cn("py-2 pr-4 font-medium", i === 1 && "hidden w-2/5 sm:table-cell")}>{h}</th>)}</tr></thead>
        <tbody>{modes.map((m) => {
          const [before, after] = [result.today.trips[m], result.after.trips[m]];
          return (
            <tr key={m} className="border-b">
              <th scope="row" className="py-2.5 pr-4 font-semibold whitespace-nowrap">{TRAVEL_NAME[m]}</th>
              <td className="hidden py-2.5 pr-4 sm:table-cell"><svg viewBox="0 0 100 20" preserveAspectRatio="none" className="block h-6 w-full" aria-hidden><rect y="1" width={(100 * before) / max} height="8" fill={COLOR[m]} opacity="0.4" /><rect y="11" width={(100 * after.mean) / max} height="8" fill={COLOR[m]} /></svg></td>
              <td className="py-2.5 pr-4">{before === 0 ? <span className="text-sm text-muted">not counted</span> : share(before)}</td><td className="py-2.5 pr-4 font-bold">{share(after.mean)}</td>
              <td className="py-2.5 whitespace-nowrap">{points(after.mean - before)} <span className="block text-sm text-muted sm:inline">{points(after.low - before)} to {points(after.high - before)}</span></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

const range = (s: Swing) => spread({ mean: 0, low: Math.min(s.low, s.high), high: Math.max(s.low, s.high) });

/** Which unknown moves the answer most. */
export function Tornado({ swings, middle }: { swings: Swing[]; middle: number }) {
  const all = swings.flatMap((s) => [s.low, s.high]).concat(middle);
  const [from, to] = [Math.min(...all), Math.max(...all)];
  const x = (v: number) => 1 + (98 * (v - from)) / (to - from || 1);
  return (
    <div role="region" aria-label="What decides the answer" tabIndex={0} className="relative overflow-x-auto">
      <table className="w-full text-left">
        <thead><tr className="border-y text-sm text-muted">{["If this is not known exactly", "the change lies between, in kg a day", ""].map((h, i) => <th key={h || "range"} scope="col" className={cn("py-2 font-medium", i < 2 && "pr-4", i === 1 && "w-1/2", i === 2 && "hidden sm:table-cell")}>{h || <span className="sr-only">Range</span>}</th>)}</tr></thead>
        <tbody>{swings.map((s) => (
          <tr key={s.key} className="border-b">
            <th scope="row" className="py-2 pr-4 font-normal">{UNKNOWNS.find((u) => u.key === s.key)!.name}<span className="block text-sm text-muted sm:hidden">{range(s)}</span></th>
            <td className="py-2 sm:pr-4"><svg viewBox="0 0 100 10" preserveAspectRatio="none" className="block h-4 w-full" aria-hidden><rect x={x(Math.min(s.low, s.high))} y="1" width={Math.max(0.6, x(Math.max(s.low, s.high)) - x(Math.min(s.low, s.high)))} height="8" fill="#7f8fa5" /><path d={`M${x(middle)} 0V10`} stroke="var(--color-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></td>
            <td className="hidden py-2 whitespace-nowrap sm:table-cell">{range(s)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
