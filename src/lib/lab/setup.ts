import { DROPOUT_PATTERNS, type DropoutPattern } from "./dropout";

/** What someone sets in the lab. Everything else follows from it and from the trajectory. */
export type LabSetup = { /** Percent of the points that are hidden. */ rate: number; pattern: DropoutPattern; /** Which of many equally likely choices of points. */ draw: number };

export const RATE = { min: 50, max: 95 } as const;
export const DRAWS = 999;
export const START: LabSetup = { rate: 80, pattern: "RANDOM", draw: 1 };

/** The seed of the first draw is the one of the built-in benchmark, so the lab shows the same numbers as its table. */
export const seedOf = (key: string, pattern: DropoutPattern, rate: number, draw = 1) => `${key}:${pattern}:${rate}${draw > 1 ? `:${draw}` : ""}`;
export const drawOf = (seed: string) => Number(/:0\.\d+:(\d+)$/.exec(seed)?.[1] ?? 1);

/** Uploads are named by their owner, and two may have the same name. Their seed starts with a part of the id. */
export const seedKey = (t: { id: string; label: string; simulated: boolean }) => (t.simulated ? t.label : t.id.slice(0, 8));

const whole = (value: string | undefined, min: number, max: number, otherwise: number) => {
  const n = Number(value);
  return value && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : otherwise;
};
/** From the address of the page. What makes no sense there becomes the default. */
export const setupFrom = (query: Record<string, string | string[] | undefined>): LabSetup => {
  const one = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const pattern = one("pattern");
  return { rate: whole(one("rate"), RATE.min, RATE.max, START.rate), pattern: DROPOUT_PATTERNS.find((p) => p === pattern) ?? START.pattern, draw: whole(one("draw"), 1, DRAWS, START.draw) };
};
export const queryOf = (trajectory: string, { rate, pattern, draw }: LabSetup) => `?${new URLSearchParams({ t: trajectory, rate: String(rate), pattern, draw: String(draw) })}`;
