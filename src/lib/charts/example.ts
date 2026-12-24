import { toTrack, unpack, type PackedTrajectory } from "../dataset/build";
import generated from "../dataset/generated/trajectories.json";
import { heightsOf, networkOf } from "../dataset/source";
import { closestOnSegment, haversine, type LngLat } from "../geo/coords";
import { dropout, type DropoutPattern } from "../lab/dropout";
import { reconstruct } from "../lab/reconstruct";
import { mean } from "../lab/stats";

/**
 * The last leg of a stored benchmark run, with what two methods made of it. The landing page draws it when the site is built.
 * `beside` is how far a rebuilt point lies from the way that was taken. The rest of the error is along the way: the right
 * street at the wrong moment.
 */
export function lastLeg(label: string, rate: number, pattern: DropoutPattern) {
  const packed = (generated as unknown as PackedTrajectory[]).find((t) => t.label === label)!;
  const track = toTrack(unpack(packed));
  const to = track.findLastIndex((p) => p.moving) + 1;
  const from = track.slice(0, to).findLastIndex((p) => !p.moving) + 1;
  const visible = dropout(track.length, rate, pattern, `${label}:${pattern}:${rate}`);
  const hidden = track.filter((_, i) => !visible[i]);
  const truth = track.slice(from, to).map((p) => p.at);
  const rebuild = (method: "LINEAR" | "ACGI") => {
    const guesses = reconstruct(method, track.filter((_, i) => visible[i]), hidden.map((p) => p.t), networkOf(packed.city), heightsOf(packed.city));
    let next = 0;
    const line = track.map((p, i): LngLat => (visible[i] ? p.at : (guesses[next++] ?? p.at))).slice(from, to);
    const judged = line.flatMap((p, i) => (visible[i + from] ? [] : [{ error: haversine(p, truth[i]!), beside: Math.min(...truth.slice(1).map((q, j) => closestOnSegment(p, truth[j]!, q).distance)) }]));
    return { line, error: mean(judged.map((j) => j.error)), beside: mean(judged.map((j) => j.beside)) };
  };
  return { truth, seen: truth.filter((_, i) => visible[i + from]), linear: rebuild("LINEAR"), acgi: rebuild("ACGI") };
}
