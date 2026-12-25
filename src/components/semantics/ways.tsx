"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { tellWay } from "@/app/dashboard/semantics/actions";
import { Corridor } from "@/components/charts/corridor";
import { strokeOf } from "@/components/mode";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { pathOf } from "@/lib/charts/plan";
import type { Mode, PlaceCategory } from "@/lib/dataset/modes";
import { duration, kilometres, metres } from "@/lib/format";
import type { LngLat } from "@/lib/geo/coords";
import type { Landmark, Step } from "@/lib/wayfinding/facts";
import type { Narrative } from "@/lib/wayfinding/narrate";
import type { Detail } from "@/lib/traces/detail";
import { pickTrace, type Trace } from "@/lib/traces/trace";
import { cn, plural } from "@/lib/utils";

export type WayView = { title: string; metres: number; minutes: number; turns: number; landmarks: Landmark[]; steps: (Step & { text: string })[]; runs: { mode: Mode; line: LngLat[] }[] };

export function Ways({ trajectory, ways, trace, streets, ready }: { trajectory: string; ways: WayView[]; trace: Trace; streets: LngLat[][]; ready: boolean }) {
  const [index, setIndex] = useState(() => ways.reduce((best, w, i) => (w.landmarks.length > ways[best]!.landmarks.length ? i : best), 0));
  const [told, setTold] = useState<Record<number, Narrative>>({});
  const [plain, setPlain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const way = ways[index]!;
  const story = plain ? undefined : told[index];
  const replaced = story?.steps.filter((s) => !s.byModel).length ?? 0;
  const ask = () => run(async () => {
    const answer = await tellWay({ trajectory, way: index });
    if ("error" in answer) return setError(answer.error);
    setError(null);
    setPlain(false);
    setTold((all) => ({ ...all, [index]: answer.narrative }));
  });
  const line = way.runs.flatMap((r) => r.line);
  const [detail, setDetail] = useState<Detail | null>(null);
  const places = useMemo(() => way.landmarks.map((l) => ({ name: l.name, category: "LANDMARK" as PlaceCategory, at: l.at, salience: l.salience.total })), [way]);
  const pick = useMemo(() => pickTrace([trace], places), [trace, places]);
  return (
    <div className="space-y-6">
      <div role="group" aria-label="Way" className="flex flex-wrap gap-2">
        {ways.map((w, i) => <button key={i} type="button" aria-pressed={i === index} onClick={() => { setIndex(i); setError(null); setDetail(null); }} className={cn("rounded-3xl px-4.5 py-2 text-left font-semibold transition-colors duration-200", i === index ? "bg-ink text-white" : "bg-paper shadow-panel hover:bg-ground")}>{w.title}</button>)}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
        <div className="panel space-y-5 p-6 sm:p-8">
          <p className="text-muted">{kilometres(way.metres)} in {duration(way.minutes * 60)}, with {plural(way.turns, "turn")} and {plural(way.landmarks.length, "landmark")} worth naming.</p>
          <ol className="space-y-3" aria-live="polite">
            {way.steps.map((step, i) => {
              const own = story?.steps[i];
              return (
                <li key={i} className="grid grid-cols-[1.9rem_1fr] gap-3">
                  <span className={cn("num mt-0.5 grid size-7 place-items-center rounded-full text-sm font-bold", step.kind === "PASS" ? "border-2 border-ink" : "bg-ink text-white")}>{i + 1}</span>
                  <span className="text-lg leading-snug">{own?.text ?? step.text}{own && !own.byModel && <span className="ml-1 text-sm text-muted">(plain sentence)</span>}</span>
                </li>
              );
            })}
          </ol>
          {ready ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                {!told[index] && <Button onClick={ask} disabled={pending}>{pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}{pending ? "Writing" : "Let Gemini tell it"}</Button>}
                {told[index] && <Button variant="outline" onClick={() => setPlain(!plain)}>{plain ? "Show the text by Gemini" : "Show the plain sentences"}</Button>}
              </div>
              <FormMessage>{error}</FormMessage>
              <p className="max-w-[60ch] text-sm text-muted">{story ? `Written by Gemini from the facts of these steps. Every sentence was checked for its place, side, distance, direction and way of travelling${replaced ? `, and ${replaced === 1 ? "one that did not fit was" : `${replaced} that did not fit were`} replaced` : ""}.` : "Gemini gets the names of these places, the sides, distances, minutes and ways of travelling. It gets no coordinates and no time of day."}</p>
            </div>
          ) : <p className="text-sm text-muted">Texts by AI are switched off on this site.</p>}
          {story && story.looks.length > 0 && (
            <div className="border-t pt-4">
              <h3 className="font-bold">What there is to see</h3>
              <p className="text-sm text-muted">From the memory of the model, not from this site&apos;s data, and not checked.</p>
              <dl className="mt-2 space-y-1.5">{story.looks.map((l) => <div key={l.place}><dt className="inline font-semibold">{l.place}: </dt><dd className="inline">{l.text}</dd></div>)}</dl>
            </div>
          )}
        </div>
        <div className="panel space-y-6 p-4 sm:p-6">
          <Corridor streets={streets} focus={[...line, ...way.landmarks.map((l) => l.at)]} places={places} picking={{ pick, detail, onDetail: setDetail, hint: true }} label={`Plan of the way ${way.title}`} width={560} maxHeight={420}>
            {(f) => (
              <>
                {way.runs.map((r, i) => <path key={i} d={pathOf(f, r.line)} {...strokeOf(r.mode, 1.3)} />)}
                {[[line[0]!, "A"], [line.at(-1)!, "B"]].map(([at, name]) => { const [x, y] = f.at(at as LngLat); return <g key={name as string}><circle cx={x} cy={y} r="10" fill="var(--color-ink)" stroke="#fff" strokeWidth="2" /><text x={x} y={y + 4.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">{name as string}</text></g>; })}
              </>
            )}
          </Corridor>
          {way.landmarks.length > 0 ? (
            <div role="region" aria-label="Why these landmarks" tabIndex={0} className="sheet">
              <table className="w-full min-w-104 text-left">
                <caption className="pb-2 text-left font-bold">Why these landmarks</caption>
                <thead><tr className="border-y text-sm text-muted">{["Landmark", "Well known", "At a turn", "Close by", "Together"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {[...way.landmarks].sort((a, b) => b.salience.total - a.salience.total).map((l) => (
                    <tr key={l.key} className="border-b">
                      <th scope="row" className="py-2 pr-3 font-normal">{l.name}</th>
                      <td className="py-2 pr-3">{l.salience.semantic.toFixed(2)}</td><td className="py-2 pr-3">{l.salience.structural ? "yes" : "no"}</td><td className="py-2 pr-3 whitespace-nowrap">{metres(l.metres)}</td><td className="py-2 font-bold">{l.salience.total.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-muted">None of the places on this map lies within 150 m of this way, so there is little to say but the direction.</p>}
        </div>
      </div>
    </div>
  );
}
