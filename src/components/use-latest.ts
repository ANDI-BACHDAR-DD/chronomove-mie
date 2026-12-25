"use client";

import { useEffect, useRef, useState } from "react";
import type { Ask, Reply } from "./serve";

/**
 * Asks a worker whenever the question changes. While a slider is dragged only the latest question matters: one that was replaced
 * before the worker came to it is never calculated. `create` has to stay the same function, and a question the same object for as
 * long as it means the same.
 */
export function useLatest<Q, A>(create: () => Worker, question: Q): { shown: { question: Q; answer: A } | null; busy: boolean; failed: boolean } {
  const running = useRef<Ask<Q> | null>(null);
  const waiting = useRef<{ question: Q } | null>(null);
  const start = useRef<(question: Q) => void>(() => {});
  const count = useRef(0);
  const [shown, setShown] = useState<{ question: Q; answer: A } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const worker = create();
    start.current = (question) => {
      running.current = { id: ++count.current, question };
      worker.postMessage(running.current);
    };
    worker.onmessage = ({ data }: MessageEvent<Reply<A>>) => {
      const asked = running.current;
      if (!asked || asked.id !== data.id) return;
      running.current = null;
      setFailed("failed" in data);
      if ("answer" in data) setShown({ question: asked.question, answer: data.answer });
      const next = waiting.current;
      waiting.current = null;
      if (next) start.current(next.question);
    };
    worker.onerror = () => setFailed(true);
    return () => {
      worker.terminate();
      running.current = waiting.current = null;
    };
  }, [create]);

  useEffect(() => {
    if (running.current) waiting.current = { question };
    else start.current(question);
  }, [create, question]);

  return { shown, failed, busy: !failed && shown?.question !== question };
}
