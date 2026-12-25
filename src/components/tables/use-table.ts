"use client";

import { useCallback, useRef, useState } from "react";
import { missing, type Kind, type Matching } from "@/lib/import/columns";
import { ImportError } from "@/lib/import/error";
import { TABLE_LIMITS } from "@/lib/import/table";
import type { TableView } from "@/lib/phone/desk";
import type { Call } from "./use-desk";

type State<R> = { view: TableView | null; matching: Matching | null; orderOpen: boolean; busy: boolean; problem: string | null; result: R | null };
const START = { view: null, matching: null, orderOpen: false, busy: false, problem: null, result: null };

/** One table on the desk: opened, its columns matched, and read again whenever that changes. Only the latest question counts. */
export function useTable<R>(call: Call, kind: Kind, read: (matching: Matching) => Promise<R>) {
  const [state, setState] = useState<State<R>>(START);
  const turn = useRef(0);

  const run = useCallback(async (step: () => Promise<Partial<State<R>>>) => {
    const own = ++turn.current;
    setState((s) => ({ ...s, busy: true }));
    let next: Partial<State<R>>;
    try {
      next = await step();
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      next = { problem: error.message, result: null };
    }
    if (own === turn.current) setState((s) => ({ ...s, ...next, busy: false }));
  }, []);
  const answer = useCallback(async (matching: Matching): Promise<Partial<State<R>>> => {
    const gap = missing(kind, matching.columns);
    if (gap) return { problem: gap, result: null };
    const orderOpen = kind !== "TOWERS" && (await call("isOrderOpen", kind, matching));
    try {
      return { orderOpen, problem: null, result: await read(matching) };
    } catch (error) {
      if (error instanceof ImportError) return { orderOpen, problem: error.message, result: null };
      throw error;
    }
  }, [call, kind, read]);
  const show = useCallback((open: () => Promise<TableView>) => run(async () => {
    const view = await open();
    setState((s) => ({ ...s, view, matching: view.guess, result: null, problem: null }));
    return { view, matching: view.guess, ...(await answer(view.guess)) };
  }), [run, answer]);

  return {
    ...state,
    open: useCallback((name: string, bytes: Uint8Array) => (bytes.length > TABLE_LIMITS.fileBytes
      ? run(async () => { throw new ImportError(`This file is larger than ${TABLE_LIMITS.fileBytes / 1e6} MB. Cut it into parts, or leave out columns.`); })
      : show(() => call("open", kind, name, bytes))), [call, kind, run, show]),
    turnTo: useCallback((sheet: string) => show(() => call("turnTo", kind, sheet)), [call, kind, show]),
    match: useCallback((matching: Matching) => { setState((s) => ({ ...s, matching })); return run(() => answer(matching)); }, [run, answer]),
    again: useCallback(() => { if (state.matching) void run(() => answer(state.matching!)); }, [run, answer, state.matching]),
    close: useCallback(() => { turn.current++; setState(START); }, []),
  };
}
