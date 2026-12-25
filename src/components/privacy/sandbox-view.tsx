"use client";

import { LoaderCircle, Shuffle } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState, useTransition } from "react";
import { deleteSetting, saveSetting } from "@/app/dashboard/privacy/actions";
import { Corridor } from "@/components/charts/corridor";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Segments } from "@/components/ui/segments";
import { pathOf } from "@/lib/charts/plan";
import type { PrivacyCurve } from "@/lib/dataset/build";
import type { City } from "@/lib/dataset/modes";
import { CITY_NAME, metres, percent } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { haversine, type LngLat } from "@/lib/geo/coords";
import { meanRadius, radius } from "@/lib/privacy/laplace";
import { pickPrivacy } from "@/lib/privacy/pick";
import { CELL_M, DRAWS, EPSILON, freshReports, HIT_M, LEVEL, middleOf, noiseFor, prepare, PRIVACY_START, REPORTING, reportsOf, singleRisk, type Outcome, type PrivacySetup, type Reporting } from "@/lib/privacy/sandbox";
import type { KnownPlace } from "@/lib/semantics/places";
import type { Detail, Pick } from "@/lib/traces/detail";
import { cn, formatCount } from "@/lib/utils";
import { canDraw } from "../map/can-draw";
import { useLatest } from "../use-latest";
import { curveName, Pareto } from "./pareto";
import { roomAround } from "./privacy-lines";
import type { Scene } from "./privacy-map";
import type { PrivacyQuestion } from "./privacy.worker";
import { SENT } from "./style";

const PrivacyMap = dynamic(() => import("./privacy-map"), { ssr: false, loading: () => <p role="status" className="grid h-full place-items-center text-muted">Loading the map.</p> });
const create = () => new Worker(new URL("./privacy.worker.ts", import.meta.url), { type: "module" });

export type SavedSetting = { id: string; epsilon: number; adaptive: boolean; reporting: Reporting; risk: number; utility: number; ago: string };
type Props = { city: City; label: string; simulated: boolean; points: [t: number, lng: number, lat: number, moving: 0 | 1][]; places: KnownPlace[]; streets: LngLat[][]; curves: PrivacyCurve[]; saved: SavedSetting[] };

/** The slider is logarithmic: from 0.001 to 0.002 matters as much as from 0.025 to 0.05. */
const STEPS = 60;
const epsilonAt = (step: number) => Number((EPSILON.min * (EPSILON.max / EPSILON.min) ** (step / STEPS)).toPrecision(3));
const stepOf = (epsilon: number) => Math.round((STEPS * Math.log(epsilon / EPSILON.min)) / Math.log(EPSILON.max / EPSILON.min));
const REPORTING_NAME: Record<Reporting, string> = { EACH_POINT: "Fresh noise each time", ONE_PER_PLACE: "One answer per place" };
const REPORTING_HINT: Record<Reporting, string> = { EACH_POINT: "Every point is moved by new noise, also while someone sits still.", ONE_PER_PLACE: "Whoever stays somewhere, or comes back to it, sends the same moved position again." };

export function SandboxView({ city, label, simulated, points, places, streets, curves, saved }: Props) {
  const [setup, setSetup] = useState<PrivacySetup>(() => ({ ...PRIVACY_START, epsilon: epsilonAt(stepOf(PRIVACY_START.epsilon)) }));
  const [draw, setDraw] = useState(0);
  const [drawable] = useState(canDraw);
  const [person] = useState(() => prepare({ label, points: points.map(([t, lng, lat, moving]) => ({ t, at: [lng, lat], moving: moving === 1 })) }, places));
  const [truth] = useState(() => person.person.points.map((p) => p.at));
  const question = useMemo((): PrivacyQuestion => ({ city, setup }), [city, setup]);
  const { shown, busy, failed } = useLatest<PrivacyQuestion, Outcome>(create, question);
  const outcome = shown?.answer ?? null;

  const noise = useMemo(() => noiseFor(person, `${city}:${label}:${draw}`), [person, city, label, draw]);
  const scene: Scene = useMemo(() => {
    const sent = reportsOf(person, noise, setup);
    const level = (i: number) => setup.epsilon * (setup.adaptive ? LEVEL[person.surroundings[i]!] : 1);
    const seen = new Set<number>();
    const circles = person.stays.flatMap((s) => {
      const k = person.place[s.from]!;
      if (seen.has(k)) return [];
      seen.add(k);
      return [{ at: middleOf(truth.slice(s.from, s.to + 1)), metres: radius(0.95, level(s.from)) }];
    });
    return { truth, sent, circles, home: person.home, guess: person.home && middleOf(person.habit.map((i) => sent[i]!)) };
  }, [person, noise, setup, truth]);
  // A card belongs to one draw of noise. When the slider moves it, the card is gone.
  const [picked, setPicked] = useState<{ of: Scene; detail: Detail } | null>(null);
  const detail = picked?.of === scene ? picked.detail : null;
  const onDetail = (d: Detail | null) => setPicked(d && { of: scene, detail: d });
  const pick = useMemo(() => pickPrivacy({ ...scene, times: person.person.points.map((p) => p.t), city, label, simulated, epsilon: (i) => setup.epsilon * (setup.adaptive ? LEVEL[person.surroundings[i]!] : 1), color: SENT }), [scene, person, city, label, simulated, setup]);
  const off = scene.home && scene.guess ? haversine(scene.home, scene.guess) : null;
  const fresh = freshReports(person, setup.reporting);
  // With adaptive noise, a home lies where there is more of it.
  const single = singleRisk(setup.epsilon * (setup.adaptive ? LEVEL.RESIDENTIAL : 1));

  return (
    <div className="space-y-12">
      <div className="grid items-start gap-5 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="panel space-y-7 p-6">
          <div>
            <label htmlFor="epsilon" className="flex items-baseline justify-between font-semibold">Privacy budget ε <output htmlFor="epsilon" className="num text-2xl font-bold">{setup.epsilon}<span className="ml-1 text-sm font-normal text-muted">per m</span></output></label>
            <input id="epsilon" type="range" min={0} max={STEPS} value={stepOf(setup.epsilon)} aria-valuetext={`${setup.epsilon} per metre`} onChange={(e) => setSetup({ ...setup, epsilon: epsilonAt(Number(e.target.value)) })} className="slider slider-plain mt-1 w-full" />
            <p className="flex justify-between text-sm text-muted" aria-hidden><span>much noise</span><span>little noise</span></p>
            <p className="mt-2 text-sm">{setup.adaptive ? "In ordinary surroundings, a" : "A"} position moves by {metres(meanRadius(setup.epsilon))} on average, and by less than {metres(radius(0.95, setup.epsilon))} in 95 of 100 cases.</p>
          </div>
          <Segments legend="Amount of noise" name="adaptive" options={[["uniform", "Uniform"], ["adaptive", "Adaptive"]]} value={setup.adaptive ? "adaptive" : "uniform"} onChange={(v) => setSetup({ ...setup, adaptive: v === "adaptive" })} hint={setup.adaptive ? "Twice the noise in residential quarters, half of it at stations and campuses." : "The same everywhere."} />
          <Segments legend="What is sent" name="reporting" options={REPORTING.map((r) => [r, r === "EACH_POINT" ? "Each point" : "Once per place"] as const)} value={setup.reporting} onChange={(v) => setSetup({ ...setup, reporting: v })} hint={REPORTING_HINT[setup.reporting]} />
          <Button variant="outline" onClick={() => setDraw((draw + 1) % DRAWS)}><Shuffle aria-hidden />Draw other noise</Button>
        </div>
        <div className="panel min-w-0 p-3 pb-6 sm:p-4 sm:pb-6">
          <div className="relative isolate h-[28rem] rounded-3xl bg-ground has-[[role=dialog]]:z-20 lg:h-[38rem]">
            {drawable ? <PrivacyMap scene={scene} pick={pick} detail={detail} onDetail={onDetail} /> : <Drawing scene={scene} streets={streets} pick={pick} detail={detail} onDetail={onDetail} />}
          </div>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 px-3 text-sm">
            <Key d={<path d="M1 6H33" stroke="var(--color-ink)" strokeWidth="3" />}>True way of {label}</Key>
            <Key d={<><circle cx="8" cy="6" r="3" fill={SENT} /><circle cx="18" cy="4" r="3" fill={SENT} /><circle cx="27" cy="8" r="3" fill={SENT} /></>}>What is sent</Key>
            <Key d={<path d="M1 6H33" stroke={SENT} strokeWidth="1.6" strokeDasharray="5 3" />}>95% of the reports from a stay</Key>
            {scene.home && <Key d={<circle cx="17" cy="6" r="4" fill="#fff" stroke="var(--color-ink)" strokeWidth="3" />}>Home</Key>}
            {scene.guess && <Key d={<><circle cx="17" cy="6" r="5" fill="#fff" stroke="var(--color-danger)" strokeWidth="2" /><circle cx="17" cy="6" r="2" fill="var(--color-danger)" /></>}>Where an attacker looks for it</Key>}
          </ul>
          <p className="mt-3 px-3">{off === null ? (simulated ? "This day does not begin and end at a home, so there is none to find. Choose ZRH-01, ZRH-02, ZRH-04, JOG-01 or JOG-03 to see the attack." : "Nothing is known about a home in this track, so no attack is shown.") : <>With this noise, the attacker is <b className="num">{metres(off)}</b> away from the home{off <= HIT_M ? <b className="text-danger">, on the right block</b> : ", on the wrong block"}.</>}</p>
        </div>
      </div>

      <section aria-labelledby="tradeoff" className="panel space-y-8 p-6 sm:p-8">
        <div>
          <h2 id="tradeoff" className="text-3xl font-bold">What it protects, and what it costs</h2>
          <p className="mt-3 max-w-[74ch]">The attacker takes the reports of the first and last ten minutes of a day and looks in the middle of them. A home counts as found when that is within {HIT_M} m. Tried with {DRAWS} draws of noise on the five simulated days of {CITY_NAME[city]}, of which {city === "ZRH" ? "three" : "two"} begin and end at a home.</p>
        </div>
        <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Pareto curves={curves} setup={setup} now={outcome} />
          <div aria-busy={busy} className={cn("space-y-6 transition-opacity", busy && "opacity-60")}>
            {failed && <FormMessage>The calculation stopped. Reload the page to start it again.</FormMessage>}
            {outcome ? (
              <dl className="divide-y border-y">
                {([["Homes found", outcome.riskPct, `half of the guesses are within ${metres(outcome.guessM)}`], ["Trips between the right places", outcome.tripsPct, "both ends still belong to the same known place"], [`Travelling points in the right ${CELL_M} m square`, outcome.cellsPct, "enough for a map of traffic"], ["Usefulness kept", outcome.utilityPct, "the mean of the two lines above"]] as const).map(([name, value, hint]) => (
                  <div key={name} className="flex items-baseline justify-between gap-4 py-2.5"><dt>{name}<span className="block text-sm text-muted">{hint}</span></dt><dd className="num text-xl font-bold">{percent(value)}</dd></div>
                ))}
              </dl>
            ) : <p role="status" className="text-muted">Drawing noise {DRAWS} times.</p>}
            <SaveSetting city={city} setup={setup} busy={busy} saved={saved} onOpen={setSetup} />
          </div>
        </div>
        <details className="rounded-3xl bg-ground">
          <summary className="px-6 py-3.5 font-semibold">Show the numbers behind the curves</summary>
          <div role="region" aria-label="Numbers behind the curves" tabIndex={0} className="overflow-x-auto border-t p-4">
            <table className="w-full min-w-190 text-left text-sm">
              <thead><tr className="border-b text-muted"><th scope="col" className="py-1.5 pr-4 font-medium">ε per metre</th>{curves.map((c) => <th key={curveName(c)} scope="col" className="py-1.5 pr-4 font-medium">{curveName(c)}</th>)}</tr></thead>
              <tbody>{curves[0]!.points.map((p, i) => <tr key={p.epsilon} className="border-b"><th scope="row" className="py-1.5 pr-4 font-normal">{p.epsilon}</th>{curves.map((c) => <td key={curveName(c)} className="py-1.5 pr-4">{percent(c.points[i]!.riskPct)} found, {percent(c.points[i]!.utilityPct)} kept</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>

      <section aria-labelledby="promise" className="max-w-[76ch] space-y-4">
        <h2 id="promise" className="text-3xl font-bold">What is promised</h2>
        {setup.adaptive
          ? <p>With adaptive noise, <b>the mathematical promise is gone</b>. The amount of noise depends on where someone really is, so a report far from everything gives away that they were in a quiet quarter. In the chart it does better, but against this one attack only. Elastic metrics (Chatzikokolakis and others, 2015) repair this by building the surroundings into the promise itself.</p>
          : <p>For any two places 100 m apart, a single report is at most <b className="num">{Math.exp(setup.epsilon * 100).toFixed(setup.epsilon * 100 < 2 ? 2 : 1)} times</b> as likely from one as from the other, whatever the attacker already knows. That is ε-geo-indistinguishability (Andrés and others, 2013).</p>}
        <p>{setup.adaptive ? "Even without that, the promise would be for one report." : "The promise is for one report."} This day sends <b className="num">{formatCount(fresh)}</b> with fresh noise, and each spends the budget once more. A single report would find the home with a chance of {percent(single)}. {!outcome || busy ? null : setup.reporting === "EACH_POINT" ? <>The middle of all reports from a home finds it in {percent(outcome.riskPct)} of the cases, because noise that is new every time cancels out.</> : <>Sending one answer per place brings the attacker back to about that: {percent(outcome.riskPct)}.</>}</p>
      </section>
    </div>
  );
}

const Key = ({ d, children }: { d: React.ReactNode; children: React.ReactNode }) => <li className="flex items-center gap-2"><svg viewBox="0 0 34 12" className="h-3 w-8.5" aria-hidden>{d}</svg>{children}</li>;

/** Without WebGL there is no map, but the noise can still be drawn. */
function Drawing({ scene, streets, ...picking }: { scene: Scene; streets: LngLat[][]; pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void }) {
  const [w, s, e, n] = roomAround(scene.truth);
  return (
    <div className="fit-box">
      <Corridor streets={streets} focus={[[w, s], [e, n]]} label="Plan of the true way and of what is sent instead" width={760} maxHeight={540} picking={{ ...picking, hint: true }}>
        {(f) => (
          <>
            {scene.circles.map((c, i) => { const [cx, cy] = f.at(c.at); return <circle key={i} cx={cx} cy={cy} r={c.metres / f.metresPerPixel} fill={SENT} fillOpacity="0.06" stroke={SENT} strokeWidth="1.4" strokeDasharray="5 3" />; })}
            <path d={pathOf(f, scene.truth)} fill="none" stroke="var(--color-ink)" strokeWidth="2.6" strokeLinejoin="round" />
            {scene.sent.map((p, i) => { const [cx, cy] = f.at(p); return <circle key={i} cx={cx} cy={cy} r="2.6" fill={SENT} fillOpacity="0.7" />; })}
            {scene.home && (() => { const [cx, cy] = f.at(scene.home); return <circle cx={cx} cy={cy} r="8" fill="#fff" stroke="var(--color-ink)" strokeWidth="4" />; })()}
            {scene.guess && (() => { const [cx, cy] = f.at(scene.guess); return <><circle cx={cx} cy={cy} r="9" fill="#fff" stroke="var(--color-danger)" strokeWidth="3" /><circle cx={cx} cy={cy} r="3.5" fill="var(--color-danger)" /></>; })()}
          </>
        )}
      </Corridor>
    </div>
  );
}

function SaveSetting({ city, setup, busy, saved, onOpen }: { city: City; setup: PrivacySetup; busy: boolean; saved: SavedSetting[]; onOpen: (setup: PrivacySetup) => void }) {
  const [pending, run] = useTransition();
  const [message, setMessage] = useState<FormState>({});
  const already = saved.some((s) => s.epsilon === setup.epsilon && s.adaptive === setup.adaptive && s.reporting === setup.reporting);
  return (
    <div className="space-y-4">
      <Button disabled={pending || busy || already} onClick={() => run(async () => setMessage(await saveSetting({ city, ...setup })))}>{pending && <LoaderCircle className="animate-spin" aria-hidden />}{already ? "This setting is saved" : "Save this setting"}</Button>
      <FormMessage tone={message.error ? "error" : "success"}>{message.error ?? message.success}</FormMessage>
      {saved.length > 0 && (
        <ul className="divide-y border-y text-sm" aria-label="Saved settings">
          {saved.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <button type="button" onClick={() => onOpen({ epsilon: s.epsilon, adaptive: s.adaptive, reporting: s.reporting })} className="text-left underline underline-offset-4">ε {s.epsilon}, {s.adaptive ? "adaptive" : "uniform"}, {REPORTING_NAME[s.reporting].toLowerCase()}</button>
              <span className="num">{percent(s.risk)} found, {percent(s.utility)} kept <button type="button" disabled={pending} onClick={() => run(async () => setMessage(await deleteSetting(s.id)))} className="ml-2 text-danger underline underline-offset-4">Delete</button></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
