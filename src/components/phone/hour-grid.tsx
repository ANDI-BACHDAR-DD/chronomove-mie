import type { PersonView } from "@/lib/phone/desk";
import { DAY } from "@/lib/phone/records";
import { HOUR_COLOR } from "./phone-scene";

const NAME = { HOME: "at home", WORK: "at work", ELSEWHERE: "somewhere else" } as const;
const MOST_DAYS = 31;
const [LEFT, CELL, ROW, GAP] = [92, 27, 22, 3];
const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Every hour of a person's days. Full colour: the network saw the phone. Pale: worked out. */
export function HourGrid({ person }: { person: PersonView }) {
  const days = [...new Set(person.hours.map((h) => h.day))].slice(0, MOST_DAYS);
  const cut = person.hours.length > 0 ? new Set(person.hours.map((h) => h.day)).size - days.length : 0;
  const row = new Map(days.map((d, i) => [d, i]));
  const [W, H] = [LEFT + 24 * CELL, 24 + days.length * ROW];
  return (
    <figure>
      <div role="region" aria-label="Hours of the days" tabIndex={0} className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-150" role="img" aria-label={`${person.hours.length} hours on ${days.length} days, ${Math.round(100 * person.seenShare)}% of them seen by the network`}>
          {[0, 6, 12, 18].map((h) => <text key={h} x={LEFT + h * CELL} y="14" fontSize="13" fill="var(--color-muted)">{String(h).padStart(2, "0")}:00</text>)}
          {days.map((d, i) => <text key={d} x="0" y={24 + i * ROW + 15} fontSize="13" fill="var(--color-muted)">{dayName.format(new Date(d * DAY * 1000))}</text>)}
          {person.hours.map((h) => {
            const y = row.get(h.day);
            return y !== undefined && <rect key={`${h.day}-${h.hour}`} x={LEFT + h.hour * CELL} y={24 + y * ROW} width={CELL - GAP} height={ROW - GAP} rx="5" fill={HOUR_COLOR[h.kind]} fillOpacity={h.seen ? 1 : 0.26}><title>{`${dayName.format(new Date(h.day * DAY * 1000))}, ${String(h.hour).padStart(2, "0")}:00: ${NAME[h.kind]}, ${h.seen ? "seen by the network" : "worked out"}`}</title></rect>;
          })}
        </svg>
      </div>
      <figcaption className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {(["HOME", "WORK", "ELSEWHERE"] as const).map((k) => <span key={k} className="flex items-center gap-2"><span className="size-3.5 rounded" style={{ background: HOUR_COLOR[k] }} aria-hidden />{NAME[k][0]!.toUpperCase() + NAME[k].slice(1)}</span>)}
        <span className="flex items-center gap-2"><span className="size-3.5 rounded bg-ink/25" aria-hidden />Pale: worked out, not seen</span>
        {cut > 0 && <span className="text-muted">The first {MOST_DAYS} days. {cut} more are in the CSV file.</span>}
      </figcaption>
    </figure>
  );
}
