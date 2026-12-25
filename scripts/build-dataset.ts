/**
 * Builds the benchmark dataset from data/*.source.json: simulated trajectories on real OpenStreetMap geometry, and benchmark
 * results that are computed here, not written by hand. Run it with `npm run dataset`. test/dataset.test.ts fails when the
 * committed files are not what this script makes.
 */
import { writeFileSync } from "node:fs";
import { buildBenchmarks, buildExample, buildPrivacyCurves, buildTrajectories } from "../src/lib/dataset/build";

const trajectories = buildTrajectories();
writeFileSync("src/lib/dataset/generated/trajectories.json", JSON.stringify(trajectories));
for (const t of trajectories) {
  const km = t.points.reduce((sum, p) => sum + p[4]! * 10, 0) / 1000;
  console.log(t.label, `${t.points.length} points`, `${km.toFixed(1)} km`, t.title);
}
writeFileSync("public/examples/zurich-simulated.gpx", buildExample(trajectories));
const runs = buildBenchmarks(trajectories);
writeFileSync("src/lib/dataset/generated/benchmarks.json", JSON.stringify(runs));
console.log(`${runs.length} benchmark runs`);
const curves = buildPrivacyCurves(trajectories);
writeFileSync("src/lib/dataset/generated/privacy.json", JSON.stringify(curves));
console.log(`${curves.length} privacy curves`);
