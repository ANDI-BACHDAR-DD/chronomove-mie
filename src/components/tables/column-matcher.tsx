"use client";

import { controlStyles } from "@/components/ui/field";
import { Segments } from "@/components/ui/segments";
import type { Columns, Kind, Matching, Role } from "@/lib/import/columns";
import { ZONES, type Zone } from "@/lib/import/time";
import type { TableView } from "@/lib/phone/desk";
import { cn, formatCount, plural } from "@/lib/utils";

const NAME: Record<Role, string> = { person: "Person", time: "Day and time", date: "Day", clock: "Time of day", lat: "Latitude", lng: "Longitude", ele: "Height", cell: "Tower" };
const ROLES: Record<Kind, readonly Role[]> = { GPS: ["time", "date", "clock", "lat", "lng", "ele", "person"], PHONE: ["person", "time", "date", "clock", "cell", "lat", "lng"], TOWERS: ["cell", "lat", "lng"] };

/** What each column of a table holds, chosen above the first rows of the table itself. */
export function ColumnMatcher({ kind, view, matching, orderOpen, onChange, onSheet }: { kind: Kind; view: TableView; matching: Matching; orderOpen: boolean; onChange: (matching: Matching) => void; onSheet: (sheet: string) => void }) {
  const roleOf = (c: number) => ROLES[kind].find((r) => matching.columns[r] === c);
  const choose = (c: number, role: Role | "") => {
    const columns: Columns = Object.fromEntries(Object.entries(matching.columns).filter(([r, at]) => at !== c && r !== role));
    if (role) columns[role] = c;
    // A whole moment in one column takes the place of a day and a clock in two, and the other way round.
    if (role === "time") { delete columns.date; delete columns.clock; }
    if (role === "date" || role === "clock") delete columns.time;
    onChange({ ...matching, columns });
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-xl font-bold">What is in each column?</h3>
        <p className="text-sm text-muted">{view.name}, {plural(view.rows, "row")}{view.cut > 0 && `, and ${formatCount(view.cut)} more that were left out`}</p>
      </div>
      <div role="region" aria-label={`First rows of ${view.name}`} tabIndex={0} className="overflow-x-auto rounded-3xl bg-ground p-2">
        <table className="w-full border-separate border-spacing-x-2 border-spacing-y-0 text-left text-sm">
          <thead>
            <tr>{view.columns.map((name, c) => {
              const role = roleOf(c);
              return (
                <th key={c} scope="col" className="min-w-38 pb-2 align-bottom font-normal">
                  <span className="block truncate px-3 py-2 font-semibold">{name}</span>
                  <select aria-label={`Column ${name}`} value={role ?? ""} onChange={(e) => choose(c, e.target.value as Role | "")} className={cn(controlStyles, "h-10 rounded-full px-3 text-sm font-semibold", role ? "border-ink bg-ink text-white" : "border-line text-muted")}>
                    <option value="">Not used</option>
                    {ROLES[kind].map((r) => <option key={r} value={r}>{NAME[r]}</option>)}
                  </select>
                </th>
              );
            })}</tr>
          </thead>
          <tbody>{view.sample.map((row, i) => <tr key={i}>{row.map((v, c) => <td key={c} className={cn("num max-w-56 truncate px-3 py-1.5", !roleOf(c) && "text-muted")}>{v || "–"}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        {view.sheets.length > 1 && <label className="min-w-52"><span className="mb-2 block font-semibold">Sheet</span><select value={view.sheet ?? ""} onChange={(e) => onSheet(e.target.value)} className={cn(controlStyles, "h-11")}>{view.sheets.map((s) => <option key={s}>{s}</option>)}</select></label>}
        {kind !== "TOWERS" && <label className="min-w-64"><span className="mb-2 block font-semibold">Clock of these times</span><select value={matching.zone} onChange={(e) => onChange({ ...matching, zone: e.target.value as Zone })} className={cn(controlStyles, "h-11")}>{ZONES.map(([zone, name]) => <option key={zone} value={zone}>{name}</option>)}</select></label>}
        {orderOpen && <Segments legend="Which comes first in a date?" name={`order-${kind}`} options={[["DMY", "Day"], ["MDY", "Month"]] as const} value={matching.order} onChange={(order) => onChange({ ...matching, order })} className="w-56" />}
      </div>
    </div>
  );
}
