import type { City } from "../dataset/modes";
import { exactTimeIn, metres } from "../format";
import { closestOnSegment, haversine, type LngLat } from "../geo/coords";
import { position, type Detail, type Pick } from "../traces/detail";
import { formatCount } from "../utils";

type Scene = { truth: readonly LngLat[]; sent: readonly LngLat[]; times: readonly number[]; home: LngLat | null; guess: LngLat | null; city: City; label: string; simulated: boolean; /** Noise budget at each point. */ epsilon: (i: number) => number; color: string };

/** What lies under a click in the sandbox: a report with noise, the way that is true, the home, or the attacker's guess. */
export function pickPrivacy({ truth, sent, times, home, guess, city, label, simulated, epsilon, color }: Scene): Pick {
  const time = (i: number) => exactTimeIn(city, new Date(times[i]! * 1000));
  const track = simulated ? "Simulated on real streets, no real person." : "Track from your file.";
  const count = formatCount(truth.length);
  const report = (i: number): Detail => ({
    at: sent[i]!, title: label, about: "What is sent", head: time(i), mark: { color }, line: [truth[i]!, sent[i]!],
    facts: [["Moved by", metres(haversine(truth[i]!, sent[i]!))], ["Budget ε here", `${Number(epsilon(i).toPrecision(3))} per m`], ["Sent position", position(sent[i]!)], ["Report", `${formatCount(i + 1)} of ${count}`]],
    source: { kind: "GPS", text: "With planar Laplace noise. The true position does not leave the phone." }, step: "Reports in order",
    ...(i > 0 && { before: () => report(i - 1) }), ...(i < sent.length - 1 && { after: () => report(i + 1) }), alsoName: "Compare", also: [{ text: "The true position", open: () => real(i) }],
  });
  const real = (i: number): Detail => ({
    at: truth[i]!, title: label, about: "Where the phone really was", head: time(i), mark: { color: "var(--color-ink)" }, line: [truth[i]!, sent[i]!],
    facts: [["Position", position(truth[i]!)], ["Point", `${formatCount(i + 1)} of ${count}`]], source: { kind: "GPS", text: track }, alsoName: "Compare", also: [{ text: "What is sent instead", open: () => report(i) }],
  });
  return (at, within) => {
    if (guess && haversine(guess, at) <= within) return { at: guess, title: label, about: "The attack", head: "Where an attacker looks", mark: { color: "var(--color-danger)" }, facts: [...(home ? [["Away from the home", metres(haversine(home, guess))] as const] : []), ["Position", position(guess)]], source: { kind: "GPS", text: "The middle of what was sent in the first and last ten minutes of the day." } };
    if (home && haversine(home, at) <= within) return { at: home, title: label, about: "What should stay hidden", head: "Home", mark: { color: "var(--color-ink)" }, facts: [["Position", position(home)]], source: { kind: "GPS", text: track } };
    const nearest = (points: readonly LngLat[]) => points.reduce<[i: number, d: number]>((best, p, i) => { const d = haversine(p, at); return d < best[1] ? [i, d] : best; }, [0, Infinity]);
    const [i, d] = nearest(sent);
    if (d <= within) return report(i);
    let way: [i: number, d: number] = [0, Infinity];
    for (let k = 1; k < truth.length; k++) { const { f, distance } = closestOnSegment(at, truth[k - 1]!, truth[k]!); if (distance < way[1]) way = [f > 0.5 ? k : k - 1, distance]; }
    return way[1] <= within ? real(way[0]) : null;
  };
}
