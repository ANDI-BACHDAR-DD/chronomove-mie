/** Paired tests that make no assumption about the shape of the errors. */

const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** The standard normal distribution function, through the complementary error function (Numerical Recipes, relative error below 1.2e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + x / 2);
  const tail = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return z > 0 ? 1 - tail / 2 : tail / 2;
}

export type Wilcoxon = {
  n: number; w: number; p: number; exact: boolean;
  /** Matched-pairs rank-biserial correlation, −1 to 1: the direction of the test. Negative when a is mostly the smaller one. */
  r: number;
};

/** Pairs up to this many get the exact distribution when there are no ties. */
const EXACT_UP_TO = 50;

/**
 * Wilcoxon signed-rank test, two-sided, of paired values. Pairs without a difference are left out, as Wilcoxon did.
 * w is the smaller of the two rank sums. Returns null when no pair differs.
 */
export function wilcoxon(a: readonly number[], b: readonly number[]): Wilcoxon | null {
  if (a.length !== b.length) throw new Error("Paired values need the same length");
  // Rounded, or 2.3 − 2.0 and 1.3 − 1.0 would be no tie.
  const differences = a.map((v, i) => Number((v - b[i]!).toPrecision(12))).filter((d) => d !== 0);
  const n = differences.length;
  if (n === 0) return null;
  const order = differences.map((d) => ({ size: Math.abs(d), positive: d > 0 })).sort((x, y) => x.size - y.size);
  let [plus, ties] = [0, 0];
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && order[j]!.size === order[i]!.size) j++;
    const rank = (i + 1 + j) / 2;
    for (let k = i; k < j; k++) if (order[k]!.positive) plus += rank;
    ties += (j - i) ** 3 - (j - i);
    i = j;
  }
  const total = (n * (n + 1)) / 2;
  const w = Math.min(plus, total - plus);
  const r = (2 * plus) / total - 1;
  if (ties === 0 && n <= EXACT_UP_TO) return { n, w, p: Math.min(1, 2 * exactTail(n, w)), exact: true, r };
  const variance = (n * (n + 1) * (2 * n + 1)) / 24 - ties / 48;
  const z = (w - total / 2) / Math.sqrt(variance);
  return { n, w, p: Math.min(1, 2 * normalCdf(z)), exact: false, r };
}

/** Probability that the rank sum is at most w, by counting the sign patterns. */
function exactTail(n: number, w: number): number {
  const ways = new Float64Array((n * (n + 1)) / 2 + 1);
  ways[0] = 1;
  for (let rank = 1; rank <= n; rank++) for (let sum = ways.length - 1; sum >= rank; sum--) ways[sum]! += ways[sum - rank]!;
  let count = 0;
  for (let sum = 0; sum <= w; sum++) count += ways[sum]!;
  return count / 2 ** n;
}

/**
 * Cliff's delta: how often a value of a is larger than one of b, minus how often it is smaller. From −1 to 1.
 * For errors, a negative number means that a is the better method.
 */
export function cliffsDelta(a: readonly number[], b: readonly number[]): number {
  const sorted = [...b].sort((x, y) => x - y);
  const below = (value: number, inclusive: boolean) => {
    let [low, high] = [0, sorted.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle]! < value || (inclusive && sorted[middle]! === value)) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  let sum = 0;
  for (const value of a) sum += below(value, false) - (sorted.length - below(value, true));
  return sum / (a.length * b.length);
}

/** The usual words for the size of Cliff's delta (Romano and others, 2006). */
export const deltaSize = (delta: number) => {
  const size = Math.abs(delta);
  return size < 0.147 ? "negligible" : size < 0.33 ? "small" : size < 0.474 ? "medium" : "large";
};

export { mean };
