import type { City } from "@/lib/dataset/modes";
import type { Track } from "@/lib/lab/benchmark";
import type { LabSetup } from "@/lib/lab/setup";
import { labView, networkFor } from "@/lib/lab/view";
import { serve } from "../serve";

/** Every point is compared with every other one for the shape, which takes up to a second. Here it cannot block the page. */
export type LabQuestion = { city: City; key: string; track: Track; setup: LabSetup };

serve(({ city, key, track, setup }: LabQuestion) => labView(track, networkFor(city), key, setup));
