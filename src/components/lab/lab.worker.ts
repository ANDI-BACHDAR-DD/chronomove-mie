import type { City } from "@/lib/dataset/modes";
import type { Track } from "@/lib/lab/benchmark";
import type { LabSetup } from "@/lib/lab/setup";
import { labView, networkFor, type LabView } from "@/lib/lab/view";

/** Every point is compared with every other one for the shape, which takes up to a second. Here it cannot block the page. */
export type Ask = { id: number; city: City; key: string; track: Track; setup: LabSetup };
export type Answer = { id: number; view: LabView } | { id: number; failed: string };

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  let answer: Answer;
  try {
    answer = { id: data.id, view: labView(data.track, networkFor(data.city), data.key, data.setup) };
  } catch (error) {
    answer = { id: data.id, failed: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(answer);
};
