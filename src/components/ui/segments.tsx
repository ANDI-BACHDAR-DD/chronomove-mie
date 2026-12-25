"use client";

import { cn } from "@/lib/utils";

/** Two to four choices side by side, of which one is taken. */
export function Segments<T extends string>({ legend, name, options, value, onChange, hint, className, quiet = false }: { legend: string; name: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void; hint?: string; className?: string; /** The legend is only read out. */ quiet?: boolean }) {
  return (
    <fieldset className={className}>
      <legend className={quiet ? "sr-only" : "mb-2 font-semibold"}>{legend}</legend>
      <div className="seg auto-cols-fr grid-flow-col">
        {options.map(([v, text]) => (
          <label key={v} className={cn("seg-item px-2", v === value && "seg-on")}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} className="sr-only" />{text}
          </label>
        ))}
      </div>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </fieldset>
  );
}
