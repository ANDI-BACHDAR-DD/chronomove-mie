import { seeded } from "./random";

export const DROPOUT_PATTERNS = ["RANDOM", "BLACKOUT_BLOCKS"] as const;
export type DropoutPattern = (typeof DROPOUT_PATTERNS)[number];

/** Shortest and longest blackout, in recorded points. */
const BLOCK = [15, 60] as const;

/**
 * Which points stay visible. The first and the last always do, so no method has to guess beyond what it has seen.
 * RANDOM hides single points, as in a call log. BLACKOUT_BLOCKS hides whole stretches, as in a tunnel or a canyon.
 */
export function dropout(count: number, rate: number, pattern: DropoutPattern, seed: string): boolean[] {
  const random = seeded(`dropout:${seed}`);
  const visible = Array.from({ length: count }, () => true);
  const inner = Array.from({ length: Math.max(0, count - 2) }, (_, i) => i + 1);
  const target = Math.min(inner.length, Math.round(rate * count));
  if (pattern === "RANDOM") {
    for (let i = inner.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [inner[i], inner[j]] = [inner[j]!, inner[i]!];
    }
    for (const i of inner.slice(0, target)) visible[i] = false;
    return visible;
  }
  let hidden = 0;
  while (hidden < target) {
    const length = Math.min(target - hidden, BLOCK[0] + Math.floor(random() * (BLOCK[1] - BLOCK[0] + 1)));
    const start = 1 + Math.floor(random() * inner.length);
    for (let i = start, left = length; i < count - 1 && left > 0; i++) {
      if (!visible[i]) continue;
      visible[i] = false;
      hidden++;
      left--;
    }
  }
  return visible;
}
