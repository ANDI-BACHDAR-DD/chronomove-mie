import type { City } from "../dataset/modes";
import { exactTimeIn, metres, shortly } from "../format";
import { closestOnSegment, haversine, type LngLat } from "../geo/coords";
import { position, type Detail } from "../traces/detail";
import { formatCount } from "../utils";
import type { Track } from "./benchmark";
import type { Method } from "./reconstruct";
import { METHOD_NAME } from "./summary";
import type { LabView } from "./view";

/** A card of the lab also knows its gap, so that the page can turn to it. */
export type LabDetail = Detail & { gap?: number };
type Scene = { track: Track; view: LabView; shown: readonly Method[]; city: City; label: string; simulated: boolean; colorOf: (m: Method) => string };

/** What lies under a click in the lab: a point that was left, the line of a method, or the way that was really taken. */
export function pickLab({ track, view, shown, city, label, simulated, colorOf }: Scene): (at: LngLat, within: number) => LabDetail | null {
  const time = (i: number) => exactTimeIn(city, new Date(track[i]!.t * 1000));
  const gapOf = (i: number) => view.gaps.findIndex((g) => g.from <= i && g.to >= i);
  const source = simulated ? "Simulated on real streets, no real person." : "Track from your file.";
  // Where the answers of a gap begin in the list of a method.
  let sum = 0;
  const skipped = view.gaps.map((g) => { const before = sum; sum += g.to - g.from + 1; return before; });

  const seen = (i: number): LabDetail => {
    const next = view.visible.indexOf(true, i + 1);
    const seenBefore = view.visible.lastIndexOf(true, i - 1);
    const [before, after] = [i > 0 && seenBefore >= 0 ? seenBefore : null, next > 0 ? next : null];
    return {
      at: track[i]!.at, title: label, about: "A point that was left", head: time(i), mark: { color: "var(--color-now)" },
      facts: [
        ...(after === null ? [] : [["To the next one", `${metres(haversine(track[i]!.at, track[after]!.at))}, ${shortly(track[after]!.t - track[i]!.t)}`] as const]),
        ["Position", position(track[i]!.at)], ["Data", `Point ${formatCount(i + 1)} of ${formatCount(track.length)}`],
      ],
      source: { kind: "GPS", text: `${source} Every method gets this point.` }, step: "Points that were left",
      ...(before !== null && { before: () => seen(before) }), ...(after !== null && { after: () => seen(after) }),
    };
  };
  const inGap = (index: number) => {
    const g = view.gaps[index]!;
    const [a, b] = [Math.max(0, g.from - 1), Math.min(track.length - 1, g.to + 1)];
    return { g, text: `Gap from ${time(a)} to ${time(b)}`, length: shortly(track[b]!.t - track[a]!.t) };
  };
  const guessed = (method: Method, i: number, at: LngLat): LabDetail => {
    const index = gapOf(i);
    const { g, text, length } = inGap(index);
    const mean = g.error[method];
    return {
      at, title: METHOD_NAME[method], about: `${label}, worked out`, head: time(i), text, mark: { color: colorOf(method) }, gap: index,
      facts: [["Off by here", metres(haversine(at, track[i]!.at))], ...(mean === null ? [] : [["Mean of this gap", metres(mean)] as const]), ["Length of the gap", length], ["Position", position(at)]],
      source: { kind: "GPS", text: "Not measured: worked out from the GPS points before and after the gap." },
    };
  };
  const hidden = (i: number): LabDetail => {
    const index = gapOf(i);
    const { g, text, length } = inGap(index);
    return {
      at: track[i]!.at, title: label, about: "A point that was hidden", head: time(i), text, mark: { color: "#8b93a5" }, ...(g.moving > 0 && { gap: index }),
      facts: [["Length of the gap", length], ["Hidden in it", `${formatCount(g.to - g.from + 1)} points`], ["Position", position(track[i]!.at)], ["Data", `Point ${formatCount(i + 1)} of ${formatCount(track.length)}`]],
      source: { kind: "GPS", text: `${source} The methods do not get this point: it is what they are judged by.` },
    };
  };

  return (at, within) => {
    let best: { d: number; open: () => LabDetail } | null = null;
    const offer = (d: number, open: () => LabDetail) => { if (d <= within && (!best || d < best.d)) best = { d, open }; };
    // Points win over lines, or nobody could ever hit one.
    track.forEach((p, i) => { if (view.visible[i]) offer(haversine(p.at, at) * 0.4, () => seen(i)); });
    for (const method of shown) view.gaps.forEach((g, index) => {
      if (!g.moving) return;
      const guesses = view.guesses[method].slice(skipped[index]!, skipped[index]! + g.to - g.from + 1);
      const line = [track[g.from - 1]?.at ?? null, ...guesses, track[g.to + 1]?.at ?? null];
      for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]];
        if (!a || !b) continue;
        const { f, distance } = closestOnSegment(at, a, b);
        const near = Math.min(guesses.length, Math.max(1, f > 0.5 ? k : k - 1));
        const guess = guesses[near - 1];
        if (guess) offer(distance, () => guessed(method, g.from + near - 1, guess));
      }
    });
    track.forEach((p, i) => { if (!view.visible[i]) offer(1 + haversine(p.at, at), () => hidden(i)); });
    return best === null ? null : (best as { open: () => LabDetail }).open();
  };
}
