import { metres } from "@/lib/format";
import { REAL, REAL_NAME, RIVALS } from "@/lib/lab/real-gps";
import { METHODS } from "@/lib/lab/reconstruct";
import { cn } from "@/lib/utils";

const { recorded } = REAL.sets;
const signed = (value: number) => `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(1)}%`;

/** Error by length of the gap, on recorded tracks. */
export const RealGpsTable = () => (
  <div role="region" aria-label="Error on real GPS tracks" tabIndex={0} className="relative overflow-x-auto">
    <table className="w-full min-w-175 border-collapse text-left">
      <caption className="pb-3 text-left"><b>Mean error by the length of the gap</b> <span className="text-muted">{recorded.gaps.toLocaleString("en-US")} gaps of {REAL.people} people</span></caption>
      <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">Gap</th>{METHODS.map((m) => <th key={m} scope="col" className="w-[17%] py-2 pr-4 font-medium">{REAL_NAME[m]}</th>)}</tr></thead>
      <tbody>
        {REAL.classes.map((name, c) => {
          const errors = METHODS.map((m) => recorded.byClass[m][c]!);
          return (
            <tr key={name} className="border-b">
              <th scope="row" className="py-2.5 pr-4 font-normal whitespace-nowrap">{name[0]!.toUpperCase() + name.slice(1)}<span className="block text-sm text-muted">{recorded.gapsByClass[c]!.toLocaleString("en-US")} gaps</span></th>
              {METHODS.map((m, i) => (
                <td key={m} className="py-2.5 pr-4 align-middle">
                  <span className={cn(errors[i] === Math.min(...errors) && "font-bold")}>{metres(errors[i]!)}{errors[i] === Math.min(...errors) && <span className="sr-only"> (closest)</span>}</span>
                  <span className="mt-1 block h-1.5" aria-hidden><span className={cn("block h-full rounded-r-[3px]", m === "ACGI2" ? "bg-ink" : "bg-[#9aa8b9]")} style={{ width: `${(errors[i]! / Math.max(...errors)) * 100}%` }} /></span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

/** ACGI-2 against each rival, one value per person, with the interval drawn. */
export const RealGpsTests = () => {
  const [left, right] = [-60, 5];
  const x = (percent: number) => ((percent - left) / (right - left)) * 100;
  return (
    <div role="region" aria-label="ACGI-2 against each method on real GPS tracks" tabIndex={0} className="relative overflow-x-auto">
      <table className="w-full min-w-160 text-left">
        <caption className="pb-3 text-left"><b>Error of ACGI-2 compared with</b> <span className="text-muted">mean over {REAL.people} people, with a 95% interval</span></caption>
        <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">Method</th><th scope="col" className="py-2 pr-4 font-medium">Difference</th><th scope="col" className="w-[32%] py-2 pr-4 font-medium">From −60% to equal</th><th scope="col" className="py-2 font-medium">Closer for</th></tr></thead>
        <tbody>
          {RIVALS.map((r) => {
            const t = recorded.tests[r];
            return (
              <tr key={r} className="border-b">
                <th scope="row" className="py-2.5 pr-4 font-normal">{REAL_NAME[r]}</th>
                <td className="py-2.5 pr-4 whitespace-nowrap"><b>{signed(t.percent)}</b> <span className="text-sm text-muted">{signed(t.low)} to {signed(t.high)}</span></td>
                <td className="py-2.5 pr-4">
                  <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="block h-4 w-full" aria-hidden>
                    <path d={`M${x(0)} 0V10`} stroke="#9aa8b9" strokeWidth="1.500" vectorEffect="non-scaling-stroke" />
                    <path d={`M${x(t.low)} 5H${x(t.high)}`} stroke="var(--color-ink)" strokeWidth="6" vectorEffect="non-scaling-stroke" />
                  </svg>
                </td>
                <td className="py-2.5 whitespace-nowrap">{t.closer} of {t.closer + t.further} people</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
