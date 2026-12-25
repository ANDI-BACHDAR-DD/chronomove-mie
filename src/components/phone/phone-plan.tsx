import { Corridor } from "@/components/charts/corridor";
import { pathOf } from "@/lib/charts/plan";
import type { Detail, Pick } from "@/lib/traces/detail";
import { boxOfTowers, FLOW, HOUR_COLOR, SQUARE, type PhoneScene } from "./phone-scene";

/** The same scene without WebGL, and without a street map. */
export function PhonePlan({ scene, ...picking }: { scene: PhoneScene; pick: Pick; detail: Detail | null; onDetail: (detail: Detail | null) => void }) {
  const [w, s, e, n] = boxOfTowers(scene);
  return (
    <div className="fit-box">
      <Corridor streets={[]} focus={[[w, s], [e, n]]} width={820} maxHeight={600} label="Plan of the towers and of what was found" picking={{ ...picking, hint: true }}>
        {(f) => (
          <>
            {scene.squares.map((q, i) => <path key={i} d={`${pathOf(f, q.ring)}Z`} fill={SQUARE} fillOpacity={0.12 + 0.6 * q.share} stroke="#fff" strokeWidth="1.500" />)}
            {scene.flows.map((q, i) => <path key={i} d={pathOf(f, q.line)} fill="none" stroke={FLOW} strokeOpacity={0.3 + 0.55 * q.share} strokeWidth={1.5 + 11 * q.share} strokeLinecap="round" />)}
            <path d={pathOf(f, scene.way.map((p) => p.at))} fill="none" stroke="var(--color-ink)" strokeOpacity="0.45" strokeWidth="1.400" strokeLinejoin="round" />
            {scene.towers.map((t, i) => { const [x, y] = f.at(t.at); return <circle key={i} cx={x} cy={y} r={2.2 + 13 * t.size} fill="var(--color-ink)" fillOpacity="0.75" stroke="#fff" />; })}
            {([[scene.work, HOUR_COLOR.WORK], [scene.home, HOUR_COLOR.HOME]] as const).map(([at, color]) => { if (!at) return null; const [x, y] = f.at(at); return <circle key={color} cx={x} cy={y} r="10" fill={color} stroke="#fff" strokeWidth="3" />; })}
          </>
        )}
      </Corridor>
    </div>
  );
}
