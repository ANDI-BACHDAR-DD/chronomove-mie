import { seeded } from "../lab/random";
import { HOUR, type Records } from "./records";

export type Uniqueness = { points: number; share: number }[];
const [MOST_PEOPLE, TRIES] = [400, 5];

/**
 * How many places and hours of somebody's life one has to know to find them among everyone in the file, as de Montjoye and others
 * asked in 2013. Draws some at random and looks whether anybody else was there each time.
 */
export function uniquenessOf({ people }: Records, most = 5): Uniqueness {
  const at = people.map((p) => [...new Set(p.t.map((t, i) => `${p.site[i]}@${Math.floor(t / HOUR)}`))]);
  const who = new Map<string, Set<number>>();
  at.forEach((points, person) => points.forEach((k) => { const set = who.get(k); if (set) set.add(person); else who.set(k, new Set([person])); }));
  const random = seeded("unique");
  const step = Math.max(1, people.length / MOST_PEOPLE);
  const asked = Array.from({ length: Math.min(people.length, MOST_PEOPLE) }, (_, i) => Math.floor(i * step));
  return Array.from({ length: most }, (_, i) => {
    const points = i + 1;
    let [unique, tried] = [0, 0];
    for (const person of asked) {
      const own = at[person]!;
      if (own.length < points) continue;
      for (let k = 0; k < TRIES; k++) {
        const drawn = new Set<string>();
        while (drawn.size < points) drawn.add(own[Math.floor(random() * own.length)]!);
        const [first, ...rest] = [...drawn].map((x) => who.get(x)!).sort((a, b) => a.size - b.size);
        tried++;
        if ([...first!].every((o) => o === person || rest.some((set) => !set.has(o)))) unique++;
      }
    }
    return { points, share: tried ? unique / tried : NaN };
  }).filter((p) => !Number.isNaN(p.share));
}
