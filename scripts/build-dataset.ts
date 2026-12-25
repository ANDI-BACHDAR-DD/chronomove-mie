/**
 * Builds the benchmark dataset from data/*.source.json: simulated trajectories on real OpenStreetMap geometry, and benchmark
 * results that are computed here, not written by hand. Run it with `npm run dataset`. test/dataset.test.ts fails when the
 * committed files are not what this script makes.
 */
import { writeFileSync } from "node:fs";
import { mkdirSync } from "node:fs";
import { buildPhoneExample } from "../src/lib/phone/example";
import { buildBenchmarks, buildExample, buildTableExample, buildPrivacyCurves, buildTrajectories } from "../src/lib/dataset/build";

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

writeFileSync("public/examples/yogyakarta-simulated.csv", buildTableExample(trajectories));
const phone = buildPhoneExample();
mkdirSync("public/examples/phone", { recursive: true });
writeFileSync("public/examples/phone/cdr-simulated.csv", phone.cdr);
writeFileSync("public/examples/phone/towers-simulated.csv", phone.towerFile);
writeFileSync("public/examples/phone/mpd-simulated.csv", phone.mpd);
writeFileSync("public/examples/phone/truth.json", JSON.stringify(phone.truth));
console.log(`${phone.people.length} phones, ${phone.towers.length} towers`);
