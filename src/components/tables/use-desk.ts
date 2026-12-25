"use client";

import { useCallback, useEffect, useRef } from "react";
import { ImportError } from "@/lib/import/error";
import type { Desk } from "@/lib/phone/desk";
import type { DeskAsk, DeskReply } from "./desk.worker";

export type Call = <K extends keyof Desk>(name: K, ...args: Parameters<Desk[K]>) => Promise<ReturnType<Desk[K]>>;

/** The desk in a worker of its own, made with the first question and gone with the page. */
export function useDesk(): Call {
  const worker = useRef<Worker | null>(null);
  const waiting = useRef(new Map<number, { done: (value: never) => void; failed: (error: Error) => void }>());
  const count = useRef(0);
  useEffect(() => {
    const open = waiting.current;
    return () => { worker.current?.terminate(); worker.current = null; open.clear(); };
  }, []);
  return useCallback((name, ...args) => {
    if (!worker.current) {
      const made = new Worker(new URL("./desk.worker.ts", import.meta.url), { type: "module" });
      made.onmessage = ({ data }: MessageEvent<DeskReply>) => {
        const asked = waiting.current.get(data.id);
        waiting.current.delete(data.id);
        if ("problem" in data) asked?.failed(new ImportError(data.problem));
        else asked?.done(data.answer as never);
      };
      made.onerror = () => {
        for (const { failed } of waiting.current.values()) failed(new ImportError("This file is too large for this browser, or the page is out of date. Reload it and try again."));
        waiting.current.clear();
        made.terminate();
        worker.current = null;
      };
      worker.current = made;
    }
    const id = ++count.current;
    worker.current.postMessage({ id, name, args } satisfies DeskAsk);
    return new Promise((done, failed) => waiting.current.set(id, { done, failed }));
  }, []);
}
