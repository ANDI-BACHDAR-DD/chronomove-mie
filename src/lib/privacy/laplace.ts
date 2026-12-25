import { shift, type LngLat } from "../geo/coords";
import { lambertWm1 } from "./lambert";

/**
 * The planar Laplace mechanism of Andrés et al. (2013). A position is moved by a random distance r in a random direction, so that
 * for any two places d metres apart, any report is at most e^(ε·d) times as likely from one as from the other.
 */

/** The distance that a share p of all reports stays below, for ε = 1 per metre. For another ε, divide by it: the noise only scales. */
export const unitRadius = (p: number) => Math.max(0, -1 - lambertWm1((p - 1) / Math.E));
export const radius = (p: number, epsilon: number) => unitRadius(p) / epsilon;
/** The share of reports that land within r metres. */
export const within = (r: number, epsilon: number) => 1 - (1 + epsilon * r) * Math.exp(-epsilon * r);
export const meanRadius = (epsilon: number) => 2 / epsilon;

/** One draw of noise, not yet scaled: metres east and north for ε = 1. */
export type Noise = readonly [east: number, north: number];
export function draw(random: () => number): Noise {
  const r = unitRadius(random());
  const angle = 2 * Math.PI * random();
  return [r * Math.cos(angle), r * Math.sin(angle)];
}
export const report = (at: LngLat, noise: Noise, epsilon: number): LngLat => shift(at, noise[0] / epsilon, noise[1] / epsilon);
