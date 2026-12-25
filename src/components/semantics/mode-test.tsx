import type { Mode } from "@/lib/dataset/modes";
import { MODE_NAME } from "@/lib/dataset/modes";
import { checkSamples, MODE_TEST, type HeldOut } from "@/lib/semantics/check";
import { FOUND_MODES, FOUND_NAME, rightFor } from "@/lib/semantics/infer";
import { MOVES } from "@/lib/semantics/modes";
import { cn } from "@/lib/utils";

const MOVE_NAME = { WALK: "On foot", BIKE: "Bicycle", MOTOR: "In a vehicle" } as const;
const METHOD: Record<keyof typeof MODE_TEST.methods, string> = { MODEL: "This model", NO_MEMORY: "Without memory of the moments before", THRESHOLDS: `Two limits on the speed (${MODE_TEST.thresholds.join(" and ")} m/s)` };
const pct = (share: number) => `${(100 * share).toFixed(1)}%`;
const range = (ci: number[]) => `${(100 * ci[0]!).toFixed(0)} to ${(100 * ci[1]!).toFixed(0)}`;

/** How far to trust the answers: first on people who wrote down how they travelled, then on the simulated days. */
export function ModeTest() {
  const check = checkSamples((mode) => rightFor(mode as Mode));
  const { MODEL } = MODE_TEST.methods;
  const hours = MODEL.hours.map((row) => ({ row, all: row.reduce((a, b) => a + b, 0) }));
  const [bike, motor] = [hours[1]!, hours[2]!];
  return (
    <section aria-labelledby="trust" className="space-y-10">
      <div>
        <h2 id="trust" className="text-2xl font-bold tracking-tight">How often is it right?</h2>
        <p className="mt-3 max-w-[74ch]">In Geolife, {MODE_TEST.designPeople + MODE_TEST.people} people wrote down how they travelled. The model learned from {MODE_TEST.designPeople} of them and was then tried once on the other {MODE_TEST.people}. The table shows which share of the time in each way of travelling it named correctly, as a mean over people, with 95% intervals.</p>
      </div>
      <div role="region" aria-label="Test on labelled tracks" tabIndex={0} className="relative overflow-x-auto">
        <table className="w-full min-w-190 text-left">
          <thead><tr className="border-y text-sm text-muted"><th scope="col" className="py-2 pr-4 font-medium">Method</th>{MOVES.map((m) => <th key={m} scope="col" className="py-2 pr-4 font-medium">{MOVE_NAME[m]}, {MODEL.recall[m].people} people</th>)}<th scope="col" className="py-2 font-medium">Mean of the three</th></tr></thead>
          <tbody>
            {(Object.entries(MODE_TEST.methods) as [keyof typeof METHOD, HeldOut][]).map(([key, m]) => (
              <tr key={key} className="border-b">
                <th scope="row" className={cn("py-2.5 pr-4 font-normal", key === "MODEL" && "font-bold")}>{METHOD[key]}</th>
                {MOVES.map((v) => <td key={v} className="py-2.5 pr-4 whitespace-nowrap">{pct(m.recall[v].mean)} <span className="text-sm text-muted">{range(m.recall[v].ci)}</span></td>)}
                <td className={cn("py-2.5 whitespace-nowrap", key === "MODEL" && "font-bold")}>{pct(m.mean)} <span className="text-sm font-normal text-muted">{range(m.ci)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-xl font-bold tracking-tight">What it gets wrong</h3>
          <p>Bicycles are the hardest: {pct(bike.row[0]! / bike.all)} of all cycling time was taken for walking and {pct(bike.row[2]! / bike.all)} for driving. A vehicle in a jam can look like a pedestrian: {pct(motor.row[0]! / motor.all)} of vehicle time was called walking.</p>
          <p>A vehicle on a known rail line for at least 80% of the way is called rail or tram, and any other a car or motorcycle. This last step could only be tried on the simulated days, because Geolife comes without a map of rails.</p>
        </div>
        <div className="space-y-3">
          <h3 className="text-xl font-bold tracking-tight">On the ten simulated days</h3>
          <p>{check.stays.right} of {check.stays.all} stays were given to the right place, and {check.rightPct.toFixed(1)}% of the travelling time to the right mode. That is easier than reality: nobody dawdles, and no tunnel swallows the signal.</p>
          <div role="region" aria-label="Simulated and found modes" tabIndex={0} className="relative overflow-x-auto">
            <table className="w-full min-w-110 text-left text-sm">
              <caption className="sr-only">Minutes of travelling by simulated mode and answer</caption>
              <thead><tr className="border-y text-muted"><th scope="col" className="py-1.5 pr-3 font-medium">Simulated, minutes</th>{FOUND_MODES.map((m) => <th key={m} scope="col" className="py-1.5 pr-3 font-medium">{FOUND_NAME[m]}</th>)}</tr></thead>
              <tbody>{Object.entries(check.seconds).map(([mode, row]) => <tr key={mode} className="border-b"><th scope="row" className="py-1.5 pr-3 font-normal">{MODE_NAME[mode as Mode]}</th>{FOUND_MODES.map((m) => { const [own, minutes] = [rightFor(mode as Mode) === m, Math.round(row[m] / 60)]; return <td key={m} className={cn("py-1.5 pr-3", own ? "font-bold" : minutes ? "text-danger" : "text-muted")}>{minutes}</td>; })}</tr>)}</tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
