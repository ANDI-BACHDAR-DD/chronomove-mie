"use client";

import { useEffect, useState } from "react";
import { ImportError } from "@/lib/import/error";

/** Asks whenever `ask` is another function, and keeps the last answer on the page until the new one is there. */
export function useAnswer<T>(ask: () => Promise<T>): { value: T | null; busy: boolean; problem: string | null } {
  const [state, setState] = useState<{ to: () => Promise<T>; value: T | null; problem: string | null } | null>(null);
  useEffect(() => {
    let current = true;
    ask().then(
      (value) => { if (current) setState({ to: ask, value, problem: null }); },
      (error: unknown) => { if (current) setState({ to: ask, value: null, problem: error instanceof ImportError ? error.message : "The calculation stopped. Reload the page to start it again." }); },
    );
    return () => { current = false; };
  }, [ask]);
  return { value: state?.value ?? null, busy: state?.to !== ask, problem: state?.problem ?? null };
}
