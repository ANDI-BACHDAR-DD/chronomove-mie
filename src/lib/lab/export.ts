import type { Feature, FeatureCollection, Position } from "geojson";
import type { LngLat } from "../geo/coords";
import { haversine } from "../geo/coords";
import type { Benchmark, Experiment, Track } from "./benchmark";
import type { DropoutPattern } from "./dropout";
import { METHODS, type Method } from "./reconstruct";
import { comparable, METHOD_NAME, PATTERN_NAME } from "./summary";

export type About = { label: string; title: string; simulated: boolean; rate: number; pattern: DropoutPattern; seed: string };

const LATEX: Record<string, string> = { "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
export const escapeLatex = (text: string) => text.replace(/[\\{}$&#%_~^]/g, (c) => LATEX[c] ?? `\\${c}`);

const number = (value: number) => (value < 100 ? value.toFixed(1) : value.toFixed(0)).replace(/\B(?=(\d{3})+(?!\d))/g, "\\,");
const probability = (p: number | null) => (p === null ? "--" : p < 0.001 ? "$<$.001" : p > 0.999 ? "$>$.999" : p.toFixed(3).replace(/^0/, ""));
const signed = (value: number) => (Math.abs(value) < 0.005 ? "0.00" : `$${value.toFixed(2)}$`);

/** The scorecard as a table for a paper. Needs the package booktabs. The best value in each column is bold. */
export function toLatex(result: Benchmark, about: About): string {
  const columns = [["maeM", 1], ["movingMaeM", 1], ["medianM", 1], ["dtwM", 1], ["tqi", -1]] as const;
  const complete = comparable(result.metrics);
  const best = Object.fromEntries(columns.map(([key, sign]) => [key, Math.min(...complete.map((m) => sign * result.metrics[m][key]))]));
  const row = (m: Method) => {
    const cells = columns.map(([key, sign]) => {
      const value = result.metrics[m][key];
      return complete.includes(m) && sign * value === best[key] ? `\\textbf{${number(value)}}` : number(value);
    });
    cells.push((Math.floor(result.metrics[m].coveragePct * 10) / 10).toFixed(1));
    const test = m === "ACGI2" ? null : result.tests[m];
    return `${METHOD_NAME[m]} & ${cells.join(" & ")} & ${test ? probability(test.p) : "--"} & ${test ? signed(test.delta) : "--"} \\\\`;
  };
  const what = `${escapeLatex(about.label)}, ${about.simulated ? "a simulated trajectory" : "an uploaded trajectory"}`;
  return `% ${about.title.replace(/[\r\n]+/g, " ")}. Seed ${about.seed}
\\begin{table}[ht]
  \\centering
  \\caption{Reconstruction of ${what}, with ${Math.round(about.rate * 100)}\\% of its points hidden (${PATTERN_NAME[about.pattern].toLowerCase()}, ${result.hidden.toLocaleString("en-US").replace(",", "\\,")} points in ${result.gaps.toLocaleString("en-US").replace(",", "\\,")} gaps). Errors and DTW in metres. Moving: mean error of the points on the move. $p$: two-sided Wilcoxon signed-rank test of ACGI-2 against the method, one mean error per gap with movement. $\\delta$: Cliff's delta, below zero when ACGI-2 is closer.}
  \\label{tab:reconstruction}
  \\vspace{4pt}
  \\footnotesize\\setlength{\\tabcolsep}{4pt}
  \\begin{tabular}{lrrrrrrrr}
    \\toprule
    Method & MAE & Moving & Median & DTW & TQI & Cov. (\\%) & $p$ & $\\delta$ \\\\
    \\midrule
    ${METHODS.map(row).join("\n    ")}
    \\bottomrule
  \\end{tabular}
\\end{table}
`;
}

const iso = (t: number) => new Date(t * 1000).toISOString();
const six = (p: LngLat): Position => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))];

/** The recorded line, the points that were left and one line for each method, all with their times. */
export function toGeoJson(track: Track, { visible, guesses, result }: Experiment, about: About): FeatureCollection {
  const lineOf = (points: readonly { t: number; at: LngLat }[], properties: Record<string, unknown>): Feature => ({
    type: "Feature", properties: { ...properties, coordTimes: points.map((p) => iso(p.t)) }, geometry: { type: "LineString", coordinates: points.map((p) => six(p.at)) },
  });
  const seen = track.filter((_, i) => visible[i]);
  const { rate, pattern, seed, simulated } = about;
  return {
    type: "FeatureCollection",
    features: [
      lineOf(track, { role: "recorded", name: about.title, trajectory: about.label, simulated }),
      { type: "Feature", properties: { role: "visible", dropout: { rate, pattern, seed }, times: seen.map((p) => iso(p.t)) }, geometry: { type: "MultiPoint", coordinates: seen.map((p) => six(p.at)) } },
      ...METHODS.map((method) => {
        let next = 0;
        const rebuilt = track.flatMap((p, i) => {
          const at = visible[i] ? p.at : guesses[method][next++]!;
          return at ? [{ t: p.t, at }] : [];
        });
        return lineOf(rebuilt, { role: "reconstructed", method, name: METHOD_NAME[method], ...result.metrics[method] });
      }),
    ],
  };
}

/** One line for each point: where it was, whether it was hidden, and where every method put it. */
export function toCsv(track: Track, { visible, guesses }: Experiment): string {
  const header = ["point", "time", "lat", "lng", "hidden", "moving", ...METHODS.flatMap((m) => ["lat", "lng", "error_m"].map((c) => `${m.toLowerCase()}_${c}`))];
  let next = 0;
  const rows = track.map((p, i) => {
    const hidden = !visible[i];
    const cells = METHODS.flatMap((m) => {
      const at = hidden ? guesses[m][next]! : null;
      return at ? [at[1].toFixed(6), at[0].toFixed(6), haversine(p.at, at).toFixed(1)] : ["", "", ""];
    });
    if (hidden) next++;
    return [i, iso(p.t), p.at[1].toFixed(6), p.at[0].toFixed(6), Number(hidden), Number(p.moving), ...cells].join(",");
  });
  return `${[header.join(","), ...rows].join("\n")}\n`;
}

const escapeXml = (text: string) => text.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
/** The recorded track as a GPX file, so it can be opened elsewhere or uploaded here again. */
export const toGpx = (points: readonly { t: number; at: LngLat; ele?: number }[], name: string) => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="ChronoMove" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${points.map((p) => `      <trkpt lat="${p.at[1].toFixed(6)}" lon="${p.at[0].toFixed(6)}">${p.ele === undefined ? "" : `<ele>${p.ele}</ele>`}<time>${iso(p.t)}</time></trkpt>`).join("\n")}
    </trkseg>
  </trk>
</gpx>
`;
