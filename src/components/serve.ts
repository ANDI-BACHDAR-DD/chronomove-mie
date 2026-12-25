/** What goes to a worker and comes back. The question itself stays here and is matched by its number. */
export type Ask<Q> = { id: number; question: Q };
export type Reply<A> = { id: number; answer: A } | { id: number; failed: string };

/** For the other side: answers every message with what `work` makes of it. */
export function serve<Q, A>(work: (question: Q) => A) {
  self.onmessage = ({ data }: MessageEvent<Ask<Q>>) => {
    let reply: Reply<A>;
    try {
      reply = { id: data.id, answer: work(data.question) };
    } catch (error) {
      reply = { id: data.id, failed: error instanceof Error ? error.message : String(error) };
    }
    self.postMessage(reply);
  };
}
