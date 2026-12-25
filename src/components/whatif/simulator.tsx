"use client";

import { Check, Download, Link2 } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Segments } from "@/components/ui/segments";
import { CITIES, type City } from "@/lib/dataset/modes";
import { CITY_NAME } from "@/lib/format";
import { cn, formatCount } from "@/lib/utils";
import { DRAWS, MIDDLE, outcome, simulate, swings, UNKNOWNS, type Horizon, type Measure, type Setup } from "@/lib/whatif/model";
import { amount, change, MEASURE_NAME, readings, spread, toCsv } from "@/lib/whatif/report";
import { LIMITS, START, writeSetup, type Amount as AmountKey } from "@/lib/whatif/setup";
import { FACTS, SOURCES, type Range } from "@/lib/whatif/sources";
import { ModeShift, Tornado, Waterfall } from "./charts";

const EVIDENCE = { strong: "Many studies, or a natural experiment", fair: "A few cases, or one survey", weak: "A guess" } as const;
const written = (unit: (typeof UNKNOWNS)[number]["unit"], [low, high]: Range) => {
  const one = (v: number) => (unit === "percent" ? `${Math.round(100 * v)}%` : unit === "grams" ? `${v < 10 ? v.toFixed(1) : v.toFixed(0)} g/km` : unit === "elasticity" ? v.toFixed(2).replace("-", "−") : String(v));
  return low === high ? one(low) : `${one(low)} to ${one(high)}`;
};
const NONE: Record<Measure, boolean> = { ZONE: false, TRANSIT: false, BIKE: false };

export function Simulator({ start, maps }: { start: Setup; maps: Record<City, ReactNode> }) {
  const [setup, setSetup] = useState(start);
  const steady = useDeferredValue(setup);
  const result = useMemo(() => simulate(steady), [steady]);
  const ranked = useMemo(() => swings(steady), [steady]);
  const middle = outcome(steady, steady.on, MIDDLE).kg - outcome(steady, NONE, MIDDLE).kg;
  const facts = FACTS[setup.city];
  const [copied, setCopied] = useState(false);
  const set = (part: Partial<Setup>) => { setCopied(false); setSetup({ ...setup, ...part }); };
  const toggle = (m: Measure) => set({ on: { ...setup.on, [m]: !setup.on[m] } });
  // The address always holds the scenario, so that it can be shared or opened again.
  useEffect(() => window.history.replaceState(null, "", `?${writeSetup(setup)}`), [setup]);

  const save = () => {
    const url = URL.createObjectURL(new Blob([toCsv(setup, result)], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `chronomove-what-if-${setup.city.toLowerCase()}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-16">
      <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="space-y-8">
          <Segments legend="City" name="city" options={CITIES.map((c) => [c, CITY_NAME[c]] as const)} value={setup.city} onChange={(city: City) => set({ city, km: START[city].km })} />
          <fieldset className="space-y-4">
            <legend className="font-semibold">Measures</legend>
            <Toggle on={setup.on.ZONE} onChange={() => toggle("ZONE")} name={MEASURE_NAME.ZONE} hint={`Cars${setup.city === "JOG" ? " and motorcycles" : ""} stay out of ${facts.corridor.zone === "eth" ? "the ETH quarter" : "the UGM campus"}.`} />
            <Toggle on={setup.on.TRANSIT} onChange={() => toggle("TRANSIT")} name={MEASURE_NAME.TRANSIT} hint="In the rush hours.">
              <Amount name="fare" label="Fare" value={setup.fare} show={`${setup.fare}% off`} onChange={(fare) => set({ fare })} />
              <Amount name="service" label="Departures" value={setup.service} show={`${setup.service}% more`} onChange={(service) => set({ service })} />
              <Segments legend="Riders have had time to adjust" name="horizon" options={[["FIRST_YEAR", "One year"], ["LONG_RUN", "Many years"]] as const} value={setup.horizon} onChange={(horizon: Horizon) => set({ horizon })} />
            </Toggle>
            <Toggle on={setup.on.BIKE} onChange={() => toggle("BIKE")} name={MEASURE_NAME.BIKE} hint={`${facts.corridor.name}, wide enough for e-bikes.`} />
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="font-semibold">The corridor</legend>
            <NumberField name="trips" label="Trips a day" value={setup.trips} onChange={(trips) => set({ trips })} />
            <NumberField name="km" label="Length of a trip in km" value={setup.km} onChange={(km) => set({ km })} />
            <NumberField name="days" label="Days a year" value={setup.days} onChange={(days) => set({ days })} />
            <p className="text-sm text-muted">These three are yours to choose. The length starts as that of the corridor on the map.</p>
          </fieldset>
        </div>

        <div className={cn("min-w-0 space-y-8 transition-opacity", steady !== setup && "opacity-60")}>
          <div role="status" aria-live="polite">
            <p className="text-lg">Change in CO2</p>
            <p className="num text-5xl font-bold tracking-tight sm:text-6xl">{change(result.change.mean)} kg <span className="text-2xl font-semibold tracking-normal sm:text-3xl">a day</span></p>
            <p className="num mt-2 text-lg">{change(result.percent.mean)}%, or {change(result.tonnes.mean)} tonnes a year. Nine of ten draws lie between {change(result.change.low)} and {change(result.change.high)} kg a day.</p>
          </div>
          <Waterfall setup={steady} result={result} />
          <ul className="max-w-[74ch] list-disc space-y-1.5 pl-5">{readings(steady, result).map((text) => <li key={text}>{text}</li>)}</ul>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => void navigator.clipboard.writeText(window.location.href).then(() => setCopied(true), () => setCopied(false))}>{copied ? <Check aria-hidden /> : <Link2 aria-hidden />}{copied ? "Link copied" : "Copy link"}</Button>
            <Button variant="outline" onClick={save}><Download aria-hidden />Download CSV</Button>
          </div>
        </div>
      </div>

      <section aria-labelledby="shift">
        <h2 id="shift" className="text-2xl font-bold tracking-tight">Who changes to what</h2>
        <p className="mt-3 mb-6 max-w-[74ch]">In percent of today&rsquo;s trips. {result.after.lost.mean > 0.0005 && <>{amount(steady.trips * result.after.lost.mean)} trips a day are no longer made here. </>}{result.after.gained.mean > 0.0005 && <>{amount(steady.trips * result.after.gained.mean)} trips a day are new.</>}</p>
        <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ModeShift result={result} />
          <figure>{maps[setup.city]}<figcaption className="mt-2 text-sm text-muted">The cycle lane, {facts.corridor.name}, and the campus of the zone.</figcaption></figure>
        </div>
      </section>

      {ranked.length > 0 && (
        <section aria-labelledby="unknown">
          <h2 id="unknown" className="text-2xl font-bold tracking-tight">What decides the answer</h2>
          <p className="mt-3 mb-6 max-w-[74ch]">Each bar moves one unknown from its lowest to its highest value and leaves the others in the middle. The longest bar is where better data would help most.</p>
          <Tornado swings={ranked} middle={middle} />
        </section>
      )}

      <section aria-labelledby="basis">
        <h2 id="basis" className="text-2xl font-bold tracking-tight">Where the numbers come from</h2>
        <p className="mt-3 mb-6 max-w-[74ch]">Nothing here was measured by this site. The simulator takes effects that others published and applies them to the city. {formatCount(DRAWS)} times it draws one value for each unknown, evenly between low and high.</p>
        <div role="region" aria-label="Assumptions and sources" tabIndex={0} className="relative overflow-x-auto">
          <table className="w-full min-w-190 text-left">
            <thead><tr className="border-y text-sm text-muted">{["Unknown", "Between", "Rests on", "What it is"].map((h) => <th key={h} scope="col" className="py-2 pr-6 font-medium">{h}</th>)}</tr></thead>
            <tbody>{UNKNOWNS.map((u) => (
              <tr key={u.key} className="border-b align-top">
                <th scope="row" className="py-3 pr-6 font-semibold">{u.name}</th>
                <td className="py-3 pr-6 whitespace-nowrap">{written(u.unit, u.range(setup))}</td>
                <td className="py-3 pr-6">{EVIDENCE[u.evidence]}{u.sources.length > 0 && <span className="block text-sm">{u.sources.map((k, i) => <span key={k}>{i > 0 && "; "}<a href={SOURCES[k].url} target="_blank" rel="noopener noreferrer" title={SOURCES[k].title} className="underline underline-offset-4">{SOURCES[k].short}</a></span>)}</span>}</td>
                <td className="max-w-[44ch] py-3">{u.note}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <Basis city={setup.city} />
      </section>
    </div>
  );
}

function Basis({ city }: { city: City }) {
  const link = (k: keyof typeof SOURCES) => <a href={SOURCES[k].url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{SOURCES[k].short}</a>;
  const { grams, scope } = FACTS[city];
  return (
    <div className="mt-8 grid gap-x-14 gap-y-6 lg:grid-cols-2">
      <div className="space-y-3">
        <h3 className="text-lg font-bold">Today, in {CITY_NAME[city]}</h3>
        {city === "ZRH"
          ? <p>Trips that start or end in the city in 2021: 71.5% on foot, by bicycle and by public transport, so 28.5% by car ({link("zurich2023")}). Public transport has 33% ({link("zurichReport")}) and the bicycle 9% ({link("zurich2025")}), which leaves 29.5% on foot. The city itself warns that 2021 was a year of the pandemic, with fewer people on trams.</p>
          : <p>Persons counted at four crossings on weekdays in March 2020 ({link("risdiyanto")}). Motorcycles for hire are counted with the private ones, lorries and coaches are left out. Nobody counted pedestrians, so they are missing here as well.</p>}
        <p>One person makes {grams.CAR.toFixed(0)} g of CO2 over a kilometre by car{city === "JOG" && <> and {grams.MOTO.toFixed(0)} g by motorcycle</>}, and {grams.PT[0].toFixed(0)} to {grams.PT[1].toFixed(0)} g by public transport. Counted is the {scope} ({city === "ZRH" ? link("zhaw2023") : link("wri")}). {city === "JOG" && "A bus with five people on board makes more for each of them than a motorcycle. "}The two cities count differently, so their tonnes must not be compared.</p>
      </div>
      <div className="space-y-3">
        <h3 className="text-lg font-bold">What it cannot tell</h3>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>This is a calculation with borrowed effects and no forecast. {city === "JOG" ? "Nearly all of them were measured in Europe, where few people ride motorcycles." : "Most of them were measured in cities where fewer people ride public transport than here."}</li>
          <li>Free road space draws new traffic, and the simulator does not know about that.</li>
          <li>Trams and buses count as full at 70% of their places on average. Today it is {city === "ZRH" ? "29%" : "30%"} ({city === "ZRH" ? link("mobitool") : link("munawar")}).</li>
          <li>Building a cycle lane makes CO2 once. That is left out.</li>
          <li>It does not see who pays, who gains, and who cannot change.</li>
        </ul>
      </div>
    </div>
  );
}

function Toggle({ on, onChange, name, hint, children }: { on: boolean; onChange: () => void; name: string; hint: string; children?: ReactNode }) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={on} onChange={onChange} className="mt-1 size-5 shrink-0 accent-ink" /><span>{name}<span className="block text-sm text-muted">{hint}</span></span></label>
      {on && children && <div className="mt-3 ml-8 space-y-4">{children}</div>}
    </div>
  );
}

function Amount({ name, label, value, show, onChange }: { name: AmountKey; label: string; value: number; show: string; onChange: (value: number) => void }) {
  const [min, max, step] = LIMITS[name];
  return (
    <div>
      <label htmlFor={name} className="flex items-baseline justify-between">{label} <output htmlFor={name} className="num font-bold">{show}</output></label>
      <input id={name} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} className="slider slider-plain w-full" />
    </div>
  );
}

/** Takes what is typed when it fits, and shows the last value that did when the field is left. */
function NumberField({ name, label, value, onChange }: { name: AmountKey; label: string; value: number; onChange: (value: number) => void }) {
  const [min, max, step] = LIMITS[name];
  const [text, setText] = useState<string | null>(null);
  const typed = text === null ? value : Number(text);
  const fits = text === null || (text.trim() !== "" && typed >= min && typed <= max);
  return (
    <div>
      <label className="flex items-center justify-between gap-4">{label}
        <input type="number" inputMode="decimal" min={min} max={max} step={name === "km" ? step : 1} value={text ?? value} aria-invalid={!fits} aria-describedby={fits ? undefined : `${name}-limits`} onBlur={() => setText(null)}
          onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value.trim() !== "" && n >= min && n <= max) onChange(name === "km" ? Math.round(n * 10) / 10 : Math.round(n)); }}
          className="num h-10 w-32 rounded border border-[#7d8a96] bg-paper px-3 text-right aria-invalid:border-danger" />
      </label>
      {!fits && <p id={`${name}-limits`} className="mt-1 text-right text-sm text-danger">Between {formatCount(min)} and {formatCount(max)}.</p>}
    </div>
  );
}
