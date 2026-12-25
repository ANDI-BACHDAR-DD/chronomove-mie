import { ImportError } from "@/lib/import/error";
import { createDesk, type Desk } from "@/lib/phone/desk";

export type DeskAsk = { id: number; name: keyof Desk; args: unknown[] };
export type DeskReply = { id: number; answer: unknown } | { id: number; problem: string };

const desk = createDesk();
self.onmessage = ({ data }: MessageEvent<DeskAsk>) => {
  let reply: DeskReply;
  try {
    reply = { id: data.id, answer: (desk[data.name] as (...args: unknown[]) => unknown).apply(desk, data.args) };
  } catch (error) {
    // Anything else is a fault of this site, and its message would help nobody.
    reply = { id: data.id, problem: error instanceof ImportError ? error.message : "This file could not be read. It may be damaged, or written in a way this site does not know." };
  }
  self.postMessage(reply);
};
