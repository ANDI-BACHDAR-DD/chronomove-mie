"use client";

import { useEffect, useRef, useState } from "react";
import type { City } from "@/lib/dataset/modes";
import type { Track } from "@/lib/lab/benchmark";
import type { LabSetup } from "@/lib/lab/setup";
import type { LabView } from "@/lib/lab/view";
import type { Answer, Ask } from "./lab.worker";

export type Shown = { view: LabView; setup: LabSetup };

/**
 * Runs the experiment in a worker whenever the setup changes. While a slider is dragged, only the latest setup matters: one
 * that was asked for and replaced before the worker came to it is never calculated.
 */
export function useLab(city: City, key: string, track: Track, setup: LabSetup): { shown: Shown | null; busy: boolean; failed: boolean } {
  const worker = useRef<Worker | null>(null);
  const running = useRef<{ id: number; setup: LabSetup } | null>(null);
  const waiting = useRef<LabSetup | null>(null);
  const count = useRef(0);
  const [shown, setShown] = useState<Shown | null>(null);
  const [failed, setFailed] = useState(false);

  const start = useRef<(setup: LabSetup) => void>(() => {});
  useEffect(() => {
    const w = new Worker(new URL("./lab.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    start.current = (setup) => {
      const id = ++count.current;
      running.current = { id, setup };
      w.postMessage({ id, city, key, track, setup } satisfies Ask);
    };
    w.onmessage = ({ data }: MessageEvent<Answer>) => {
      const asked = running.current;
      if (!asked || asked.id !== data.id) return;
      running.current = null;
      if ("view" in data) {
        setFailed(false);
        setShown({ view: data.view, setup: asked.setup });
      } else setFailed(true);
      const next = waiting.current;
      waiting.current = null;
      if (next) start.current(next);
    };
    w.onerror = () => setFailed(true);
    return () => {
      w.terminate();
      worker.current = null;
      running.current = waiting.current = null;
    };
  }, [city, key, track]);

  useEffect(() => {
    if (running.current) waiting.current = setup;
    else start.current(setup);
  }, [setup, city, key, track]);

  return { shown, failed, busy: !failed && shown?.setup !== setup };
}
