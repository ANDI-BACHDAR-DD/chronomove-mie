"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CITIES, type City } from "@/lib/dataset/modes";
import { CITY_NAME } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TrackChoice } from "@/lib/workspace";
import { controlStyles } from "./ui/field";

/** City and trajectory, as an address of this page. */
export function TrackPicker({ choices, chosen, path, className }: { choices: TrackChoice[]; chosen: TrackChoice; path: string; className?: string }) {
  const router = useRouter();
  const [leaving, leave] = useTransition();
  const open = (id: string) => leave(() => router.push(`${path}?t=${id}`, { scroll: false }));
  return (
    <div aria-busy={leaving} className={cn("flex flex-wrap gap-3 transition-opacity", leaving && "opacity-60", className)}>
      <div role="group" aria-label="City" className="grid w-full grid-cols-2 rounded border border-[#7d8a96] p-0.5 sm:w-64">
        {CITIES.map((c: City) => <button key={c} type="button" aria-pressed={c === chosen.city} onClick={() => c !== chosen.city && open(choices.find((x) => x.city === c)!.id)} className={cn("h-9 rounded-[3px] font-semibold", c === chosen.city ? "bg-ink text-white" : "hover:bg-ground")}>{CITY_NAME[c]}</button>)}
      </div>
      <label className="min-w-0 flex-1 sm:min-w-72"><span className="sr-only">Trajectory</span>
        <select value={chosen.id} onChange={(e) => open(e.target.value)} className={cn(controlStyles, "h-11")}>
          {([["Simulated days", true], ["Your tracks", false]] as const).map(([name, simulated]) => {
            const group = choices.filter((c) => c.city === chosen.city && c.simulated === simulated);
            return group.length > 0 && <optgroup key={name} label={name}>{group.map((c) => <option key={c.id} value={c.id}>{c.label}, {c.title}</option>)}</optgroup>;
          })}
        </select>
      </label>
    </div>
  );
}
