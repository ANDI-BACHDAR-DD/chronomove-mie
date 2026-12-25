"use client";

import { useMemo } from "react";
import type { City } from "@/lib/dataset/modes";
import type { Track } from "@/lib/lab/benchmark";
import type { LabSetup } from "@/lib/lab/setup";
import type { LabView } from "@/lib/lab/view";
import { useLatest } from "../use-latest";
import type { LabQuestion } from "./lab.worker";

export type Shown = { view: LabView; setup: LabSetup };
const create = () => new Worker(new URL("./lab.worker.ts", import.meta.url), { type: "module" });

/** Runs the experiment in a worker whenever the setup changes. */
export function useLab(city: City, key: string, track: Track, setup: LabSetup): { shown: Shown | null; busy: boolean; failed: boolean } {
  const question = useMemo((): LabQuestion => ({ city, key, track, setup }), [city, key, track, setup]);
  const { shown: latest, busy, failed } = useLatest<LabQuestion, LabView>(create, question);
  const shown = useMemo(() => latest && { view: latest.answer, setup: latest.question.setup }, [latest]);
  return { shown, busy, failed };
}
