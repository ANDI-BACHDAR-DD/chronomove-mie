import { describe, expect, it } from "vitest";
import parity from "./fixtures/acgi2.json";
import reference from "./fixtures/reference.json";
import { closestOnSegment, decodePolyline, haversine, insidePolygon, pointAlong, chainage, shift, type LngLat } from "@/lib/geo/coords";
import { benchmark, type Track } from "@/lib/lab/benchmark";
import { dropout } from "@/lib/lab/dropout";
import { dtw, measure, quality } from "@/lib/lab/metrics";
import { Network } from "@/lib/lab/network";
import { seeded } from "@/lib/lab/random";
import { geometricMedian, METHODS, reconstruct, threshold, tobler, type Fix } from "@/lib/lab/reconstruct";
import { cliffsDelta, median, normalCdf, wilcoxon } from "@/lib/lab/stats";

const HOME: LngLat = [8.54, 47.37];
/** A point some metres east and north of HOME. */
const at = (east: number, north = 0) => shift(HOME, east, north);
const metres = (a: LngLat | null | undefined, b: LngLat) => haversine(a!, b);

describe("geometry", () => {
  it("measures distances on the sphere", () => {
    // One degree of latitude on a sphere of 6,371,008.8 m.
    expect(haversine([8, 47], [8, 48])).toBeCloseTo(111_195.08, 1);
    expect(haversine([8, 47], [8, 47])).toBe(0);
    expect(metres(at(300, 400), HOME)).toBeCloseTo(500, 0);
  });

  it("decodes Google's own example of an encoded polyline", () => {
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5)).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]]);
  });

  it("finds the closest point of a segment, also beyond its ends", () => {
    const [a, b] = [at(0), at(100)];
    expect(closestOnSegment(at(30, 40), a, b)).toMatchObject({ f: expect.closeTo(0.3, 3), distance: expect.closeTo(40, 1) });
    expect(closestOnSegment(at(-30, 40), a, b)).toMatchObject({ f: 0, distance: expect.closeTo(50, 1) });
    expect(closestOnSegment(at(3, 4), a, a)).toMatchObject({ f: 0, distance: expect.closeTo(5, 1) });
  });

  it("walks along a line, and stops at its ends", () => {
    const line = [at(0), at(100), at(100, 100)];
    const along = chainage(line);
    expect(metres(pointAlong(line, along, 150), at(100, 50))).toBeLessThan(0.1);
    expect(metres(pointAlong(line, along, -5), at(0))).toBeLessThan(0.001);
    expect(metres(pointAlong(line, along, 9_999), at(100, 100))).toBeLessThan(0.001);
  });

  it("knows inside from outside", () => {
    const square = [at(0), at(10), at(10, 10), at(0, 10), at(0)];
    expect(insidePolygon(at(5, 5), square)).toBe(true);
    expect(insidePolygon(at(15, 5), square)).toBe(false);
  });
});

describe("statistics agree with SciPy", () => {
  it.each(reference.wilcoxon.map((c) => [c.a.length, c.exact ? "exact" : "approximate", c] as const))("Wilcoxon and Cliff's delta of %i pairs, %s", (_, __, c) => {
    const result = wilcoxon(c.a, c.b)!;
    expect(result).toMatchObject({ n: c.n, exact: c.exact });
    expect(result.w).toBeCloseTo(c.w, 9);
    expect(result.r).toBeCloseTo(c.r, 12);
    expect(Math.abs(result.p - c.p)).toBeLessThan(c.exact ? 1e-12 : 1e-6);
    expect(cliffsDelta(c.a, c.b)).toBeCloseTo(c.delta, 12);
  });

  it("the normal distribution", () => {
    for (const [z, p] of reference.normal) expect(normalCdf(z!)).toBeCloseTo(p!, 6);
  });

  it("has no answer when nothing differs, and does not see a difference where rounding made one", () => {
    expect(wilcoxon([1, 2, 3], [1, 2, 3])).toBeNull();
    // 0.3 and 0.30000000000000004 are the same size, so these are ties and the exact distribution does not apply.
    expect(wilcoxon([2.3, 1.3, 9], [2, 1, 1])).toMatchObject({ n: 3, exact: false });
    expect(() => wilcoxon([1], [1, 2])).toThrow("same length");
  });

  it("the median of odd and even counts", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("shape and quality", () => {
  const p = reference.dtw.p as unknown as LngLat[];
  const q = reference.dtw.q as unknown as LngLat[];

  it("the total cost of the alignment agrees with a full table in Python", () => {
    // Ours is per step. A path through a 30 × 22 table has 30 to 51 steps.
    const steps = reference.dtw.total / dtw(p, q);
    expect(steps).toBeCloseTo(Math.round(steps), 6);
    expect(Math.round(steps)).toBeGreaterThanOrEqual(30);
    expect(Math.round(steps)).toBeLessThanOrEqual(51);
  });

  it("is zero for the same line, and forgives waiting", () => {
    const line = [at(0), at(50), at(100)];
    expect(dtw(line, line)).toBe(0);
    expect(dtw(line, [at(0), at(0), at(0), at(50), at(100)])).toBe(0);
    expect(dtw([], line)).toBe(0);
  });

  it("the index is 100 for a perfect line and halves its parts as documented", () => {
    expect(quality(0, 0, 1)).toBe(100);
    expect(quality(50, 25, 1)).toBeCloseTo(25 + 15 + 20);
    expect(quality(1e6, 1e6, 0)).toBeCloseTo(0);
  });

  it("counts a point without a position against the coverage, not as an error of zero", () => {
    const line = [at(0), at(10)];
    const m = measure([{ truth: at(0), moving: true, guess: at(10) }, { truth: at(0), moving: false, guess: null }], line, line);
    expect(m).toMatchObject({ maeM: expect.closeTo(10, 1), movingMaeM: expect.closeTo(10, 1), coveragePct: 50 });
  });
});

describe("dropout", () => {
  it.each(["RANDOM", "BLACKOUT_BLOCKS"] as const)("%s hides the share it was asked for, and never an end", (pattern) => {
    for (const rate of [0.5, 0.8, 0.95]) {
      const visible = dropout(1000, rate, pattern, "a");
      expect(visible.filter((v) => !v)).toHaveLength(rate * 1000);
      expect(visible[0] && visible[999]).toBe(true);
    }
    expect(dropout(10, 0.99, pattern, "a").filter(Boolean)).toHaveLength(2);
  });

  it("repeats with the same seed and changes with another", () => {
    expect(dropout(200, 0.5, "RANDOM", "a")).toEqual(dropout(200, 0.5, "RANDOM", "a"));
    expect(dropout(200, 0.5, "RANDOM", "a")).not.toEqual(dropout(200, 0.5, "RANDOM", "b"));
  });

  it("blocks leave far fewer gaps than single points", () => {
    const gaps = (visible: boolean[]) => visible.filter((v, i) => !v && visible[i - 1]).length;
    expect(gaps(dropout(1000, 0.5, "BLACKOUT_BLOCKS", "a"))).toBeLessThan(gaps(dropout(1000, 0.5, "RANDOM", "a")) / 5);
  });

  it("the generator is even", () => {
    const random = seeded("even");
    const values = Array.from({ length: 20_000 }, random);
    expect(values.reduce((a, b) => a + b) / values.length).toBeCloseTo(0.5, 1);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
  });
});

describe("network", () => {
  // A block: the street goes around a corner, 100 m east and 100 m north. A second line crosses at its end.
  const corner = [at(0), at(100), at(100, 100)];
  const network = new Network([corner, [at(100, 100), at(200, 100)], [at(5000), at(5100)]]);

  it("snaps to the closest line, within the limit", () => {
    expect(network.snap(at(50, 20), 60)).toMatchObject({ distance: expect.closeTo(20, 1) });
    expect(network.snap(at(50, -80), 60)).toBeNull();
  });

  it("follows the streets and passes from one line to the next", () => {
    const path = network.path(network.snap(at(20), 5)!, network.snap(at(180, 100), 5)!)!;
    expect(path.metres).toBeCloseTo(80 + 100 + 80, 0);
    expect(chainage(path.line).at(-1)).toBeCloseTo(path.metres, 6);
  });

  it("finds no way to a street that is not connected, or beyond the limit", () => {
    expect(network.path(network.snap(at(20), 5)!, network.snap(at(5050), 5)!)).toBeNull();
    expect(network.path(network.snap(at(20), 5)!, network.snap(at(180, 100), 5)!, 200)).toBeNull();
  });

  it("goes both ways on one segment, and joins lines that nearly touch", () => {
    expect(network.path(network.snap(at(80), 5)!, network.snap(at(20), 5)!)!.metres).toBeCloseTo(60, 0);
    const gap = new Network([[at(0), at(100)], [at(108), at(200)]]);
    expect(gap.path(gap.snap(at(0), 5)!, gap.snap(at(200), 5)!)!.metres).toBeCloseTo(200, 0);
  });
});

describe("reconstruction", () => {
  const corner = [at(0), at(1000), at(1000, 1000)];
  const network = new Network([corner]);
  const gap = (a: LngLat, b: LngLat, seconds: number): Fix[] => [{ t: 0, at: a }, { t: seconds, at: b }];
  const middle = (method: (typeof METHODS)[number], fixes: Fix[]) => reconstruct(method, fixes, [fixes[1]!.t / 2], network)[0];

  it("each method does what its name says around a corner", () => {
    const fixes = gap(at(0), at(1000, 1000), 1000);
    expect(metres(middle("LINEAR", fixes), at(500, 500))).toBeLessThan(1);
    expect(metres(middle("NEAREST", fixes), at(0))).toBeLessThan(0.001);
    expect(metres(middle("MAP_MATCH", fixes), at(1000))).toBeLessThan(2);
  });

  it("map matching gives nothing away from the network, ACGI-2 is left with the straight line", () => {
    const fixes = gap(at(0, 500), at(400, 800), 600);
    expect(middle("MAP_MATCH", fixes)).toBeNull();
    expect(metres(middle("ACGI2", fixes), at(200, 650))).toBeLessThan(1);
  });

  it("ACGI is the published rule: a straight line up to the median gap, the nearest point beyond it", () => {
    const seen: Fix[] = [0, 60, 120, 1120].map((t) => ({ t, at: at(t) }));
    expect(threshold(seen)).toBe(60);
    const [short, early, late] = reconstruct("ACGI", seen, [90, 600, 640], network);
    expect(metres(short, at(90))).toBeLessThan(0.1);
    expect(metres(early, at(120))).toBeLessThan(0.001);
    expect(metres(late, at(1120))).toBeLessThan(0.001);
  });

  describe("ACGI-2", () => {
    const empty = new Network([]);
    /** Two fixes before the gap and two after it, all on one line. */
    const beside = (v1: number, v2: number, metresAcross: number, seconds: number): Fix[] => [
      { t: -60, at: at(-60 * v1) }, { t: 0, at: at(0) }, { t: seconds, at: at(metresAcross) }, { t: seconds + 60, at: at(metresAcross + 60 * v2) },
    ];
    const east = (p: LngLat | null | undefined) => haversine(HOME, p!) * Math.sign(p![0] - HOME[0]);

    it("knows on which side the spare time was spent", () => {
      // 1,000 m in 1,000 s, at 5 m/s before the gap and standing after it: there after 200 s.
      const arrived = east(reconstruct("ACGI2", beside(5, 0, 1000, 1000), [400], empty)[0]);
      const leftLate = east(reconstruct("ACGI2", beside(0, 5, 1000, 1000), [600], empty)[0]);
      expect(arrived).toBeGreaterThan(690);
      expect(leftLate).toBeLessThan(310);
      // It is halfway between arriving early (1,000 m) and an even speed (400 m), because both are possible.
      expect(arrived).toBeCloseTo(700, -1);
      expect(arrived + leftLate).toBeCloseTo(1000, -1);
    });

    it("changes nothing for someone who keeps their speed, and keeps both ends", () => {
      const fixes = beside(2, 2, 1200, 600);
      const [first, middle, last] = reconstruct("ACGI2", fixes, [0.001, 300, 599.999], empty);
      expect(east(middle)).toBeCloseTo(600, 0);
      expect(metres(first, at(0))).toBeLessThan(0.1);
      expect(metres(last, at(1200))).toBeLessThan(0.1);
    });

    it("carries the heading on into the gap", () => {
      // Heading north before the gap, and the next fix is in the east: the way bends to the north first.
      const fixes: Fix[] = [{ t: -30, at: at(0, -150) }, { t: 0, at: at(0) }, { t: 200, at: at(1000) }];
      const [early] = reconstruct("ACGI2", fixes, [20], empty);
      expect(early![1]).toBeGreaterThan(at(0, 20)[1]);
    });

    it("does not use a glitch, a speed from long ago, or a way that is far too long", () => {
      const glitch: Fix[] = [{ t: -10, at: at(-9_000) }, ...gap(at(0), at(200), 600)];
      const old: Fix[] = [{ t: -900, at: at(-9_000) }, ...gap(at(0), at(200), 200)];
      const ring = new Network([[at(0), at(0, 3000), at(200, 3000), at(200)]]);
      expect(metres(reconstruct("ACGI2", glitch, [300], ring)[0], at(100))).toBeLessThan(1);
      expect(metres(reconstruct("ACGI2", old, [100], ring)[0], at(100))).toBeLessThan(1);
      expect(metres(reconstruct("MAP_MATCH", gap(at(0), at(200), 600), [300], ring)[0], at(100, 3000))).toBeLessThan(2);
    });

    it("agrees with the Python code that was tested on Geolife", () => {
      for (const { seen, streets, hidden, expected } of parity as unknown as { seen: [number, number, number][]; streets: LngLat[]; hidden: number[]; expected: LngLat[] }[]) {
        const own = reconstruct("ACGI2", seen.map(([t, lng, lat]) => ({ t, at: [lng, lat] })), hidden, new Network(streets.length ? [streets] : []));
        own.forEach((p, i) => expect(metres(p, expected[i]!)).toBeLessThan(0.5));
      }
    });
  });

  it("the geometric median has the least sum of distances", () => {
    const places: [number, number][] = [[0, 0], [100, 0], [0, 100], [900, 900]];
    const sum = ([x, y]: [number, number]) => places.reduce((s, [a, b]) => s + Math.hypot(a - x, b - y), 0);
    const best = geometricMedian(places);
    for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]] as const) expect(sum(best)).toBeLessThan(sum([best[0] + dx, best[1] + dy]));
    // Four equal guesses are that guess, and one far away hardly moves the other three.
    expect(geometricMedian([[5, 5], [5, 5], [5, 5], [5000, 5]])[0]).toBeLessThan(6);
  });

  it("answers every hidden time in order, also with several gaps", () => {
    const seen: Fix[] = [0, 100, 200, 300].map((t) => ({ t, at: at(t) }));
    const guesses = reconstruct("LINEAR", seen, [50, 60, 150, 299], network);
    [50, 60, 150, 299].forEach((t, i) => expect(metres(guesses[i], at(t))).toBeLessThan(0.1));
  });

  it("Tobler's function peaks at a gentle descent", () => {
    expect(tobler(-0.05) * 3.6).toBeCloseTo(6);
    expect(tobler(0) * 3.6).toBeCloseTo(5.037, 3);
    expect(tobler(0.2)).toBeLessThan(tobler(-0.2));
  });
});

describe("benchmark", () => {
  const network = new Network([[at(0), at(1000), at(1000, 1000)]]);
  const track: Track = Array.from({ length: 201 }, (_, i) => ({ t: i * 10, at: i <= 100 ? at(i * 10) : at(1000, (i - 100) * 10), moving: true }));

  it("is right about who wins when the way is known", () => {
    const result = benchmark(track, network, { rate: 0.9, pattern: "BLACKOUT_BLOCKS", seed: "corner" });
    expect(result.metrics.MAP_MATCH.maeM).toBeLessThan(5);
    expect(result.metrics.LINEAR.maeM).toBeGreaterThan(result.metrics.ACGI2.maeM);
    expect(result.metrics.ACGI.maeM).toBeGreaterThan(result.metrics.LINEAR.maeM);
    expect(result.metrics.NEAREST.maeM).toBeGreaterThan(result.metrics.LINEAR.maeM);
    expect(result.tests.NEAREST.meanDifferenceM).toBeLessThan(0);
    expect(result.tests.NEAREST.delta).toBeLessThan(0);
  });

  it("leaves gaps out of the tests in which nobody moved", () => {
    const desk: Track = Array.from({ length: 100 }, (_, i) => ({ t: 2010 + i * 60, at: at(1000 + (i % 7), 1000), moving: false }));
    const options = { rate: 0.6, pattern: "RANDOM", seed: "desk" } as const;
    const result = benchmark([...track, ...desk], network, options);
    const moving = result.gaps - result.tests.NEAREST.gaps;
    expect(result.tests.NEAREST.gaps).toBeGreaterThan(20);
    expect(moving).toBeGreaterThan(15);
    // Nobody at a desk is far from where they were.
    expect(result.metrics.NEAREST.movingMaeM).toBeGreaterThan(result.metrics.NEAREST.maeM);
  });

  it("counts gaps, not points, and repeats", () => {
    const options = { rate: 0.5, pattern: "RANDOM", seed: "x" } as const;
    const result = benchmark(track, network, options);
    expect(result.hidden).toBe(101);
    expect(result.gaps).toBeLessThan(result.hidden);
    expect(result.tests.LINEAR.gaps).toBeLessThanOrEqual(result.gaps);
    expect(benchmark(track, network, options)).toEqual(result);
  });
});
