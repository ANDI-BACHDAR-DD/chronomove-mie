/**
 * The branch W₋₁ of the Lambert W function: the solution w ≤ −1 of w·eʷ = x, for x between −1/e and 0. `Math` has no such
 * function. A first guess close to the answer, then Halley's method, which triples the correct digits with every step.
 */
export function lambertWm1(x: number): number {
  if (!(x >= -1 / Math.E && x < 0)) return x === 0 ? -Infinity : NaN;
  const offset = 1 + Math.E * x;
  if (offset <= 0) return -1;
  let w: number;
  if (x < -0.27) {
    // The series around the branch point, where the curve is as steep as it gets.
    const p = -Math.sqrt(2 * offset);
    w = -1 + p - (p * p) / 3 + (11 * p ** 3) / 72;
  } else {
    const [a, b] = [Math.log(-x), Math.log(-Math.log(-x))];
    w = a - b + b / a;
  }
  for (let i = 0; i < 20; i++) {
    const e = Math.exp(w);
    const f = w * e - x;
    if (f === 0 || w === -1) break;
    const step = f / (e * (w + 1) - ((w + 2) * f) / (2 * w + 2));
    w -= step;
    if (Math.abs(step) <= 1e-15 * Math.abs(w)) break;
  }
  return Math.min(-1, w);
}
