"use client";

import { cn } from "@/lib/utils";

/** Two to four choices side by side, of which one is taken. */
export function Segments<T extends string>({ legend, name, options, value, onChange, hint, className }: { legend: string; name: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void; hint?: string; className?: string }) {
  return (
    <fieldset className={className}>
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-2 grid auto-cols-fr grid-flow-col rounded border border-[#7d8a96] p-0.5">
        {options.map(([v, text]) => (
          <label key={v} className={cn("grid h-9 cursor-pointer place-items-center rounded-[3px] px-1.5 font-semibold whitespace-nowrap has-focus-visible:outline-3 has-focus-visible:outline-rail", v === value ? "bg-ink text-white" : "hover:bg-ground")}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} className="sr-only" />{text}
          </label>
        ))}
      </div>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </fieldset>
  );
}
