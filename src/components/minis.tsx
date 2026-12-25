import { CubeDrawing } from "@/components/charts/space-time";
import { strokeOf } from "@/components/mode";
import { secondsOfDay } from "@/lib/charts/cube";
import { lastLeg } from "@/lib/charts/example";
import { frame, pathOf } from "@/lib/charts/plan";
import { benchmarkCubes } from "@/lib/charts/samples";
import { skyAt, skyGradient } from "@/lib/charts/sky";
import { toTrack, unpack, type PackedTrajectory } from "@/lib/dataset/build";
import generated from "@/lib/dataset/generated/trajectories.json";
import { UTC_OFFSET } from "@/lib/dataset/plan";
import { shift, type LngLat } from "@/lib/geo/coords";
import { seeded } from "@/lib/lab/random";
import { buildPhoneExample } from "@/lib/phone/example";
import { draw, report } from "@/lib/privacy/laplace";
import { middleOf } from "@/lib/privacy/sandbox";
import { worldOf } from "@/lib/semantics/check";
import { inferDay } from "@/lib/semantics/infer";
import { simulate } from "@/lib/whatif/model";
import { share } from "@/lib/whatif/report";
import { START } from "@/lib/whatif/setup";

/** Small pictures of what each tool does. Every one is calculated by the tool it stands for. */
const [W, H] = [420, 220];
const Picture = ({ label, children }: { label: string; children: React.ReactNode }) => <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>{children}</svg>;
const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };

export const CubeMini = () => (
  <div className="flex h-full w-full items-center justify-center rounded-3xl px-4" style={{ background: skyGradient(skyAt(17 * 3600)) }}>
    <div className="-mt-6 w-full max-w-lg"><CubeDrawing cube={benchmarkCubes()[0]!} time={17 * 3600} turn={-32} from={5 * 3600} to={20 * 3600} titled={false} /></div>
  </div>
);

const ride = once(() => lastLeg("JOG-01", 0.95, "RANDOM"));
export function GapMini({ dark = false }: { dark?: boolean }) {
  const { truth, seen, linear, acgi2 } = ride();
  const f = frame(truth, { width: W, maxHeight: 330, margin: 20 });
  return (
    <svg viewBox={`0 0 ${f.width} ${f.height}`} className="mx-auto h-auto w-full max-w-md" role="img" aria-label="A ride with 95% of its points hidden, and two ways of bringing it back">
      <path d={pathOf(f, truth)} fill="none" stroke={dark ? "var(--color-night-line)" : "#c6d2e6"} strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />
      <path d={pathOf(f, linear.line)} fill="none" stroke={dark ? "#ff9ac2" : "var(--color-car)"} strokeWidth="2.500" strokeDasharray="7 5" />
      <path d={pathOf(f, acgi2.line)} fill="none" stroke={dark ? "#8fc1ff" : "var(--color-rail)"} strokeWidth="3.500" strokeLinejoin="round" />
      {seen.map((p, i) => { const [x, y] = f.at(p); return <circle key={i} cx={x} cy={y} r="6" fill="var(--color-now)" stroke="var(--color-ink)" strokeWidth="2" />; })}
    </svg>
  );
}

const days = once(() => (generated as unknown as PackedTrajectory[]).filter((t) => t.city === "ZRH").map((t) => {
  const points = unpack(t);
  const track = toTrack(points);
  const midnight = secondsOfDay(points[0]!.timestamp, UTC_OFFSET.ZRH) - track[0]!.t;
  const at = (i: number) => (track[Math.min(track.length - 1, i)]!.t + midnight) / 3600;
  return { label: t.label, events: inferDay(track, worldOf("ZRH")).events.map((e) => ({ activity: e.kind === "STAY" ? e.activity : null, mode: e.kind === "LEG" ? e.mode : ("STAY" as const), a: at(e.from), b: at(e.to + 1) })) };
}));
/** Five days in Zurich, as they were read from the positions. */
export function DayMini() {
  const [left, right, row] = [70, W - 10, 38];
  const x = (hour: number) => left + ((hour - 6) / 13) * (right - left);
  return (
    <svg viewBox={`0 0 ${W} ${row * 5 + 24}`} className="h-auto w-full" role="img" aria-label="The days of five people, read from their positions: at home, at work, and on the way">
      {days().map((day, r) => (
        <g key={day.label} transform={`translate(0 ${r * row})`}>
          <text x="0" y="21" fontSize="14.500" fontWeight="600" fill="var(--color-ink)">{day.label}</text>
          {day.events.map((e, i) => {
            const [from, to] = [x(e.a), Math.max(x(e.a) + 3, x(e.b))];
            const color = e.activity === "HOME" ? "var(--color-ink)" : e.activity === "WORK_EDU" ? "var(--color-rail)" : "#8a97b3";
            return e.activity ? <rect key={i} x={from} y="4" width={to - from} height="24" rx={Math.min(8, (to - from) / 2)} fill={color} /> : <path key={i} d={`M${from} 16H${to}`} {...strokeOf(e.mode, 1.7)} />;
          })}
        </g>
      ))}
      {[6, 9, 12, 15, 18].map((h) => <text key={h} x={x(h)} y={row * 5 + 14} textAnchor={h === 6 ? "start" : "middle"} fontSize="13" fill="var(--color-muted)">{String(h).padStart(2, "0")}:00</text>)}
    </svg>
  );
}

const cloud = once(() => {
  const random = seeded("mini|privacy");
  const home: LngLat = [8.5, 47.38];
  const reports = Array.from({ length: 150 }, () => report(home, draw(random), 0.0098));
  return { home, reports, middle: middleOf(reports) };
});
export function PrivacyMini() {
  const { home, reports, middle } = cloud();
  const f = frame([shift(home, -640, -330), shift(home, 640, 330)], { width: W, maxHeight: H, margin: 0 });
  const [x, y] = f.at(home);
  const [mx, my] = f.at(middle);
  return (
    <Picture label="150 noisy reports around a home, and the middle of them, which gives the home away">
      {reports.map((p, i) => { const [cx, cy] = f.at(p); return <circle key={i} cx={cx} cy={cy} r="3.200" fill="#6223b8" fillOpacity="0.5" />; })}
      <circle cx={x} cy={y} r="8" fill="#fff" stroke="var(--color-ink)" strokeWidth="4" />
      <circle cx={mx} cy={my} r="15" fill="none" stroke="var(--color-danger)" strokeWidth="3" />
    </Picture>
  );
}

const measures = once(() => (["ZRH", "JOG"] as const).map((city) => simulate({ ...START[city], on: { ZONE: true, TRANSIT: true, BIKE: true } }).percent.mean / 100));
export function WhatIfMini() {
  const bars = measures();
  const most = 0.3;
  return (
    <Picture label={`All three measures together: ${share(bars[0]!)} CO2 in Zurich, ${share(bars[1]!)} in Yogyakarta`}>
      {bars.map((v, i) => {
        const [y, length] = [34 + i * 92, (-v / most) * (W - 32)];
        return (
          <g key={i}>
            <text x="16" y={y} fontSize="17" fontWeight="600" fill="var(--color-ink)">{["Zurich", "Yogyakarta"][i]}</text>
            <rect x="16" y={y + 12} width={W - 32} height="34" rx="17" fill="var(--color-ground)" />
            <rect x="16" y={y + 12} width={Math.max(length, 92)} height="34" rx="17" fill="var(--color-ok)" />
            <text x="32" y={y + 35} fontSize="17" fontWeight="700" fill="#fff">{share(v)}</text>
          </g>
        );
      })}
    </Picture>
  );
}

const network = once(() => { const { towers, truth } = buildPhoneExample(); return { towers: towers.map((t) => t.at), trips: truth.filter((p) => p.work).slice(0, 46).map((p) => [p.home, p.work!] as const) }; });
export function PhoneMini() {
  const { towers, trips } = network();
  const middle: LngLat = [110.3706, -7.7926];
  const f = frame([shift(middle, -9400, -4900), shift(middle, 9400, 4900)], { width: W, maxHeight: H, margin: 0 });
  return (
    <Picture label="Imaginary towers around Yogyakarta, and the ways of simulated people between home and work">
      {trips.map(([a, b], i) => { const [[x, y], [x2, y2]] = [f.at(a), f.at(b)]; const bend = Math.hypot(x2 - x, y2 - y) * 0.22; return <path key={i} d={`M${x} ${y}Q${(x + x2) / 2} ${(y + y2) / 2 - bend} ${x2} ${y2}`} fill="none" stroke="var(--color-rail)" strokeOpacity="0.4" strokeWidth="2" />; })}
      {towers.map((p, i) => { const [x, y] = f.at(p); return <circle key={i} cx={x} cy={y} r="3.600" fill="var(--color-ink)" />; })}
    </Picture>
  );
}
