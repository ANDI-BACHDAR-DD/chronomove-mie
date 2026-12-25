import { CITY_NAME, metres, percent } from "@/lib/format";
import { METHOD_NAME, PATTERN_NAME, type Summary } from "@/lib/lab/summary";
import { METHODS } from "@/lib/lab/reconstruct";
import { cn } from "@/lib/utils";

/** Mean error of each method, for each way of losing points. The bar in a cell compares within its row. */
export const ErrorTable = ({ rows, caption, byCity = false }: { rows: Summary[]; caption: string; /** The rows differ in their city and not in what was hidden. */ byCity?: boolean }) => (
  <div role="region" aria-label={caption} tabIndex={0} className="sheet">
    <table className="w-full min-w-175 border-collapse text-left">
      <caption className="pb-3 text-left font-bold">{caption}</caption>
      <thead>
        <tr className="border-y text-sm text-muted">
          <th scope="col" className="py-2 pr-4 font-medium">{byCity ? "City" : "Points hidden"}</th>
          {METHODS.map((m) => <th key={m} scope="col" className="w-[17%] py-2 pr-4 font-medium">{METHOD_NAME[m]}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const most = Math.max(...METHODS.map((m) => row.error[m]));
          return (
            <tr key={`${row.city}-${row.pattern}-${row.rate}`} className="border-b">
              <th scope="row" className="py-2.5 pr-4 font-normal whitespace-nowrap">{byCity ? CITY_NAME[row.city] : `${percent(row.rate * 100)}, ${PATTERN_NAME[row.pattern].toLowerCase()}`}</th>
              {METHODS.map((m) => (
                <td key={m} className="py-2.5 pr-4 align-middle">
                  <span className={cn(m === row.best && "font-bold")}>{metres(row.error[m])}{m === row.best && <span className="sr-only"> (closest)</span>}</span>
                  <span className="mt-1 block h-1.5" aria-hidden><span className={cn("block h-full rounded-r-[3px]", m === "ACGI2" ? "bg-ink" : "bg-[#a3b1ca]")} style={{ width: `${Math.max(1, (row.error[m] / most) * 100)}%` }} /></span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
