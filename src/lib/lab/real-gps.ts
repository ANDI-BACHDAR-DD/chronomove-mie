import results from "../../../research/acgi2/results.json";
import type { Method } from "./reconstruct";

/** The held-out test on Geolife, written by research/acgi2/evaluate.py. Nothing here is typed in. */
export type RealMethod = Method | "CPI" | "LAST_KNOWN";
type Test = { metres: number; percent: number; low: number; high: number; pHolm: number; closer: number; further: number };
type Set = { gaps: number; gapsByClass: number[]; byClass: Record<RealMethod, number[]>; byPerson: Record<RealMethod, number>; tests: Record<Exclude<RealMethod, "ACGI2">, Test> };

export const REAL = results as unknown as { people: number; designPeople: number; classes: string[]; sets: { recorded: Set; withStays: Set }; repeats: { seed: number; byPerson: Record<"LINEAR" | "MAP_MATCH" | "ACGI2", number> }[] };
export const REAL_NAME: Record<RealMethod, string> = { LAST_KNOWN: "Last known place", NEAREST: "Nearest point", ACGI: "ACGI, 2026 paper", CPI: "Stop, then move (CPI, 2022)", LINEAR: "Straight line", MAP_MATCH: "Map matching", ACGI2: "ACGI-2" };
/** From the closest rival to the furthest. */
export const RIVALS = ["MAP_MATCH", "LINEAR", "CPI", "ACGI", "NEAREST"] as const;
