import { describe, expect, it } from "vitest";
import { buildPrivacyCurves, residentsOf, toTrack, unpack, type PackedTrajectory } from "@/lib/dataset/build";
import privacyJson from "@/lib/dataset/generated/privacy.json";
import trajectoriesJson from "@/lib/dataset/generated/trajectories.json";
import { CITIES } from "@/lib/dataset/modes";
import { placesOf } from "@/lib/dataset/source";
import { haversine, shift, type LngLat } from "@/lib/geo/coords";
import { seeded } from "@/lib/lab/random";
import { lambertWm1 } from "@/lib/privacy/lambert";
import { draw, meanRadius, radius, report, unitRadius, within } from "@/lib/privacy/laplace";
import { outcomeOf } from "@/lib/privacy/outcome";
import { freshReports, GRID, HIT_M, LEVEL, middleOf, noiseFor, reportsOf, singleRisk, surroundingsOf, type PrivacySetup } from "@/lib/privacy/sandbox";
import { checkSamples, MODE_TEST, trueStay, worldOf } from "@/lib/semantics/check";
import { inferDay, rightFor, type FoundMode } from "@/lib/semantics/infer";
import { findMoves, FEATURES, toTicks } from "@/lib/semantics/modes";
import { findTurns, headingOf, sentence, spoken, waysOf, type Step } from "@/lib/wayfinding/facts";
import { check, factsFor, fault } from "@/lib/wayfinding/narrate";
import type { Mode } from "@/lib/dataset/modes";
import modes from "./fixtures/modes.json";
import reference from "./fixtures/reference.json";

const samples = trajectoriesJson as unknown as PackedTrajectory[];
const sample = (label: string) => samples.find((t) => t.label === label)!;
const dayOf = (label: string) => {
  const track = toTrack(unpack(sample(label)));
  const world = worldOf(sample(label).city);
  return { track, day: inferDay(track, world), world };
};

describe("ways of travelling", () => {
  it("are the ones that the Python code finds, down to every tick", () => {
    for (const c of modes as unknown as { t: number[]; at: LngLat[]; pieces: { first: number; n: number; features: number[][]; path: string }[] }[]) {
      const found = findMoves(c.t.map((t, i) => ({ t, at: c.at[i]! })));
      expect(found.map((p) => p.moves.map((m) => m[0]).join(""))).toEqual(c.pieces.map((p) => p.path));
      found.forEach((p, k) => {
        const every = Math.max(1, Math.floor(p.ticks.length / 6));
        c.pieces[k]!.features.forEach((row, i) => FEATURES.forEach((f, j) => expect(p.features[i * every]![f]).toBeCloseTo(row[j]!, 6)));
      });
    }
  });
  it("are not guessed from a track with too few points", () => {
    expect(toTicks([])).toEqual([]);
    expect(toTicks([{ t: 0, at: [8, 47] }, { t: 30, at: [8, 47] }])).toEqual([]);
    expect(toTicks([{ t: 0, at: [8, 47] }, { t: 500, at: [8, 47] }])).toEqual([]);
  });
  it("come with the results of the held-out test", () => {
    const { MODEL, THRESHOLDS } = MODE_TEST.methods;
    expect(MODE_TEST.people).toBe(30);
    expect(MODEL.mean).toBeCloseTo((MODEL.recall.WALK.mean + MODEL.recall.BIKE.mean + MODEL.recall.MOTOR.mean) / 3, 3);
    expect(MODEL.mean).toBeGreaterThan(THRESHOLDS.mean);
  });
});

describe("a day", () => {
  it("is found for a commuter: home, tram, work and back", () => {
    const { day } = dayOf("ZRH-01");
    expect(day.events.map((e) => (e.kind === "STAY" ? e.activity : e.mode))).toEqual(["HOME", "WALK", "RAIL_TRANSIT", "WALK", "WORK_EDU", "WALK", "TRANSIT_HUB", "RAIL_TRANSIT", "WALK", "HOME"]);
  });
  it("covers every point once and in order", () => {
    for (const t of samples) {
      const { track, day } = dayOf(t.label);
      let next = 0;
      for (const e of day.events) {
        expect(e.from).toBe(next);
        next = e.to + 1;
      }
      expect(next).toBe(track.length);
      expect(day.modes).toHaveLength(track.length);
    }
  });
  it("is compared with the plan of the simulation, errors included", () => {
    const result = checkSamples((mode) => rightFor(mode as Mode));
    expect(result.stays.all).toBe(29);
    expect(result.stays.right).toBeGreaterThanOrEqual(26);
    expect(result.stays.right).toBeLessThan(29);
    expect(result.rightPct).toBeGreaterThan(94);
    const { day } = dayOf("ZRH-05");
    const stay = day.events.find((e) => e.kind === "STAY")!;
    expect(trueStay(stay, unpack(sample("ZRH-05")).map((p) => ({ at: [p.lng, p.lat], mode: p.mode })), "ZRH-05")?.key).toBe("polyterrasse");
  });
  it("never uses where the simulation put a home", () => {
    const { track, day, world } = dayOf("JOG-03");
    const without = { ...world, places: world.places.map((p) => (p.category === "HOME" ? { ...p, at: [0, 0] as LngLat, name: "?" } : p)) };
    expect(inferDay(track, without).events.map((e) => (e.kind === "STAY" ? e.activity : e.mode))).toEqual(day.events.map((e) => (e.kind === "STAY" ? e.activity : e.mode)));
  });
  it("copes with an empty track and one without a stay", () => {
    expect(inferDay([], worldOf("ZRH"))).toEqual({ events: [], modes: [] });
    const walk = Array.from({ length: 40 }, (_, i) => ({ t: i * 10, at: shift([8.54, 47.37], i * 14, 0) }));
    expect(inferDay(walk, worldOf("ZRH")).events.map((e) => e.kind === "LEG" && (e.mode as FoundMode))).toEqual(["WALK"]);
  });
});

describe("the way, told by landmarks", () => {
  const { track, day, world } = dayOf("ZRH-02");
  const way = waysOf(day, track, world.places)[0]!;

  it("names what lies beside it, on the right side", () => {
    // North along Limmatquai: the Grossmünster stands to the right, the bridge leaves to the left over the river.
    const side = (name: string) => way.steps.find((s): s is Extract<Step, { kind: "PASS" }> => s.kind === "PASS" && s.place === name)?.side;
    expect([side("Grossmünster"), side("Rudolf-Brun-Brücke")]).toEqual(["right", "left"]);
    const back = waysOf(day, track, world.places)[1]!;
    const other = back.steps.find((s): s is Extract<Step, { kind: "PASS" }> => s.kind === "PASS" && s.place === "Grossmünster")?.side;
    expect(other).toBe("left");
    expect(way.landmarks.map((l) => l.along)).toEqual(way.landmarks.map((l) => l.along).sort((a, b) => a - b));
    const metres = way.steps.reduce((sum, s) => sum + ("metres" in s ? s.metres : 0), 0);
    expect(Math.abs(metres - way.metres)).toBeLessThan(5);
  });
  it("finds turns and compass directions", () => {
    const line: LngLat[] = [[0, 0], [0, 200], [200, 200], [200, 400]].flatMap(([x, y], i, all) => (i ? Array.from({ length: 10 }, (_, k) => shift([8.54, 47.37], all[i - 1]![0]! + ((x! - all[i - 1]![0]!) * (k + 1)) / 10, all[i - 1]![1]! + ((y! - all[i - 1]![1]!) * (k + 1)) / 10)) : [shift([8.54, 47.37], x!, y!)]));
    const along = line.map((_, i) => i * 20);
    expect(findTurns(line, along)).toEqual([{ along: 200, side: "right" }, { along: 400, side: "left" }]);
    expect([[0, 1], [1, 1], [1, 0], [0, -1], [-1, 0.1]].map(([x, y]) => headingOf([8, 47], shift([8, 47], x! * 500, y! * 500)))).toEqual(["north", "north-east", "east", "south", "west"]);
    expect([spoken(12), spoken(374), spoken(980), spoken(3840)]).toEqual(["50 m", "350 m", "1.0 km", "3.8 km"]);
  });

  const turn: Step = { kind: "PASS", place: "Grossmünster", mode: "WALK", side: "right", turn: "left", metres: 210 };
  const names = ["Grossmünster", "Fraumünster", "Lindenhof viewpoint"];
  it.each([
    ["After 200 m, turn left at the Grossmünster, which stands on your right.", null],
    ["Turn left right after Grossmünster.", null],
    ["After 200 m, turn right at Grossmünster, on your left.", "turned the wrong way"],
    ["After 200 m, turn left at the big church.", "place missing"],
    ["Turn left at Grossmünster, opposite Fraumünster.", "another place"],
    ["Walk 300 m and turn left at Grossmünster.", "wrong number"],
    ["Pass Grossmünster on your right.", "turn missing"],
    ["Head north and turn left at Grossmünster.", "wrong direction"],
    ["Drive 200 m and turn left at Grossmünster.", "wrong way of travelling"],
    ["Walk 200 min and turn left at Grossmünster.", "wrong number"],
    ["Left.", "length"],
  ])("accepts only what the facts say: %s", (text, reason) => expect(fault(text, turn, names)).toBe(reason));
  it("checks sides, directions and home as well", () => {
    const pass: Step = { kind: "PASS", place: "Grossmünster", mode: "WALK", side: "right", turn: null, metres: 400 };
    expect(fault("Keep going for 400 m until Grossmünster appears on your left.", pass, names)).toBe("wrong side");
    const start: Step = { kind: "START", place: "home", mode: "BIKE", heading: "north-east" };
    expect(fault("Leave home by bicycle and ride north-east.", start, names)).toBeNull();
    expect(fault("Leave home by bicycle and ride east.", start, names)).toBe("wrong direction");
  });
  it.each([
    ["Get off the tram near Zurich main station (HB) and go on foot for 950 m, about 13 min.", null],
    ["At Zurich main station (HB), walk on for about 13 minutes.", null],
    // A real model wrote the next one, and every single number in it was right.
    ["Continue on foot for 950 m, taking 13 minutes to reach Zurich main station (HB).", "number before the place"],
    ["At Zurich main station (HB), continue on foot for 3.8 km, about 13 min.", "wrong number"],
    ["At Zurich main station (HB), take the tram for 950 m.", "wrong way of travelling"],
    ["At Zurich main station (HB), go on for 950 m.", "way of travelling missing"],
  ])("keeps apart what lies before a change and after it: %s", (text, reason) =>
    expect(fault(text, { kind: "CHANGE", place: "Zurich main station (HB)", mode: "WALK", metres: 3840, next: { metres: 930, minutes: 13 } }, names)).toBe(reason));
  it("puts plain sentences where the model went wrong, and keeps the rest", () => {
    const answer = { steps: way.steps.map((s, id) => ({ id, text: id === 1 ? "Turn around at the zoo." : sentence(s) })), looks: [{ place: "Grossmünster", text: "Two towers above the river." }, { place: "Zoo", text: "Animals." }, { place: "Bellevue tram stop", text: "Built in 1938." }] };
    const told = check(answer, way);
    expect(told.steps.map((s) => s.byModel)).toEqual(way.steps.map((_, i) => i !== 1));
    expect(told.steps[1]!.text).toBe(sentence(way.steps[1]!));
    expect(told.looks).toEqual([{ place: "Grossmünster", text: "Two towers above the river." }]);
    expect(check({ steps: [], looks: [] }, way).steps.every((s) => !s.byModel)).toBe(true);
  });
  it("sends no coordinates, no time of day and no plain sentence that its own check would refuse", () => {
    for (const t of samples) {
      const own = dayOf(t.label);
      for (const w of waysOf(own.day, own.track, own.world.places)) {
        const facts = factsFor(w);
        expect(facts).not.toMatch(/\d\d:\d\d|\d+\.\d{3,}|simulated/);
        for (const s of w.steps.filter((s) => s.kind !== "CHANGE" || s.place)) expect(fault(sentence(s), s, w.landmarks.map((l) => l.name)), sentence(s)).toBeNull();
      }
    }
  });
});

describe("Lambert W₋₁ and planar Laplace noise", () => {
  it("agree with SciPy to twelve digits", () => {
    for (const [x, w] of reference.lambert as [number, number][]) {
      // Next to the branch point the answer itself changes by the square root of a rounding error of x.
      const tolerance = x + 1 / Math.E < 1e-8 ? 1e-7 : 1e-12;
      expect(Math.abs(lambertWm1(x) / w - 1), `W(${x})`).toBeLessThan(tolerance);
    }
    for (let x = -1 / Math.E + 1e-6; x < -1e-9; x += 0.0007) expect(lambertWm1(x) * Math.exp(lambertWm1(x))).toBeCloseTo(x, 14);
    expect(lambertWm1(-1 / Math.E)).toBe(-1);
    expect([lambertWm1(-1), lambertWm1(0.1), lambertWm1(NaN)]).toEqual([NaN, NaN, NaN]);
    expect(lambertWm1(0)).toBe(-Infinity);
  });
  it("invert the share of reports within a distance", () => {
    for (const p of [0, 0.001, 0.25, 0.5, 0.95, 0.999999]) for (const e of [0.001, 0.01, 0.05]) expect(within(radius(p, e), e)).toBeCloseTo(p, 9);
    expect(unitRadius(0)).toBe(0);
  });
  it("have the right mean, spread and no preferred direction", () => {
    const random = seeded("noise");
    const n = 40_000;
    const noise = Array.from({ length: n }, () => draw(random));
    const lengths = noise.map(([x, y]) => Math.hypot(x, y));
    // Gamma(2, 1): mean 2, variance 2. Four standard errors.
    const mean = lengths.reduce((a, b) => a + b, 0) / n;
    expect(Math.abs(mean - meanRadius(1))).toBeLessThan((4 * Math.SQRT2) / Math.sqrt(n));
    for (const p of [0.1, 0.5, 0.9]) expect(Math.abs(lengths.filter((r) => r <= unitRadius(p)).length / n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n));
    for (const k of [0, 1] as const) expect(Math.abs(noise.reduce((s, v) => s + v[k], 0) / n)).toBeLessThan((4 * Math.sqrt(3)) / Math.sqrt(n));
    const [x, y] = noise[0]!;
    expect(haversine([8.54, 47.37], report([8.54, 47.37], [x, y], 0.01))).toBeCloseTo(Math.hypot(x, y) / 0.01, 0);
  });
  it("keep the promise of geo-indistinguishability", () => {
    // Density at z when the truth is x: ε²/2π · e^(−ε·d(x, z)). For any two truths, the ratio stays below e^(ε·d(x, x')).
    const random = seeded("promise");
    const place = () => [random() * 2000, random() * 2000] as const;
    const d = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const epsilon = 0.02;
    for (let i = 0; i < 500; i++) {
      const [a, b, z] = [place(), place(), place()];
      expect(-epsilon * d(a, z) + epsilon * d(b, z)).toBeLessThanOrEqual(epsilon * d(a, b) + 1e-9);
    }
  });
});

describe("the privacy sandbox", () => {
  const people = residentsOf("ZRH", samples);
  const person = people[0]!;
  const setup: PrivacySetup = { epsilon: 0.01, adaptive: false, reporting: "ONE_PER_PLACE" };

  it("has the curves that the script makes", () => expect(privacyJson).toEqual(JSON.parse(JSON.stringify(buildPrivacyCurves(samples)))), 60_000);
  it("gives the page, the server and the curves the same numbers", () => {
    for (const city of CITIES) {
      const curve = (privacyJson as unknown as ReturnType<typeof buildPrivacyCurves>).find((c) => c.city === city && c.reporting === "EACH_POINT" && c.adaptive)!;
      const { epsilon, ...stored } = curve.points[5]!;
      expect(outcomeOf(city, { epsilon, adaptive: true, reporting: "EACH_POINT" })).toEqual(stored);
    }
  });
  it("sends one answer for a place, also when someone comes back", () => {
    const sent = reportsOf(person, noiseFor(person, "x"), setup);
    const [first, last] = [person.stays[0]!, person.stays.at(-1)!];
    expect(new Set(sent.slice(first.from, first.to + 1).map(String)).size).toBe(1);
    expect(sent[last.from]).toEqual(sent[first.from]);
    expect(freshReports(person, "EACH_POINT")).toBe(person.person.points.length);
    expect(freshReports(person, "ONE_PER_PLACE")).toBe(new Set(sent.map(String)).size);
  });
  it("finds homes with a single report as often as the formula says", () => {
    const curve = (privacyJson as unknown as ReturnType<typeof buildPrivacyCurves>).filter((c) => c.reporting === "ONE_PER_PLACE" && !c.adaptive);
    for (const c of curve) for (const p of c.points) {
      const expected = singleRisk(p.epsilon) / 100;
      const draws = c.city === "ZRH" ? 300 : 200;
      expect(Math.abs(p.riskPct / 100 - expected)).toBeLessThan(4 * Math.sqrt((expected * (1 - expected)) / draws) + 0.02);
    }
  });
  it("shows that averaging undoes fresh noise", () => {
    const at = (reporting: string) => (privacyJson as unknown as ReturnType<typeof buildPrivacyCurves>).find((c) => c.city === "ZRH" && c.reporting === reporting && !c.adaptive)!.points;
    expect(GRID).toHaveLength(13);
    at("EACH_POINT").forEach((p, i) => expect(p.riskPct).toBeGreaterThanOrEqual(at("ONE_PER_PLACE")[i]!.riskPct));
  });
  it("puts more noise into quarters where people live", () => {
    const places = placesOf("ZRH");
    const by = (key: string) => surroundingsOf(places, places.find((p) => p.key === key)!.at);
    expect([by("home-01"), by("hb"), by("eth"), by("utokulm")]).toEqual(["RESIDENTIAL", "BUSY", "BUSY", "OTHER"]);
    const noise = noiseFor(person, "x");
    const off = (adaptive: boolean) => haversine(reportsOf(person, noise, { epsilon: 0.01, adaptive, reporting: "EACH_POINT" })[0]!, person.person.points[0]!.at);
    expect(off(true) / off(false)).toBeCloseTo(1 / LEVEL.RESIDENTIAL, 2);
  });
  it("finds the middle of points in metres, and is not moved by one that is far away", () => {
    const centre: LngLat = [8.54, 47.37];
    const ring = Array.from({ length: 12 }, (_, i) => shift(centre, 50 * Math.cos((i * Math.PI) / 6), 50 * Math.sin((i * Math.PI) / 6)));
    expect(haversine(middleOf(ring), centre)).toBeLessThan(0.5);
    expect(haversine(middleOf([...ring, shift(centre, 5000, 0)]), centre)).toBeLessThan(HIT_M / 5);
    expect(middleOf([centre])).toEqual(centre);
  });
});
